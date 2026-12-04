const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = readFileSync(path.join(__dirname, '..', 'components', 'Expense', 'InvoiceListComponent.jsx'), 'utf8');
const workspaceStyles = readFileSync(path.join(__dirname, '..', 'components', 'Expense', 'InvoiceWorkspace.module.css'), 'utf8');

function nodes(tree, predicate) {
    if (tree == null || typeof tree !== 'object') return [];
    if (Array.isArray(tree)) return tree.flatMap(child => nodes(child, predicate));
    return [...(predicate(tree) ? [tree] : []), ...nodes(tree.props?.children, predicate)];
}

function setup({ reverseAllowed = true, reversalResponse = { status: 'success', data: { success: true } }, reversalThrows = null, accountResponse = { success: true, data: [] }, unpaid = false } = {}) {
    let cursor = 0;
    const hookValues = [];
    const registeredEffects = [];
    const effectIndexes = new Set();
    const calls = { customPost: [], customFetch: [] };
    const invoice = {
        id: 31,
        invoice_number: 'INV-31',
        invoice_date: '2026-12-01',
        due_date: null,
        created_on: '2026-12-01T22:01:01Z',
        total_amount: 25.1,
        tax_amount: 0,
        status: unpaid ? 'Approved' : 'Paid',
        is_reversed: 0,
        final_payment_status: 'Paid',
        expense_count: 1,
        groupId: 17,
        merchant_name: 'Test supplier',
    };
    const payment = {
        id: 81,
        expense_id: 44,
        invoice_id: invoice.id,
        amount: 25.1,
        payment_date: '2026-12-01',
        method: 'cash',
        status: 'Paid',
        is_reversed: 0,
    };
    const useState = initial => {
        const index = cursor++;
        if (!(index in hookValues)) hookValues[index] = typeof initial === 'function' ? initial() : initial;
        return [hookValues[index], next => {
            hookValues[index] = typeof next === 'function' ? next(hookValues[index]) : next;
        }];
    };
    const useRef = initial => {
        const index = cursor++;
        if (!(index in hookValues)) hookValues[index] = { current: initial };
        return hookValues[index];
    };
    const useEffect = effect => {
        const index = cursor++;
        if (!effectIndexes.has(index)) {
            effectIndexes.add(index);
            registeredEffects.push(effect);
        }
    };
    const react = { useState, useRef, useEffect, useCallback: callback => { cursor++; return callback; } };
    const Modal = Object.assign(function Modal() {}, {
        Header: 'ModalHeader',
        Title: 'ModalTitle',
        Body: 'ModalBody',
        Footer: 'ModalFooter',
    });
    const iconNames = [
        'RiMoneyDollarCircleLine', 'RiFileList2Line', 'RiInboxArchiveLine', 'RiCalendarEventLine', 'RiCheckboxCircleLine',
        'RiFilter3Line', 'RiRefreshLine', 'RiSearchLine', 'RiEyeLine', 'RiMoneyDollarBoxLine',
    ];
    const iconMocks = Object.fromEntries(iconNames.map(name => [name, name]));
    const exports = {};

    const jsxRuntime = {
        jsx: (type, props, key) => ({ type, props: props || {}, key }),
        jsxs: (type, props, key) => ({ type, props: props || {}, key }),
        Fragment: 'Fragment',
    };
    const dependencies = {
        react,
        'react/jsx-runtime': jsxRuntime,
        'next/link': { __esModule: true, default: 'Link' },
        'next/navigation': {
            useRouter: () => ({ replace() {}, push() {} }),
            useSearchParams: () => ({ get: () => null }),
        },
        '../../components/Auth/customFetch': {
            currencyFormatter: { format: value => `GHS ${Number(value).toFixed(2)}` },
            customFetch: async endpoint => {
                calls.customFetch.push(endpoint);
                if (endpoint === 'accounting/authority/mine') {
                    return { result: { permissions: { 'expense.reverse': { allowed: reverseAllowed } } } };
                }
                if (endpoint.startsWith('expenses/invoices?')) return { data: [invoice], total: 1 };
                if (endpoint.startsWith('expenses/group/')) return { expenses: [] };
                if (endpoint.startsWith('expenses/payments?')) return { data: unpaid ? [] : [payment] };
                if (endpoint === 'expenses/payment-accounts?capability=pay') return accountResponse;
                return [];
            },
            customFetchMutation: async () => ({ success: true }),
            customPost: async (...args) => {
                calls.customPost.push(args);
                if (reversalThrows) throw reversalThrows;
                return typeof reversalResponse === 'function' ? reversalResponse(...args) : reversalResponse;
            },
        },
        './InvoiceWorkspace.module.css': new Proxy({}, { get: (_target, key) => String(key) }),
        'react-bootstrap': { Button: 'Button', Modal },
        '@remixicon/react': iconMocks,
    };

    const compiled = ts.transpileModule(source, {
        compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2020,
            jsx: ts.JsxEmit.ReactJSX,
            esModuleInterop: true,
        },
    }).outputText;
    vm.runInNewContext(compiled, {
        exports,
        require: name => {
            if (Object.prototype.hasOwnProperty.call(dependencies, name)) return dependencies[name];
            throw new Error(`Unexpected InvoiceListComponent dependency: ${name}`);
        },
        URLSearchParams,
        Date,
        Number,
        String,
        Math,
        Intl,
        console,
    });

    return {
        calls,
        render() {
            cursor = 0;
            return exports.default({ branchid: 4, employeeid: 22 });
        },
        async startEffects() {
            this.render();
            for (const effect of registeredEffects) effect();
            await this.flush();
        },
        async flush() {
            for (let index = 0; index < 40; index++) await Promise.resolve();
        },
        invoice,
    };
}

