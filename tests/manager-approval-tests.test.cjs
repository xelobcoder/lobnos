const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');

const source = readFileSync(path.join(__dirname, '..', 'components', 'settingsComponents', 'ManagerApprovalTests.tsx'), 'utf8');

function setup(initial, disabled = false) {
    let query = '', selected = initial;
    const exports = {};
    const react = { ...React, useState: () => [query, value => { query = value; }] };
    const Form = { Group: 'Group', Label: 'Label', Control: 'Control', Check: 'Check' };
    vm.runInNewContext(ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText, { exports, require(name) {
        if (name === 'react') return react;
        if (name === 'react/jsx-runtime') return require(name);
        if (name === 'react-bootstrap') return { Form };
        throw new Error(`Unexpected dependency ${name}`);
    } });
    const tests = [{ id: 1, name: 'Full blood count' }, { id: 2, name: 'Liver profile' }];
    return {
        render: () => exports.default({ tests, selected, disabled, onChange: value => { selected = value; } }),
        selected: () => selected,
    };
}
const nodes = (tree, predicate) => tree == null || typeof tree !== 'object' ? [] : Array.isArray(tree)
    ? tree.flatMap(child => nodes(child, predicate))
    : [...(predicate(tree) ? [tree] : []), ...nodes(tree.props?.children, predicate)];
const byId = (tree, id) => nodes(tree, node => node.props?.id === id)[0];
const text = tree => tree == null ? '' : typeof tree !== 'object' ? String(tree) : Array.isArray(tree) ? tree.map(text).join('') : text(tree.props?.children);

test('filtering and selecting a test keeps selections outside the search', () => {
    const app = setup([1]);
    nodes(app.render(), node => node.type === 'Control')[0].props.onChange({ target: { value: 'liver' } });
    const tree = app.render();
    assert.equal(byId(tree, 'manager-approval-test-1'), undefined);
    assert.match(text(tree), /Full blood count/);
    byId(tree, 'manager-approval-test-2').props.onChange({ target: { checked: true } });
    assert.deepEqual(Array.from(app.selected()), [1, 2]);
    assert.match(text(app.render()), /2 selected/);
});

test('the all-tests policy remains distinct and unavailable selected tests can be removed', () => {
    const app = setup([1, 99]);
    const tree = app.render();
    assert.match(text(tree), /every test requires approval/);
    const missing = nodes(tree, node => node.props?.['aria-label'] === 'Remove unavailable test 99 from manager approval')[0];
    missing.props.onClick();
    assert.deepEqual(Array.from(app.selected()), [1]);
});

test('test selection is disabled while changes cannot be made', () => {
    const app = setup([1, 99], true);
    const tree = app.render();
    assert.equal(byId(tree, 'manager-approval-test-1').props.disabled, true);
    assert.equal(nodes(tree, node => node.props?.['aria-label'] === 'Remove unavailable test 99 from manager approval')[0].props.disabled, true);
});

test('selected tests remain visible during search and can be removed without clearing other selections', () => {
    const app = setup([1, 2]);
    nodes(app.render(), node => node.type === 'Control')[0].props.onChange({ target: { value: 'no match' } });
    const tree = app.render();
    assert.match(text(tree), /Full blood count/);
    assert.match(text(tree), /Liver profile/);
    nodes(tree, node => node.props?.['aria-label'] === 'Remove Full blood count from manager approval')[0].props.onClick();
    assert.deepEqual(Array.from(app.selected()), [2]);
});

