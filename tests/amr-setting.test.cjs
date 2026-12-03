const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const root = path.join(__dirname, '..');

function compile(file, dependencies, globals = {}) {
    const exports = {};
    const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    vm.runInNewContext(code, { exports, ...globals, require(name) {
        if (name === 'react/jsx-runtime') return require(name);
        return dependencies(name);
    } });
    return exports;
}

test('AMR availability requires an explicit valid response from the server', async () => {
    let response;
    const module = compile('components/Auth/useAmrSetting.ts', name => {
        if (name === 'react') return React;
        if (name.endsWith('customFetch')) return { customFetch: async () => response };
        throw Error(name);
    });
    for (const [value, expected] of [[{ success: true, enabled: true }, 'enabled'], [{ success: true, enabled: false }, 'disabled']]) {
        response = value;
        assert.equal(await module.fetchAmrStatus(), expected);
    }
    for (const value of [{ success: true }, { success: false }, { success: true, enabled: null }, { success: true, enabled: 0 }, undefined]) {
        response = value;
        await assert.rejects(module.fetchAmrStatus());
    }
});

test('settings toggle persists the requested boolean and reports server failures', async () => {
    let cursor = 0, response = { success: false, message: 'Not authorized' }, status = 'enabled', notifications = 0;
    const state = [], refs = [], sent = [];
    const roles = compile('components/Auth/roles.ts', name => { throw Error(name); });
    const module = compile('components/settings/applicationsettings/AmrSettings.tsx', name => {
        if (name === 'react') return {
            useState(initial) { const i = cursor++; if (!(i in state)) state[i] = initial; return [state[i], value => { state[i] = value; }]; },
            useRef(initial) { const i = cursor++; if (!refs[i]) refs[i] = { current: initial }; return refs[i]; },
        };
        if (name.endsWith('customFetch')) return { customPost: async (...args) => { sent.push(args); return response; } };
        if (name.endsWith('roles')) return roles;
        if (name.endsWith('useAmrSetting')) return { useAmrSetting: () => ({ status, refresh: async () => status }), notifyAmrSettingChanged: () => notifications++ };
        throw Error(name);
    });
    const walk = node => !node || typeof node !== 'object' ? [] : Array.isArray(node)
        ? node.flatMap(walk) : [node, ...walk(node.props?.children)];
    const render = role => { cursor = 0; return walk(module.default({ role, tenantId: 1 })); };
    let nodes = render('admin');
    nodes.find(node => node.type === 'input').props.onChange({ target: { checked: false } });
    await new Promise(resolve => setImmediate(resolve));
    nodes = render('admin');
    assert.equal(nodes.find(node => node.props?.role === 'alert').props.children, 'Not authorized');
    assert.equal(sent[0][0], 'applicationsettings/amr');
    assert.equal(sent[0][1], 'PUT');
    assert.equal(sent[0][2].enabled, false);
    response = { success: true };
    status = 'disabled';
    nodes.find(node => node.type === 'input').props.onChange({ target: { checked: false } });
    await new Promise(resolve => setImmediate(resolve));
    nodes = render('admin');
    assert.equal(nodes.find(node => node.props?.role === 'status').props.children, 'AMR disabled.');
    assert.equal(notifications, 1);
    assert.equal(render('scientist').find(node => node.type === 'input').props.disabled, true);
    assert.equal(render('owner').find(node => node.type === 'input').props.disabled, true);
    assert.equal(render('super-admin').find(node => node.type === 'input').props.disabled, false);
});

