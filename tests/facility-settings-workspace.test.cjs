const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const root = path.join(__dirname, '..');

function page(file, api, role = 'admin') {
    const state = [], refs = [], deps = [], pending = [];
    let cursor = 0;
    const react = {
        ...React,
        useState(initial) {
            const index = cursor++;
            if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
            return [state[index], value => { state[index] = typeof value === 'function' ? value(state[index]) : value; }];
        },
        useRef(initial) { const index = cursor++; return refs[index] ||= { current: initial }; },
        useEffect(effect, values) {
            const index = cursor++;
            if (!deps[index] || values.some((value, i) => !Object.is(value, deps[index][i]))) {
                deps[index] = values;
                pending.push(effect);
            }
        },
    };
    const source = ts.transpileModule(readFileSync(path.join(root, file), 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText;
    const exports = {};
    vm.runInNewContext(source, {
        exports,
        require(name) {
            if (name === 'react') return react;
            if (name === 'react/jsx-runtime') return require(name);
            if (name === 'next/link') return { __esModule: true, default: 'a' };
            if (name === '@remixicon/react') return new Proxy({}, { get: () => () => null });
            if (name.endsWith('.module.css')) return {};
            if (name.endsWith('customFetch')) return api;
            if (name.endsWith('useApplicationContext')) return { useApplicationSettings: () => ({ applicationsettings: { user: { role } } }) };
            if (name.endsWith('/roles')) return { roleAllowed: value => value === 'admin' };
            throw new Error(`Unexpected dependency ${name}`);
        },
        window: { location: { reload() {} } },
    });
    return {
        render() { cursor = 0; return exports.default(); },
        async flush() { pending.splice(0).forEach(effect => effect()); for (let i = 0; i < 30; i++) await Promise.resolve(); },
    };
}
const nodes = (tree, predicate) => tree == null || typeof tree !== 'object' ? [] : Array.isArray(tree)
    ? tree.flatMap(child => nodes(child, predicate))
    : [...(predicate(tree) ? [tree] : []), ...nodes(tree.props?.children, predicate)];
const text = tree => tree == null ? '' : typeof tree !== 'object' ? String(tree) : Array.isArray(tree) ? tree.map(text).join('') : text(tree.props?.children);
const button = (tree, label) => nodes(tree, node => node.type === 'button' && text(node).trim() === label)[0];

test('workflow preview requires confirmation and submits its revision', async () => {
    const calls = [];
    const app = page('app/settings/applicationsettings/facility-setup/page.tsx', {
        customFetch: async () => ({ success: true, data: [{ key: 'simple', name: 'Simple', description: 'Small team' }] }),
        customFetchMutation: async (endpoint, method, body) => {
            calls.push({ endpoint, method, body });
            return body.action === 'preview'
                ? { success: true, data: { key: 'simple', name: 'Simple', revision: 'revision-1', changes: [{ field: 'byPassCollection', from: 0, to: 0 }] } }
                : { success: true, data: { name: 'Simple' } };
        },
    });
    app.render(); await app.flush();
    button(app.render(), 'Preview Simple').props.onClick(); await app.flush();
    let tree = app.render();
    assert.equal(button(tree, 'Apply Simple').props.disabled, true);
    nodes(tree, node => node.type === 'input' && node.props.type === 'checkbox')[0].props.onChange({ target: { checked: true } });
    tree = app.render();
    assert.equal(button(tree, 'Apply Simple').props.disabled, false);
    button(tree, 'Apply Simple').props.onClick(); await app.flush();
    assert.equal(calls[1].body.revision, 'revision-1');
    assert.equal(calls[1].body.confirmed, true);
    assert.match(text(app.render()), /Simple applied/);
});

test('contact setting saves selected value and leaves errors visible', async () => {
    const calls = [];
    let fail = true;
    const app = page('app/settings/applicationsettings/registrationFields/page.tsx', {
        customFetch: async () => ({ status: 'success', result: { requirePatientContactNumber: false } }),
        customFetchMutation: async (endpoint, method, body) => {
            calls.push({ endpoint, method, body });
            return fail ? { status: 'error', message: 'Save failed' } : { status: 'success', result: body };
        },
    });
    app.render(); await app.flush();
    let tree = app.render();
    nodes(tree, node => node.props?.id === 'require-contact')[0].props.onChange({ target: { checked: true } });
    button(app.render(), 'Save changes').props.onClick(); await app.flush();
    assert.match(text(app.render()), /Save failed/);
    fail = false;
    button(app.render(), 'Save changes').props.onClick(); await app.flush();
    tree = app.render();
    assert.equal(calls[1].method, 'PUT');
    assert.equal(calls[1].body.requirePatientContactNumber, true);
    assert.match(text(tree), /settings saved/i);
    assert.equal(button(tree, 'Save changes').props.disabled, true);
});

test('contact setting cannot be edited when loading fails or user is not an administrator', async () => {
    for (const [role, response] of [
        ['admin', { status: 'error', message: 'Policy unavailable' }],
        ['scientist', { status: 'success', result: { requirePatientContactNumber: false } }],
    ]) {
        const app = page('app/settings/applicationsettings/registrationFields/page.tsx', {
            customFetch: async () => response,
            customFetchMutation: async () => { throw new Error('Unexpected save'); },
        }, role);
        app.render(); await app.flush();
        const tree = app.render();
        assert.equal(button(tree, 'Save changes').props.disabled, true);
        if (role === 'admin') assert.match(text(tree), /Policy unavailable/);
        else assert.equal(nodes(tree, node => node.props?.id === 'require-contact')[0].props.disabled, true);
    }
});
