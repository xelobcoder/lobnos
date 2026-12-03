const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');

const source = readFileSync(path.join(__dirname, '..', 'components', 'Expense', 'ExpenseLookupSelect.tsx'), 'utf8');

function setup(kind, initialOptions, fetch, initialValue = '') {
    let cursor = 0, value = initialValue, nextTimer = 1;
    const state = [], refs = [], deps = [], cleanups = [], effects = [], timers = new Map();
    const react = {
        ...React,
        useState(initial) {
            const index = cursor++;
            if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
            return [state[index], next => { state[index] = typeof next === 'function' ? next(state[index]) : next; }];
        },
        useRef(initial) { const index = cursor++; return refs[index] ||= { current: initial }; },
        useCallback(callback, values) {
            const index = cursor++;
            if (!deps[index] || values.some((item, i) => !Object.is(item, deps[index][i]))) { deps[index] = values; state[index] = callback; }
            return state[index];
        },
        useEffect(effect, values) {
            const index = cursor++;
            if (!deps[index] || values.some((item, i) => !Object.is(item, deps[index][i]))) {
                deps[index] = values;
                effects.push(() => { cleanups[index]?.(); cleanups[index] = effect(); });
            }
        },
    };
    const exports = {};
    vm.runInNewContext(ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText, {
        exports, URLSearchParams,
        window: {
            setTimeout(callback) { const id = nextTimer++; timers.set(id, callback); return id; },
            clearTimeout(id) { timers.delete(id); },
        },
        require(name) {
            if (name === 'react') return react;
            if (name === 'react/jsx-runtime') return require(name);
            if (name === 'react-select') return { __esModule: true, default: 'Select' };
            if (name.endsWith('customFetch')) return { customFetch: fetch, smallSelectStyles: {} };
            if (name.endsWith('.module.css')) return {};
            throw new Error(`Unexpected dependency ${name}`);
        },
    });
    return {
        render() {
            cursor = 0;
            return exports.default({ kind, initialOptions, employeeId: 3, branchId: 2, value, disabled: false, onChange: next => { value = next; } });
        },
        async flush() { effects.splice(0).forEach(effect => effect()); for (let i = 0; i < 20; i++) await Promise.resolve(); },
        async timers() { const callbacks = [...timers.values()]; timers.clear(); callbacks.forEach(callback => callback()); for (let i = 0; i < 20; i++) await Promise.resolve(); },
    };
}
const nodes = (tree, predicate) => tree == null || typeof tree !== 'object' ? [] : Array.isArray(tree)
    ? tree.flatMap(child => nodes(child, predicate))
    : [...(predicate(tree) ? [tree] : []), ...nodes(tree.props?.children, predicate)];
const select = tree => nodes(tree, node => node.type === 'Select')[0];

function setupMultipleExpenses(response) {
    let cursor = 0;
    const values = [], refs = [], effects = [];
    const react = {
        ...React,
        useState(initial) {
            const index = cursor++;
            if (!(index in values)) values[index] = typeof initial === 'function' ? initial() : initial;
            return [values[index], next => { values[index] = typeof next === 'function' ? next(values[index]) : next; }];
        },
        useRef(initial) { const index = cursor++; return refs[index] ||= { current: initial }; },
        useCallback(callback) { cursor++; return callback; },
        useEffect(effect) { cursor++; effects.push(effect); },
    };
    const file = path.join(__dirname, '..', 'app', 'billing', 'expenses', 'create-multiple-expenses', 'page.tsx');
    const exports = {};
    vm.runInNewContext(ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText, { exports, require(name) {
        if (name === 'react') return react;
        if (name === 'react/jsx-runtime') return require(name);
        if (name === 'react-toastify') return { toast: { error() {}, success() {} } };
        if (name === 'next/navigation') return { useSearchParams: () => ({ get: () => null }) };
        if (name === 'next/link') return { __esModule: true, default: 'Link' };
        if (name === 'react-select') return { __esModule: true, default: 'Select' };
        if (name.endsWith('.module.css')) return {};
        if (name.endsWith('Loader')) return { __esModule: true, default: 'Loader' };
        if (name.endsWith('useApplicationContext')) return { useApplicationSettings: () => ({ applicationsettings: { user: { employeeid: 3 }, branchid: 2 } }) };
        if (name.endsWith('customFetch')) return { customFetch: async () => [], customPost: async () => response, smallSelectStyles: {} };
        throw new Error(`Unexpected dependency ${name}`);
    } });
    const render = () => { cursor = 0; return exports.default(); };
    return { render, load: async () => { effects[2](); for (let i = 0; i < 10; i++) await Promise.resolve(); } };
}

