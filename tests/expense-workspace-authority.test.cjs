const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');

const source = readFileSync(path.join(__dirname, '..', 'components', 'Expense', 'ExpenseWorkspace.tsx'), 'utf8');
const workspaceStyles = readFileSync(path.join(__dirname, '..', 'components', 'Expense', 'ExpenseWorkspace.module.css'), 'utf8');
const nodes = (tree, predicate) => tree == null || typeof tree !== 'object' ? [] : Array.isArray(tree)
    ? tree.flatMap(child => nodes(child, predicate))
    : [...(predicate(tree) ? [tree] : []), ...nodes(tree.props?.children, predicate)];
const text = tree => tree == null ? '' : typeof tree !== 'object' ? String(tree)
    : Array.isArray(tree) ? tree.map(text).join('') : text(tree.props?.children);

function setup(actions) {
    let cursor = 0;
    const values = [], refs = [], effects = [], mutations = [];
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
    const row = { id: 10, name: 'Supplies', amount: 150, employeeid: 11, approved: 0, date: '2026-12-03', paid_amount: 0, outstanding_amount: 150 };
    const exports = {};
    const Offcanvas = Object.assign('Offcanvas', { Header: 'OffcanvasHeader', Title: 'OffcanvasTitle', Body: 'OffcanvasBody' });
    vm.runInNewContext(ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText, { exports, URLSearchParams, window: { confirm: () => true, prompt: () => 'Reason' }, require(name) {
        if (name === 'react') return react;
        if (name === 'react/jsx-runtime') return require(name);
        if (name === 'next/navigation') return { useRouter: () => ({ push() {}, replace() {} }), useSearchParams: () => ({ get: () => null }) };
        if (name === 'next/link') return { __esModule: true, default: 'Link' };
        if (name === 'react-bootstrap') return { Offcanvas };
        if (name === '@remixicon/react') return { RiAddLine: 'RiAddLine', RiBillLine: 'RiBillLine', RiMoneyDollarCircleLine: 'RiMoneyDollarCircleLine', RiRefreshLine: 'RiRefreshLine', RiSearchLine: 'RiSearchLine', RiTimeLine: 'RiTimeLine' };
        if (name.endsWith('DateFilterReusable')) return { __esModule: true, default: 'DateFilterReusable' };
        if (name.endsWith('.module.css')) return { drawer: 'drawer' };
        if (name.endsWith('useApplicationContext')) return { useApplicationSettings: () => ({ applicationsettings: { user: { employeeid: 22 }, branchid: 4 } }) };
        if (name.endsWith('customFetch')) return { customFetch: async url => url.startsWith('expenses/records') ? [row] : url.includes('next-actions') ? actions : [row], customFetchMutation: async (...args) => { mutations.push(args); return { success: true }; } };
        if (name.endsWith('ExpenseReceipts')) return { __esModule: true, default: 'Receipts' };
        throw new Error(`Unexpected dependency ${name}`);
    } });
    return {
        render() { cursor = 0; return exports.default({}); },
        start() { effects[0](); },
        async flush() { for (let i = 0; i < 30; i++) await Promise.resolve(); },
        mutations,
    };
}

test('review displays reject without approval when only rejection is delegated', async () => {
    const app = setup({ success: true, canApprove: false, canReject: true, reason: 'Approval not delegated' });
    app.render(); app.start(); await app.flush();
    let tree = app.render();
    await nodes(tree, node => node.type === 'button' && node.props.children === 'Review')[0].props.onClick();
    tree = app.render();
    assert.equal(nodes(tree, node => node.type === 'button' && node.props.children === 'Reject expense').length, 1);
    assert.equal(nodes(tree, node => node.type === 'button' && node.props.children === 'Approve expense').length, 0);
    assert.equal(nodes(tree, node => node.type === 'p' && node.props.children === 'Approval not delegated').length, 1);
});

test('failed action checks are reported instead of silently hiding buttons', async () => {
    const app = setup({ success: false, message: 'Cannot verify access' });
    app.render(); app.start(); await app.flush();
    const alerts = nodes(app.render(), node => node.props?.role === 'alert');
    assert.match(text(alerts[0]), /Cannot verify access/);
});

test('a delegated canceller can submit a reason from the expense review', async () => {
    const app = setup({ success: true, canApprove: false, canReject: false, canCancel: true });
    app.render(); app.start(); await app.flush();
    let tree = app.render();
    await nodes(tree, node => node.type === 'button' && node.props.children === 'Review')[0].props.onClick();
    tree = app.render();
    await nodes(tree, node => node.type === 'button' && node.props.children === 'Cancel expense')[0].props.onClick();
    assert.equal(app.mutations[0][0], 'expenses/10/cancel');
    assert.equal(app.mutations[0][1], 'POST');
    assert.equal(app.mutations[0][2].reason, 'Reason');
});

test('expense date filters use the shared date-range component', () => {
    const app = setup({ success: true });
    const tree = app.render();
    const dateFilter = nodes(tree, node => node.type === 'DateFilterReusable');
    assert.equal(dateFilter.length, 1);
    assert.equal(dateFilter[0].props.id, 'expense-date-range');
    assert.equal(typeof dateFilter[0].props.onDateRangeChange, 'function');
    assert.equal(dateFilter[0].props.clearOnEmpty, true);
    assert.equal(nodes(tree, node => node.type === 'input' && node.props.type === 'date').length, 0);
});

test('expense review drawer keeps the theme tokens required by its action buttons', () => {
    const app = setup({ success: true });
    const drawer = nodes(app.render(), node => node.props?.['data-expense-drawer'] === 'true')[0];
    assert.equal(drawer.props.className, 'drawer');
    assert.match(workspaceStyles, /\.drawer\{[^}]*--deep:/);
});