function resultEditor() {
    const state = [], refs = [];
    let cursor = 0, currentStatus = 'enabled', confirmed = true, saved = 0, postResponse = { status: 'success', statusCode: 200 };
    const sent = [], confirmations = [], errors = [];
    const Main = () => null;
    const module = compile('components/LabTestForms/testrule.jsx', name => {
        if (name === 'react') return {
            useState(initial) {
                const i = cursor++;
                if (!(i in state)) state[i] = i === 3 ? false : i === 4 ? [{ fieldid: 1, name: 'Result', value: 'positive' }] : i === 7 ? true : initial;
                return [state[i], value => { state[i] = typeof value === 'function' ? value(state[i]) : value; }];
            },
            useRef(initial) { const i = cursor++; if (!refs[i]) refs[i] = { current: initial }; return refs[i]; },
            useEffect() { cursor++; },
            useCallback(fn) { cursor++; return fn; },
        };
        if (name.endsWith('useApplicationContext')) return { useApplicationSettings: () => ({ applicationsettings: { result: {}, settings: {} } }) };
        if (name.endsWith('useAmrSetting')) return { useAmrSetting: () => ({ status: currentStatus, refresh: async () => currentStatus }) };
        if (name.endsWith('ResultEntryMainEntryBase')) return { default: Main };
        if (name.endsWith('resultSaveSession')) return { createResultSaveSession: () => ({ start: () => true, finish() {}, identify: value => value }) };
        if (name.endsWith('customFetch')) return { customPost: async (_url, _method, data) => { sent.push(data); return postResponse; } };
        if (name === 'react-toastify') return { toast: { success() {}, error(message) { errors.push(message); } } };
        if (name === 'react-bootstrap') return { Modal: {}, Button: () => null };
        if (name === 'moment') return () => ({ format: () => '' });
        if (name.endsWith('roles')) return { roleAllowed: () => false };
        return { default: () => null };
    }, { window: { confirm: text => { confirmations.push(text); return confirmed; } } });
    function find(node, type) {
        if (!node || typeof node !== 'object') return undefined;
        if (node.type === type) return node;
        const children = node.props?.children;
        for (const child of Array.isArray(children) ? children : [children]) {
            const found = find(child, type);
            if (found) return found;
        }
    }
    return {
        render() { cursor = 0; const tree = module.default({ clientdata: { ascensionid: 1, employeeid: 2, testid: 3, billingid: 'billing', patientid: 'patient' }, onSaved: () => saved++ }); return find(tree, Main).props; },
        setStatus(value) { currentStatus = value; },
        setConfirm(value) { confirmed = value; },
        setResponse(value) { postResponse = value; },
        sent, confirmations, errors, get saved() { return saved; },
    };
}

test('disabling during a draft keeps it mounted and requires consent before saving other results without AMR', async () => {
    const app = resultEditor();
    let props = app.render();
    props.onAmrChange([{ organismId: 1 }], true);
    props.onAmrLoaded(true);
    props = app.render();
    props.onAmrChange([{ organismId: 2 }]);
    app.setStatus('disabled');
    props = app.render();
    assert.equal(props.amrMounted, true);
    assert.equal(props.amrDirty, true);
    app.setConfirm(false);
    await props.handleSubmit();
    assert.equal(app.sent.length, 0);
    app.setConfirm(true);
    await app.render().handleSubmit();
    assert.equal(app.sent.length, 1);
    assert.equal(Object.hasOwn(app.sent[0], 'amrIsolates'), false);
    assert.equal(app.saved, 0);
    assert.equal(app.render().amrDirty, true);
    app.setStatus('enabled');
    await app.render().handleSubmit();
    assert.equal(app.sent[1].amrIsolates[0].organismId, 2);
    assert.equal(app.render().amrDirty, false);
});

test('a disable race rejected with 409 retains the AMR draft and does not report a save', async () => {
    const app = resultEditor();
    let props = app.render();
    props.onAmrChange([{ organismId: 1 }], true);
    props.onAmrLoaded(true);
    props = app.render();
    props.onAmrChange([{ organismId: 2 }]);
    app.setResponse({ status: 'error', statusCode: 409, code: 'AMR_DISABLED' });
    await app.render().handleSubmit();
    assert.equal(app.sent.length, 1);
    assert.equal(app.saved, 0);
    assert.equal(app.render().amrDirty, true);
});

test('other result conflicts retain their original explanation', async () => {
    const app = resultEditor();
    let props = app.render();
    props.onAmrChange([{ organismId: 1 }], true);
    props.onAmrLoaded(true);
    props = app.render();
    props.onAmrChange([{ organismId: 2 }]);
    app.setResponse({ status: 'error', statusCode: 409, message: 'Result changed. Reload before saving.' });
    await app.render().handleSubmit();
    assert.deepEqual(app.errors, ['Result changed. Reload before saving.']);
    assert.equal(app.render().amrDirty, true);
});

test('disabled, unavailable or still-loading AMR never blocks a legacy drug result with no draft', async () => {
    for (const status of ['disabled', 'error', 'enabled']) {
        const app = resultEditor();
        app.setStatus(status);
        await app.render().handleSubmit();
        assert.equal(app.sent.length, 1);
        assert.equal(Object.hasOwn(app.sent[0], 'amrIsolates'), false);
        assert.equal(app.confirmations.length, 0);
    }
});