async function submitMultipleExpenses(response) {
    const app = setupMultipleExpenses(response);
    app.render(); await app.load();
    let tree = app.render();
    const byName = name => nodes(tree, node => node.props?.name === name)[0];
    byName('name').props.onChange({ target: { name: 'name', value: 'Reagent' } });
    byName('amount').props.onChange({ target: { name: 'amount', value: '25' } });
    nodes(tree, node => node.props?.['aria-label'] === 'Expense 1 merchant')[0].props.onChange({ value: 1 });
    nodes(tree, node => node.props?.['aria-label'] === 'Expense 1 category')[0].props.onChange({ value: 7 });
    byName('sharedDate').props.onChange({ target: { value: '2026-12-03T10:00' } });
    byName('sharedDescription').props.onChange({ target: { value: 'Supplies' } });
    tree = app.render();
    await nodes(tree, node => node.type === 'form')[0].props.onSubmit({ preventDefault() {} });
    tree = app.render();
    assert.equal(byName('name').props.value, 'Reagent');
    assert.equal(byName('amount').props.value, 25);
    assert.equal(byName('sharedDescription').props.value, 'Supplies');
    return nodes(tree, node => node.props?.role === 'alert')[0].props.children[0];
}

test('multiple-expense submission exposes delegation denial and preserves entered values', async () => {
    assert.match(await submitMultipleExpenses({ status: 'error', message: 'Expense creation authority is required' }), /Expense creation authority is required/);
});

test('multiple-expense submission does not claim failure when the server response is uncertain', async () => {
    const message = 'The server response could not be confirmed. Retry the original operation.';
    const feedback = await submitMultipleExpenses({ status: false, statusCode: 503, code: 'UPSTREAM_UNAVAILABLE', message });
    assert.match(feedback, /could not be confirmed/);
    assert.match(feedback, /Check the expense list before retrying/);
    assert.doesNotMatch(feedback, /No expenses were submitted/);
});

test('category and merchant menus are scrollable and do not scroll the page on opening', () => {
    for (const kind of ['category', 'merchant']) {
        const app = setup(kind, Array.from({ length: 250 }, (_, i) => ({ value: String(i), label: `Option ${i}` })), async () => []);
        const props = select(app.render()).props;
        const menuList = props.styles.menuList({ maxHeight: 'none', overflowY: 'visible' });
        assert.equal(props.maxMenuHeight, 240);
        assert.equal(menuList.maxHeight, 240);
        assert.equal(menuList.overflowY, 'auto');
        assert.equal(props.menuShouldScrollIntoView, false);
    }
});

test('merchant search finds beyond the first page and keeps the selected option after clearing the search', async () => {
    const calls = [];
    const app = setup('merchant', [{ value: '1', label: 'First' }], async url => {
        calls.push(url);
        return [{ id: 501, name: 'Outside initial page' }];
    });
    app.render(); await app.flush();
    select(app.render()).props.onInputChange('Outside & Sons', { action: 'input-change' });
    app.render(); await app.flush(); await app.timers();
    let tree = app.render();
    const request = new URL(calls[0], 'https://facility.test/');
    assert.equal(request.searchParams.get('search'), 'Outside & Sons');
    assert.equal(request.searchParams.get('count'), '100');
    assert.equal(select(tree).props.options[0].value, '501');
    select(tree).props.onChange(select(tree).props.options[0]);
    tree = app.render();
    assert.equal(select(tree).props.value.label, 'Outside initial page');
    assert.equal(select(tree).props.value.value, '501');
});

test('category search ignores older responses and preserves an existing selection', async () => {
    const requests = [];
    let finishOld;
    const app = setup('category', [{ value: '1', label: 'Original' }], url => {
        requests.push(url);
        return requests.length === 1 ? new Promise(resolve => { finishOld = resolve; }) : Promise.resolve([{ id: 3, category: 'New match' }]);
    }, '1');
    app.render(); await app.flush();
    select(app.render()).props.onInputChange('old', { action: 'input-change' });
    app.render(); await app.flush(); await app.timers();
    select(app.render()).props.onInputChange('new', { action: 'input-change' });
    app.render(); await app.flush(); await app.timers();
    finishOld([{ id: 2, category: 'Old match' }]); await app.flush();
    const tree = app.render();
    assert.equal(new URL(requests[1], 'https://facility.test/').searchParams.get('search'), 'new');
    assert.equal(select(tree).props.options[0].label, 'New match');
    assert.equal(select(tree).props.value.label, 'Original');
});

