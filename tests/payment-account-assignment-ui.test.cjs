const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = readFileSync(path.join(__dirname, '..', 'app', 'accounting', 'payment-accounts', 'page.tsx'), 'utf8');

function nodes(tree, predicate) {
    if (tree == null || typeof tree !== 'object') return [];
    if (Array.isArray(tree)) return tree.flatMap(child => nodes(child, predicate));
    return [...(predicate(tree) ? [tree] : []), ...nodes(tree.props?.children, predicate)];
}

function setup({ returnedEmployee = 22, refreshFails = false } = {}) {
    let cursor = 0;
    let effect;
    let loads = 0;
    const state = [];
    const messages = { success: [], error: [], warning: [] };
    const calls = [];
    const account = { id: 5, name: 'Cash', account_type: 'cash', currency: 'GHS', gl_account_code: 'standalone', branchid: 4, users: [{ employeeid: 7, username: 'admin', can_pay: 1, can_view: 1, can_reconcile: 0 }] };
    const react = {
        useState(initial) {
            const index = cursor++;
            if (!(index in state)) state[index] = initial;
            return [state[index], value => { state[index] = typeof value === 'function' ? value(state[index]) : value; }];
        },
        useCallback(callback) { cursor++; return callback; },
        useEffect(callback) { cursor++; effect = callback; },
    };
    const toast = Object.fromEntries(Object.keys(messages).map(key => [key, value => messages[key].push(value)]));
    const dependencies = {
        react,
        'react/jsx-runtime': { jsx: (type, props, key) => ({ type, props: props || {}, key }), jsxs: (type, props, key) => ({ type, props: props || {}, key }) },
        '@remixicon/react': { RiAddLine: 'RiAddLine', RiBankCardLine: 'RiBankCardLine', RiUserSettingsLine: 'RiUserSettingsLine' },
        'react-toastify': { toast },
        '../../../components/accounting/ReportShell': { __esModule: true, default: 'ReportShell' },
        '../../../components/Auth/customFetch': {
            customFetch: async endpoint => {
                if (endpoint.endsWith('/manage')) {
                    loads++;
                    if (refreshFails && loads > 1) return { success: false, message: 'Refresh failed' };
                    return { success: true, data: [structuredClone(account)] };
                }
                return { success: true, data: { employees: [{ employeeid: 22, username: 'bruno', role: 'accountant' }], ledgerAccounts: [], accountingEnabled: false } };
            },
            customFetchMutation: async (endpoint, method, body) => {
                calls.push({ endpoint, method, body });
                if (returnedEmployee === 22) account.users.push({ employeeid: 22, username: 'bruno', can_pay: 1, can_view: 1, can_reconcile: 0 });
                return { success: true, data: { payment_account_id: 5, employeeid: returnedEmployee } };
            },
        },
    };
    const exports = {};
    const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
    vm.runInNewContext(compiled, { exports, require: name => dependencies[name], Number, String, Boolean, Array, Error, console });
    const render = () => { cursor = 0; return exports.default(); };
    return {
        calls, messages, render,
        async start() { render(); await effect(); for (let i = 0; i < 10; i++) await Promise.resolve(); },
        async save() {
            let tree = render();
            const selects = nodes(tree, node => node.type === 'select');
            selects.find(node => nodes(node, child => child.type === 'option' && child.props.children === 'Select account').length).props.onChange({ target: { value: '5' } });
            tree = render();
            nodes(tree, node => node.type === 'select').find(node => nodes(node, child => child.type === 'option' && child.props.children === 'Select employee').length).props.onChange({ target: { value: '22' } });
            tree = render();
            await nodes(tree, node => node.type === 'button' && node.props.children === 'Save access')[0].props.onClick();
        },
    };
}

test('confirms the selected employee after saving and refreshing the account list', async () => {
    const app = setup();
    await app.start();
    await app.save();
    assert.equal(app.calls[0].body.target_employeeid, 22);
    assert.deepEqual(app.messages.success, ['Payment-account access saved and confirmed']);
    assert.equal(app.messages.error.length, 0);
});

test('does not report success when the server saves a different employee', async () => {
    const app = setup({ returnedEmployee: 7 });
    await app.start();
    await app.save();
    assert.equal(app.messages.success.length, 0);
    assert.match(app.messages.error[0], /did not confirm access for the selected employee/);
});

test('distinguishes a saved assignment from a failed list refresh', async () => {
    const app = setup({ refreshFails: true });
    await app.start();
    await app.save();
    assert.equal(app.messages.success.length, 0);
    assert.match(app.messages.warning[0], /saved, but the list could not be refreshed/);
});