async function openPaymentReversal(app) {
    let tree = app.render();
    const invoiceButton = nodes(tree, node => node.type === 'button' && node.props.children === 'INV-31')[0];
    assert.ok(invoiceButton, 'invoice details action should be present');
    await invoiceButton.props.onClick();
    await app.flush();

    tree = app.render();
    const reverseButton = nodes(tree, node => node.type === 'button' && node.props.children === 'Reverse')[0];
    assert.ok(reverseButton, 'authorized user should see an active payment reversal action');
    reverseButton.props.onClick();
    tree = app.render();
    return tree;
}

function findReversalSubmit(tree) {
    return nodes(tree, node => node.type === 'Button' && node.props.children === 'Reverse Payment')[0];
}

test('invoice overview uses the four colored patient-dashboard metric cards', async () => {
    const app = setup();
    await app.startEffects();
    const tree = app.render();
    const tones = ['blue', 'green', 'orange', 'violet'];
    const cards = nodes(tree, node => node.type === 'article' && tones.includes(node.props?.['data-tone']));
    assert.equal(cards.length, 4);
    assert.deepEqual(cards.map(card => card.props['data-tone']), ['blue', 'green', 'orange', 'violet']);
    assert.equal(nodes(app.render(), node => node.props?.role === 'progressbar').length, 4);
});

test('invoice summary values use a smaller responsive size and wrap within cards', () => {
    assert.match(workspaceStyles, /\.metricValue\s*\{[^}]*font-size:clamp\(1\.05rem,1\.6vw,1\.8rem\)/);
    assert.match(workspaceStyles, /\.metricValue\s*\{[^}]*min-width:0;[^}]*overflow-wrap:anywhere;/);
});

test('invoice detail tables fit their sections and wrap long values', () => {
    assert.match(workspaceStyles, /\.detailTable\s*\{[^}]*min-width:0;[^}]*table-layout:fixed;/);
    assert.match(workspaceStyles, /\.detailTable td\s*\{[^}]*overflow-wrap:anywhere;/);
    assert.doesNotMatch(workspaceStyles, /\.detailTable\s*\{[^}]*min-width:540px;/);
});

test('invoice details modal presents labeled information and keeps payment reversal actions', async () => {
    const app = setup();
    await app.startEffects();
    const invoiceButton = nodes(app.render(), node => node.type === 'button' && node.props.children === 'INV-31')[0];
    await invoiceButton.props.onClick();
    await app.flush();

    const tree = app.render();
    const modal = nodes(tree, node => node.type?.name === 'Modal' && node.props.show === true)[0];
    assert.equal(modal.props.size, 'xl');
    assert.deepEqual(
        nodes(modal, node => node.type === 'h3').map(node => node.props.children),
        ['Invoice Information', 'Financial Details', 'Related Expenses', 'Payment & Reversal Details']
    );
    assert.equal(nodes(modal, node => node.type === 'h2' && node.props.children === 'INV-31').length, 1);
    assert.equal(nodes(modal, node => node.type === 'button' && node.props.children === 'Reverse').length, 1);
});

test('reports a payment-source lookup failure instead of claiming access is missing', async () => {
    const app = setup({ unpaid: true, accountResponse: { success: false, message: 'Payment sources unavailable' } });
    await app.startEffects();
    const button = nodes(app.render(), node => node.type === 'Button' && Array.isArray(node.props.children) && node.props.children.includes(' Record payment'))[0];
    assert.ok(button);
    await button.props.onClick();
    const tree = app.render();
    assert.ok(nodes(tree, node => node.props?.role === 'alert' && node.props.children === 'Payment sources unavailable').length);
    assert.equal(nodes(tree, node => node.type === 'strong' && node.props.children === 'You do not have payment access to any active payment account.').length, 0);
});

function isOpenModal(node) {
    return node.type?.name === 'Modal' && node.props.show === true;
}