test('merchant list loads another page and failed searches are visible', async () => {
    const initial = Array.from({ length: 100 }, (_, i) => ({ value: String(i + 1), label: `Merchant ${i + 1}` }));
    const calls = [];
    const app = setup('merchant', initial, async url => {
        calls.push(url);
        if (url.includes('search=')) return { status: 'error', message: 'Search unavailable' };
        return [{ id: 101, name: 'Next merchant' }];
    });
    app.render(); await app.flush();
    select(app.render()).props.onMenuScrollToBottom(); await app.flush();
    assert.equal(new URL(calls[0], 'https://facility.test/').searchParams.get('page'), '2');
    assert.equal(select(app.render()).props.options.length, 101);
    select(app.render()).props.onInputChange('missing', { action: 'input-change' });
    app.render(); await app.flush(); await app.timers();
    assert.match(nodes(app.render(), node => node.props?.role === 'alert')[0].props.children[0], /Search unavailable/);
});

test('editing keeps the existing merchant ID even when it is outside the initial page', () => {
    const app = setup('merchant', [{ value: '1', label: 'First merchant' }], async () => [], '501');
    assert.equal(select(app.render()).props.value.value, '501');
    assert.match(select(app.render()).props.value.label, /501/);
});

function setupExpenseForm(editing = false) {
    let cursor = 0, submitted, recordCalls = 0;
    const values = [], refs = [], effects = [];
    const react = {
        ...React,
        useState(initial) {
            const index = cursor++;
            if (!(index in values)) values[index] = typeof initial === 'function' ? initial() : initial;
            return [values[index], next => { values[index] = typeof next === 'function' ? next(values[index]) : next; }];
        },
        useRef(initial) { const index = cursor++; return refs[index] ||= { current: initial }; },
        useEffect(effect) { cursor++; if (!effects.length) effects.push(effect); },
    };
    const file = path.join(__dirname, '..', 'components', 'Expense', 'ExpenseForm.tsx');
    const exports = {};
    vm.runInNewContext(ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText, { exports, document: { getElementById() {} }, require(name) {
        if (name === 'react') return react;
        if (name === 'react/jsx-runtime') return require(name);
        if (name === 'next/navigation') return { useRouter: () => ({ push() {} }), useSearchParams: () => ({ get: () => '42' }) };
        if (name === 'next/link') return { __esModule: true, default: 'Link' };
        if (name === '@remixicon/react') return { RiArrowLeftLine: 'BackIcon', RiFileList3Line: 'ListIcon', RiSave3Line: 'SaveIcon' };
        if (name.endsWith('.module.css')) return {};
        if (name.endsWith('useApplicationContext')) return { useApplicationSettings: () => ({ applicationsettings: { user: { employeeid: 3 }, branchid: 2 } }) };
        if (name.endsWith('customFetch')) return {
            customFetch: async url => url.startsWith('expense/get/category') ? [{ id: 7, category: 'Supplies' }]
                : url.startsWith('expense/merchants') ? [{ id: 1, name: 'Initial merchant' }]
                    : url.startsWith('expenses/record/single') ? (recordCalls++, [{ name: 'Original', date: '2026-01-01 10:00', merchant: 1, category: 7, amount: 10, description: 'Original purpose' }])
                    : { success: true, canApprove: false, canSubmit: true },
            customPost: async (url, method, body) => { submitted = { url, method, body }; return editing ? { status: true } : { expenseId: 99, workflowStatus: body.save_as_draft ? 'draft' : 'pending_approval' }; },
        };
        if (name.endsWith('ExpenseReceipts')) return { __esModule: true, default: 'Receipts', validateReceiptFiles: () => '' };
        if (name.endsWith('ExpenseLookupSelect')) return { __esModule: true, default: 'ExpenseLookupSelect' };
        throw new Error(`Unexpected dependency ${name}`);
    } });
    const render = () => { cursor = 0; return exports.default({ editing }); };
    const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
    return { render, flush, start: () => effects[0](), getSubmitted: () => submitted, getRecordCalls: () => recordCalls };
}

