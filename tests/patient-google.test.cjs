const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');

const root = path.join(__dirname, '..');
function load(file, mocks, globals = {}) {
    const exports = {};
    const source = ts.transpileModule(readFileSync(path.join(root, file), 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText;
    vm.runInNewContext(source, {
        exports, Error, Number, String, JSON, AbortSignal, fetch: global.fetch, ...globals,
        require: name => mocks[name] || require(name),
    });
    return exports;
}

const google = load('lib/patientGoogle.ts', {});
const good = { challenge: 'a'.repeat(43), nonce: 'b'.repeat(43), expiresIn: 300 };

test('Google challenges reject invalid or overlong challenge lifetimes', () => {
    assert.equal(google.googleChallenge(good).nonce, good.nonce);
    for (const bad of [null, { ...good, nonce: '' }, { ...good, challenge: 'a' }, { ...good, expiresIn: 0 }, { ...good, expiresIn: 301 }]) {
        assert.throws(() => google.googleChallenge(bad), /Invalid Google sign-in response/);
    }
});

test('Google credentials travel only in same-origin POST bodies and failures are surfaced', async () => {
    let captured;
    await google.patientGoogleRequest('public/google/complete', { facility: 'TEST', challenge: good.challenge, credential: 'synthetic-token' }, async (url, options) => {
        captured = { url, options };
        return { ok: true, json: async () => ({ status: 'success', token: 'session' }) };
    });
    assert.equal(captured.url, '/api/v1/patient-portal/public/google/complete');
    assert.equal(captured.options.method, 'POST');
    assert.equal(captured.options.credentials, 'same-origin');
    assert.doesNotMatch(captured.url, /synthetic-token|aaaaa/);
    assert.equal(JSON.parse(captured.options.body).credential, 'synthetic-token');
    await assert.rejects(google.patientGoogleRequest('google', undefined, async () => ({
        ok: false, json: async () => ({ status: 'error', message: 'Session expired' }),
    })), /Session expired/);
    await assert.rejects(google.patientGoogleRequest('google', undefined, async () => { throw new Error('network'); }), /Unable to reach the patient portal/);
});

function harness(componentFile, stubs, initial = {}) {
    const state = [];
    let cursor = 0;
    const hooks = {
        ...React,
        useEffect() {},
        useState(value) {
            const index = cursor++;
            if (!(index in state)) state[index] = index in initial ? initial[index] : value;
            return [state[index], next => { state[index] = typeof next === 'function' ? next(state[index]) : next; }];
        },
    };
    const component = load(componentFile, { react: hooks, ...stubs }, {
        localStorage: { setItem() {} }, sessionStorage: {},
        window: { location: { assign() {} } },
    }).default;
    return { render() { cursor = 0; return component(); } };
}

function find(tree, predicate) {
    if (!tree || typeof tree !== 'object') return undefined;
    if (predicate(tree)) return tree;
    for (const child of [tree.props?.children].flat(Infinity)) {
        const found = find(child, predicate);
        if (found) return found;
    }
}
const settle = () => new Promise(resolve => setImmediate(resolve));
const fakeStyle = new Proxy({}, { get: (_, key) => String(key) });
const GoogleButton = () => null;
const common = {
    'react-bootstrap': { Alert: 'alert', Button: 'button', Form: Object.assign('form', { Group: 'group', Label: 'label', Control: 'input' }), Spinner: 'span' },
    '../../lib/patientPortal': { errorMessage: error => error.message },
    '../../lib/patientGoogle': google,
    './GoogleIdentityButton': { __esModule: true, default: GoogleButton },
    './PatientAccessShell': { accessStyles: fakeStyle },
    './portal.module.css': { __esModule: true, default: fakeStyle },
    '@remixicon/react': { RiGoogleFill: 'icon' },
};

test('Google button binds the server nonce and accepts a credential only once', () => {
    let config;
    let rendered = 0;
    let accepted = 0;
    const cleanup = [];
    let ref = 0;
    const hooks = {
        ...React,
        useState: () => [true, () => {}],
        useRef: value => ++ref === 1 ? { current: { replaceChildren() {} } } : { current: value },
        useEffect: effect => { const result = effect(); if (result) cleanup.push(result); },
    };
    const button = load('components/PatientPortal/GoogleIdentityButton.tsx', {
        react: hooks, 'next/script': { __esModule: true, default: 'script' },
    }, { window: { google: { accounts: { id: {
        initialize: options => { config = options; }, renderButton: () => { rendered++; },
    } } } } }).default;
    button({ clientId: 'client-id', nonce: good.nonce, onCredential: () => { accepted++; }, onError: message => { throw Error(message); } });
    assert.equal(config.nonce, good.nonce);
    assert.equal(config.auto_select, false);
    assert.equal(rendered, 1);
    config.callback({ credential: 'synthetic-token' });
    config.callback({ credential: 'synthetic-token' });
    cleanup.forEach(fn => fn());
    config.callback({ credential: 'synthetic-token' });
    assert.equal(accepted, 1);
});

test('patient login requests facility-bound challenge before accepting a Google credential', async () => {
    const calls = [];
    const request = async (endpoint, body) => {
        calls.push({ endpoint, body });
        if (endpoint === 'public/google/start') return { data: { ...good, googleClientId: 'client-id' } };
        return { status: 'success', token: 'session', tenantId: 7 };
    };
    let session;
    const h = harness('components/PatientPortal/GooglePatientLogin.tsx', {
        ...common,
        '../../lib/patientGoogle': { ...google, patientGoogleRequest: request },
        '../../lib/patientPortalSession': { establishPatientSession: async response => { session = response; return {}; } },
        '../../lib/catalogAppointmentSelection': { catalogLoginDestination: () => '/patientportal' },
    });
    find(h.render(), node => node.props?.id === 'google-facility').props.onChange({ target: { value: 'FACILITY' } });
    find(h.render(), node => node.type === 'button').props.onClick();
    await settle();
    const button = find(h.render(), node => node.type === GoogleButton);
    assert.equal(button.props.nonce, good.nonce);
    button.props.onCredential('synthetic-token');
    await settle();
    assert.equal(calls[1].endpoint, 'public/google/complete');
    assert.deepEqual(JSON.parse(JSON.stringify(calls[1].body)), { facility: 'FACILITY', challenge: good.challenge, credential: 'synthetic-token' });
    assert.equal(session.tenantId, 7);
});

test('account linking requires current password and unlink clears the revoked session', async () => {
    const calls = [];
    let signedOut = false;
    const request = async (endpoint, body) => {
        calls.push({ endpoint, body });
        if (endpoint === 'google/link/start') return { data: good };
        if (endpoint === 'google/link/complete') return { data: { linked: true } };
        return { data: { linked: false, signInAgain: true } };
    };
    const h = harness('components/PatientPortal/GoogleAccountLink.tsx', {
        ...common,
        '../../lib/patientGoogle': { ...google, patientGoogleRequest: request },
        '../Auth/customFetch': { handleLogout: async (_unused, destination) => { signedOut = destination === '/patient-access/login'; } },
    }, { 0: { enabled: true, linked: false, googleClientId: 'client-id' }, 4: false });
    find(h.render(), node => node.props?.id === 'google-current-password').props.onChange({ target: { value: 'password' } });
    find(h.render(), node => node.type === 'button').props.onClick();
    await settle();
    assert.equal(calls[0].body.currentPassword, 'password');
    find(h.render(), node => node.type === GoogleButton).props.onCredential('synthetic-token');
    await settle();
    assert.equal(calls[1].endpoint, 'google/link/complete');
    find(h.render(), node => node.props?.id === 'google-current-password').props.onChange({ target: { value: 'password' } });
    find(h.render(), node => node.type === 'button').props.onClick();
    await settle();
    assert.equal(calls[2].endpoint, 'google/unlink');
    assert.equal(signedOut, true);
});