function selectReason(app, tree, value = 'Wrong Amount') {
    const select = nodes(tree, node => node.type === 'select' && node.props.id === 'reversal-reason-select')[0];
    assert.ok(select, 'reversal reason selector should be rendered');
    select.props.onChange({ target: { value } });
    return app.render();
}

async function submitReversal(app, tree) {
    const submit = findReversalSubmit(tree);
    assert.ok(submit, 'reversal submit action should be rendered');
    await submit.props.onClick({ preventDefault() {} });
    await app.flush();
    return app.render();
}

test('active delegated reversal authority reveals the action; denied authority hides it', async () => {
    const granted = setup({ reverseAllowed: true });
    await granted.startEffects();
    const tree = granted.render();
    assert.equal(nodes(tree, node => node.type === 'button' && node.props.children === 'INV-31').length, 1);
    await openPaymentReversal(granted);

    const denied = setup({ reverseAllowed: false });
    await denied.startEffects();
    const deniedTree = denied.render();
    assert.equal(nodes(deniedTree, node => node.type === 'button' && node.props.children === 'Reverse').length, 0);
    assert.equal(nodes(deniedTree, node => node.type === 'button' && node.props.children === 'INV-31').length, 1);
});

test('a failed reversal authority check is visible instead of silently hiding the action', async () => {
    const app = setup({ reverseAllowed: null });
    await app.startEffects();
    const alerts = nodes(app.render(), node => node.props?.role === 'alert');
    assert.ok(alerts.some(node => String(node.props.children).includes('Unable to check payment reversal authority')));
});

test('reversal reason is mandatory and a valid selected reason enables submission', async () => {
    const app = setup();
    await app.startEffects();
    let tree = await openPaymentReversal(app);
    let submit = findReversalSubmit(tree);
    assert.equal(submit.props.disabled, true);

    tree = await submitReversal(app, tree);
    const reasonAlert = nodes(tree, node => node.props?.role === 'alert').find(node => /Select a reversal reason/.test(String(node.props.children)));
    assert.ok(reasonAlert);
    assert.equal(app.calls.customPost.length, 0);

    tree = selectReason(app, tree, 'other');
    let customReason = nodes(tree, node => node.type === 'textarea' && node.props.id === 'custom-reason')[0];
    assert.ok(customReason);
    customReason.props.onChange({ target: { name: 'reversalReason', value: 'ok' } });
    tree = app.render();
    assert.equal(findReversalSubmit(tree).props.disabled, true);
    assert.equal(app.calls.customPost.length, 0);

    customReason = nodes(tree, node => node.type === 'textarea' && node.props.id === 'custom-reason')[0];
    customReason.props.onChange({ target: { name: 'reversalReason', value: 'Wrong amount' } });
    tree = app.render();
    submit = findReversalSubmit(tree);
    assert.equal(submit.props.disabled, false);
});

test('failed reversal response is shown in the modal without presenting success', async () => {
    const app = setup({
        reversalResponse: { status: 'error', message: 'No active expense.reverse delegation for this branch' },
    });
    await app.startEffects();
    let tree = await openPaymentReversal(app);
    tree = selectReason(app, tree);
    tree = await submitReversal(app, tree);

    const alert = nodes(tree, node => node.props?.role === 'alert').find(node => /expense\.reverse/.test(String(node.props.children)));
    assert.ok(alert);
    assert.match(String(alert.props.children), /No active expense\.reverse delegation for this branch/);
    assert.equal(nodes(tree, isOpenModal).length, 2);
    assert.equal(app.calls.customPost.length, 1);
});

test('uncertain server response and thrown request error remain visible for safe retry', async t => {
    const scenarios = [
        {
            label: 'structured uncertain response',
            setup: () => setup({
                reversalResponse: {
                    status: false,
                    success: false,
                    message: 'The server response could not be confirmed. Retry the original operation.',
                },
            }),
            expected: /server response could not be confirmed/i,
        },
        {
            label: 'request failure',
            setup: () => setup({ reversalThrows: new Error('Request timed out; outcome unknown') }),
            expected: /reversal response could not be confirmed/i,
        },
    ];

    for (const scenario of scenarios) {
        await t.test(scenario.label, async () => {
            const app = scenario.setup();
            await app.startEffects();
            let tree = await openPaymentReversal(app);
            tree = selectReason(app, tree);
            tree = await submitReversal(app, tree);
            const alert = nodes(tree, node => node.props?.role === 'alert').find(node => scenario.expected.test(String(node.props.children)));
            assert.ok(alert, `expected displayed reversal error; calls=${app.calls.customPost.length}, alerts=${nodes(tree, node => node.props?.role === 'alert').map(node => String(node.props.children)).join(' | ')}`);
            assert.match(String(alert.props.children), scenario.expected);
            assert.equal(nodes(tree, isOpenModal).length, 2);
        });
    }
});