test('single expense has its actions above the form and submits selected IDs', async () => {
    const app = setupExpenseForm();
    app.render(); app.start(); await app.flush();
    let tree = app.render();
    const header = nodes(tree, node => node.type === 'header')[0];
    const form = nodes(tree, node => node.type === 'form')[0];
    const submit = nodes(header, node => node.type === 'button' && node.props.type === 'submit')[0];
    assert.equal(submit.props.form, form.props.id);
    assert.equal(submit.props.disabled, false);
    assert.equal(nodes(form, node => node.type === 'button' && node.props.type === 'submit').length, 0);
    assert.equal(nodes(tree, node => node.type === 'button' && node.props.children === 'Refresh options').length, 1);
    for (const href of ['/billing/expenses/merchants/create', '/billing/expenses/category', '/billing/expenses/create-multiple-expenses']) {
        assert.equal(nodes(form, node => node.type === 'Link' && node.props.href === href).length, 0);
        assert.equal(nodes(tree, node => node.type === 'Link' && node.props.href === href).length, 1);
    }
    const byId = id => nodes(tree, node => node.props?.id === id)[0];
    byId('expense-name').props.onChange({ target: { value: 'Reagent' } });
    byId('expense-amount').props.onChange({ target: { value: '25' } });
    byId('expense-description').props.onChange({ target: { value: 'Reagent purchase' } });
    const controls = nodes(tree, node => node.type === 'ExpenseLookupSelect');
    controls.find(node => node.props.kind === 'category').props.onChange('7');
    controls.find(node => node.props.kind === 'merchant').props.onChange('501');
    tree = app.render();
    await nodes(tree, node => node.type === 'form')[0].props.onSubmit({ preventDefault() {} });
    const submitted = app.getSubmitted();
    assert.equal(submitted.body.category, 7);
    assert.equal(submitted.body.merchant, '501');
    assert.equal(submitted.body.amount, 25);
});

test('saving a draft does not claim it was submitted and offers submission when delegated', async () => {
    const app = setupExpenseForm();
    app.render(); app.start(); await app.flush();
    let tree = app.render();
    for (const [id, value] of [['expense-name', 'Reagent'], ['expense-amount', '25'], ['expense-description', 'Purchase']]) {
        nodes(tree, node => node.props?.id === id)[0].props.onChange({ target: { value } });
    }
    const controls = nodes(tree, node => node.type === 'ExpenseLookupSelect');
    controls.find(node => node.props.kind === 'category').props.onChange('7');
    controls.find(node => node.props.kind === 'merchant').props.onChange('1');
    tree = app.render();
    nodes(tree, node => node.type === 'button' && node.props.children === 'Save draft')[0].props.onClick({ preventDefault() {} });
    await app.flush();
    tree = app.render();
    assert.equal(app.getSubmitted().body.save_as_draft, true);
    assert.equal(nodes(tree, node => node.type === 'h2' && node.props.children === 'Draft saved').length, 1);
    assert.equal(nodes(tree, node => node.type === 'button' && node.props.children === 'Submit for approval').length, 1);
});

test('refreshing options while editing keeps the draft and the form mounted', async () => {
    const app = setupExpenseForm(true);
    app.render(); app.start(); await app.flush();
    let tree = app.render();
    nodes(tree, node => node.props?.id === 'expense-name')[0].props.onChange({ target: { value: 'Unsaved name' } });
    tree = app.render();
    const oldKey = nodes(tree, node => node.type === 'ExpenseLookupSelect')[0].key;
    nodes(tree, node => node.type === 'button' && node.props.children === 'Refresh options')[0].props.onClick();
    tree = app.render();
    assert.equal(nodes(tree, node => node.type === 'form').length, 1);
    assert.equal(nodes(tree, node => node.props?.id === 'expense-name')[0].props.value, 'Unsaved name');
    await app.flush();
    tree = app.render();
    assert.equal(nodes(tree, node => node.props?.id === 'expense-name')[0].props.value, 'Unsaved name');
    assert.equal(app.getRecordCalls(), 1);
    assert.notEqual(nodes(tree, node => node.type === 'ExpenseLookupSelect')[0].key, oldKey);
    await nodes(tree, node => node.type === 'form')[0].props.onSubmit({ preventDefault() {} });
    assert.equal(app.getSubmitted().method, 'PUT');
    assert.equal(app.getSubmitted().body.name, 'Unsaved name');
    assert.equal(app.getSubmitted().body.category, 7);
    assert.equal(app.getSubmitted().body.merchant, '1');
});