function settingsPage(api, role = 'manager') {
    let cursor = 0;
    const values = [], refs = [], dependencies = [], effects = [];
    const react = {
        ...React,
        useState(initial) {
            const index = cursor++;
            if (!(index in values)) values[index] = typeof initial === 'function' ? initial() : initial;
            return [values[index], value => { values[index] = typeof value === 'function' ? value(values[index]) : value; }];
        },
        useRef(initial) { const index = cursor++; return refs[index] ||= { current: initial }; },
        useEffect(effect, deps) {
            const index = cursor++;
            if (!dependencies[index] || deps.some((value, i) => !Object.is(value, dependencies[index][i]))) {
                dependencies[index] = deps;
                effects.push(effect);
            }
        },
    };
    const file = path.join(__dirname, '..', 'app', 'settings', 'applicationsettings', 'manager-approval-tests', 'page.tsx');
    const exports = {};
    vm.runInNewContext(ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText, { exports, require(name) {
        if (name === 'react') return react;
        if (name === 'react/jsx-runtime') return require(name);
        if (name === 'next/link') return { __esModule: true, default: 'Link' };
        if (name === '@remixicon/react') return new Proxy({}, { get: () => () => null });
        if (name.endsWith('.module.css')) return {};
        if (name.endsWith('customFetch')) return api;
        if (name.endsWith('/roles')) return { roleAllowed: value => ['admin', 'manager'].includes(value) };
        if (name.endsWith('useApplicationContext')) return { useApplicationSettings: () => ({ applicationsettings: { user: { role } } }) };
        if (name.endsWith('ManagerApprovalTests')) return { __esModule: true, default: 'ManagerApprovalTests' };
        throw new Error(`Unexpected dependency ${name}`);
    } });
    return {
        render() { cursor = 0; return exports.default(); },
        async flush() { effects.splice(0).forEach(effect => effect()); for (let i = 0; i < 30; i++) await Promise.resolve(); },
    };
}
const button = (tree, label) => nodes(tree, node => node.type === 'button' && text(node).trim() === label)[0];

test('manager retains an unsaved selection on conflict and reloads before retrying', async () => {
    const calls = [];
    let conflict = true;
    let policy = [1];
    const app = settingsPage({
        customFetch: async endpoint => endpoint === 'testpanel/list/bulk'
            ? { status: 'success', data: [{ id: 1, name: 'Full blood count' }, { id: 2, name: 'Liver profile' }] }
            : { testIds: policy },
        customFetchMutation: async (endpoint, method, body) => {
            calls.push({ endpoint, method, body });
            return conflict ? { statusCode: 409, message: 'Policy changed. Reload before saving.' } : { testIds: body.testIds };
        },
    });
    app.render(); await app.flush();
    nodes(app.render(), node => node.type === 'ManagerApprovalTests')[0].props.onChange([1, 2]);
    assert.equal(button(app.render(), 'Save selection').props.disabled, true);
    nodes(app.render(), node => node.type === 'input' && node.props.type === 'checkbox')[0].props.onChange({ target: { checked: true } });
    button(app.render(), 'Save selection').props.onClick(); await app.flush();
    let tree = app.render();
    assert.match(text(tree), /Policy changed/);
    assert.deepEqual(Array.from(nodes(tree, node => node.type === 'ManagerApprovalTests')[0].props.selected), [1, 2]);
    assert.deepEqual(Array.from(calls[0].body.expectedTestIds), [1]);
    assert.equal(button(tree, 'Save selection').props.disabled, true);
    policy = [2];
    conflict = false;
    button(tree, 'Discard changes and reload').props.onClick();
    app.render(); await app.flush();
    nodes(app.render(), node => node.type === 'ManagerApprovalTests')[0].props.onChange([1, 2]);
    nodes(app.render(), node => node.type === 'input' && node.props.type === 'checkbox')[0].props.onChange({ target: { checked: true } });
    button(app.render(), 'Save selection').props.onClick(); await app.flush();
    tree = app.render();
    assert.deepEqual(Array.from(calls[1].body.expectedTestIds), [2]);
    assert.match(text(tree), /selection saved/i);
    assert.equal(button(tree, 'Save selection').props.disabled, true);
});

test('unavailable policy or catalogue prevents saving, and other roles cannot load it', async () => {
    const api = {
        customFetch: async endpoint => endpoint === 'testpanel/list/bulk' ? { status: 'error', message: 'Catalogue unavailable' } : { testIds: [1] },
        customFetchMutation: async () => { throw new Error('Unexpected save'); },
    };
    const app = settingsPage(api);
    app.render(); await app.flush();
    assert.match(text(app.render()), /Catalogue unavailable/);
    assert.equal(button(app.render(), 'Save selection'), undefined);
    const denied = settingsPage(api, 'scientist');
    assert.match(text(denied.render()), /Only a manager or administrator/);
    await denied.flush();
    assert.equal(button(denied.render(), 'Save selection'), undefined);
});
