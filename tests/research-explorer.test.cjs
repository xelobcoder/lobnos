const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const root = path.join(__dirname, '..');
const compile = file => ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText;
const nodes = (tree, predicate) => !tree || typeof tree !== 'object' ? [] : Array.isArray(tree) ? tree.flatMap(item => nodes(item, predicate)) : [...(predicate(tree) ? [tree] : []), ...nodes(tree.props?.children, predicate)];
const text = tree => tree == null ? '' : typeof tree !== 'object' ? String(tree) : Array.isArray(tree) ? tree.map(text).join('') : text(tree.props?.children);
const tick = () => new Promise(resolve => setImmediate(resolve));

function harness(role = 'admin') {
    const calls = [], timers = new Map(), states = [], deps = [], cleanups = [], effects = [];
    let cursor = 0, timerId = 0, failNext = false, cancelled = false, rows = [
        { gender: 'female', age: 20, ageUnit: 'years', ageSource: 'recorded', rangeAssessments: { 10: { status: 'within', lower: 10, upper: 20 } } },
        { gender: 'Male', age: 12, ageUnit: 'months', ageSource: 'recorded', rangeAssessments: { 10: { status: 'low', lower: 10, upper: 20 } } },
        { gender: null, age: 12, ageUnit: 'days', ageSource: 'recorded', rangeAssessments: { 10: { status: 'high', lower: 10, upper: 20 } } },
        { gender: 'Other', age: null, ageUnit: null, ageSource: null },
    ];
    const report = (cursor, includePatientId) => ({ test: { id: 7, name: 'FBC' }, columns: [{ id: 10, name: 'Haemoglobin', units: 'g/dL' }], rows: rows.map(row => ({ ...row, clientId: includePatientId ? 'PAT-50' : 'Client 0123456789abcdef0123', accession: 'A1', orderedAt: '2026-01-01', values: { 10: '12' } })), total: 240, nextCursor: cursor ? null : 'next-token' });
    const fetch = async (url, options) => {
        const body = options.body && JSON.parse(options.body);
        calls.push({ url, method: options.method, body });
        if (failNext) { failNext = false; return { ok: false, status: 403, json: async () => ({ status: 'error', message: 'Not authorized' }) }; }
        let data;
        if (url.includes('/tests?')) data = { tests: [{ id: 7, name: 'FBC' }] };
        else if (url.endsWith('/results/query')) data = report(body.cursor, body.includePatientId);
        else if (url.endsWith('/exports') && options.method === 'POST') data = { id: 'job-1', status: 'queued', processedRows: 0 };
        else if (options.method === 'DELETE') { cancelled = true; return { ok: true, status: 204 }; }
        else data = cancelled ? { id: 'job-1', status: 'cancelled', processedRows: 2 } : { id: 'job-1', status: 'completed', processedRows: 3 };
        return { ok: true, status: 200, json: async () => ({ status: 'success', data }) };
    };
    const model = {};
    vm.runInNewContext(compile('app/operations/laboratory/research/researchModel.ts'), { exports: model, fetch, Error, Number, String });
    const react = { ...React,
        useState(initial) { const i = cursor++; if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial; return [states[i], value => { states[i] = typeof value === 'function' ? value(states[i]) : value; }]; },
        useRef(initial) { const i = cursor++; if (!(i in states)) states[i] = { current: initial }; return states[i]; },
        useEffect(fn, next) { const i = cursor++; if (!deps[i] || next.some((value, j) => value !== deps[i][j])) { deps[i] = next; effects.push(() => { cleanups[i]?.(); cleanups[i] = fn(); }); } },
    };
    const exports = {};
    vm.runInNewContext(compile('app/operations/laboratory/research/page.tsx'), {
        exports, Error, Number, String, encodeURIComponent,
        setTimeout(fn, delay) { const id = ++timerId; timers.set(id, { fn, delay }); return id; },
        clearTimeout(id) { timers.delete(id); },
        require(name) {
            if (name === 'react') return react;
            if (name === 'react/jsx-runtime') return require(name);
            if (name === './researchModel') return model;
            if (name.endsWith('.css')) return { __esModule: true, default: new Proxy({}, { get: (_, key) => key }) };
            if (name.includes('useApplicationContext')) return { useApplicationSettings: () => ({ applicationsettings: { user: { role } } }) };
            if (name.includes('/roles')) return { roleAllowed: (value, allowed) => allowed.includes(value) || value === 'superadmin' };
            if (name.includes('DateFilterReusable')) return 'date-filter';
            if (name === '@remixicon/react') return { RiFlaskLine: 'icon' };
            throw new Error(name);
        },
    });
    return {
        calls, model,
        fail() { failNext = true; },
        render() { cursor = 0; const tree = exports.default(); while (effects.length) effects.shift()(); return tree; },
        runTimer(delay) { const entry = [...timers].find(([, timer]) => timer.delay === delay); assert.ok(entry, `timer ${delay}`); timers.delete(entry[0]); entry[1].fn(); },
        input(tree, id, value, checked) { const input = nodes(tree, item => item.props?.id === id)[0]; assert.ok(input, id); input.props.onChange({ target: { value, checked } }); },
        period(tree, preset, start, end) { const picker = nodes(tree, item => item.type === 'date-filter')[0]; assert.ok(picker); picker.props.onChange(preset); picker.props.onDateRangeChange(start, end); },
        button(tree, label) { const button = nodes(tree, item => item.type === 'button' && text(item).includes(label))[0]; assert.ok(button, label); return button; },
    };
}
async function setup(h) {
    let tree = h.render(); h.runTimer(250); await tick(); tree = h.render();
    h.input(tree, 'research-test', '7'); tree = h.render();
    h.period(tree, 'Custom Range', '2026-01-01', '2026-01-31'); return h.render();
}
async function generate(h, tree) {
    nodes(tree, item => item.type === 'form')[0].props.onSubmit({ preventDefault() {} });
    await tick(); return h.render();
}

test('validation defaults to pseudonyms and only administrators can include patient IDs', () => {
    const { model } = harness();
    const draft = { ...model.initialDraft, testId: '7', startDate: '2026-01-01', endDate: '2026-01-31', minAge: '0' };
    const filters = model.filtersFromDraft(draft, [{ id: 7, name: 'FBC' }], true);
    assert.equal(filters.includePatientId, false); assert.equal(filters.minAge, 0);
    assert.equal(model.filtersFromDraft({ ...draft, includePatientId: true }, [{ id: 7 }], true).includePatientId, true);
    assert.throws(() => model.filtersFromDraft({ ...draft, includePatientId: true }, [{ id: 7 }], false), /administrator/);
    assert.throws(() => model.filtersFromDraft({ ...draft, minAge: '30', maxAge: '20' }, [{ id: 7 }], true), /Minimum age/);
});
test('explicit generation, dynamic results and cursor pagination retain applied filters across draft edits', async () => {
    const h = harness(); let tree = await setup(h);
    assert.equal(h.calls.filter(call => call.url.includes('/results/query')).length, 0);
    tree = await generate(h, tree);
    const scrollRegion = nodes(tree, item => item.props?.['aria-label'] === 'Research results table')[0];
    assert.match(scrollRegion.props.className, /scrollArea/); assert.equal(scrollRegion.props.tabIndex, 0);
    assert.match(text(tree), /Haemoglobin \(g\/dL\)/); assert.doesNotMatch(text(tree), /PAT-50/); assert.match(text(tree), /Client 0123456789abcdef0123/); assert.match(text(tree), /240 matching orders/);
    const rowCells = nodes(tree, item => item.type === 'tbody')[0].props.children.map(row => nodes(row, item => item.type === 'td').map(text));
    assert.deepEqual(rowCells.map(row => [row[1], row[2]]), [['F', '20 Y'], ['M', '12 M'], ['—', '12 d'], ['Other', '—']]);
    assert.ok(nodes(tree, item => item.props?.title?.startsWith('Recorded patient age')).length > 0);
    assert.doesNotMatch(text(tree), /Accession|Ordered at|A1/);
    h.period(tree, 'Custom Range', '2026-02-01', '2026-02-28'); tree = h.render();
    assert.match(text(tree), /2026-01-01 to 2026-01-31/);
    h.button(tree, 'Next').props.onClick(); await tick(); tree = h.render();
    const requests = h.calls.filter(call => call.url.includes('/results/query'));
    assert.equal(requests[1].body.cursor, 'next-token'); assert.equal(requests[1].body.startDate, '2026-01-01');
    assert.match(text(tree), /Page 2/);
    assert.equal(h.button(tree, 'Export current report').props.disabled, true);
    assert.match(text(tree), /Export is not yet available/);
});
test('patient ID choice does not require a purpose', async () => {
    const h = harness(); let tree = await setup(h);
    nodes(tree, item => item.type === 'input' && item.props.type === 'checkbox')[0].props.onChange({ target: { checked: true } });
    tree = await generate(h, h.render());
    assert.match(text(tree), /Patient ID/); assert.match(text(tree), /PAT-50/);
    assert.equal(h.calls.find(call => call.url.endsWith('/results/query')).body.includePatientId, true);
    assert.equal(h.calls.find(call => call.url.endsWith('/results/query')).body.purpose, undefined);
});
test('result cells indicate within, low and high ranges without coloring unassessed values', async () => {
    const h = harness(); const tree = await generate(h, await setup(h));
    const cells = nodes(tree, item => item.type === 'tbody')[0].props.children.map(row => nodes(row, item => item.type === 'td')[3]);
    assert.match(cells[0].props.className, /inRange/); assert.match(cells[0].props.title, /Within.*10 to 20/);
    assert.match(cells[1].props.className, /outOfRange/); assert.match(text(cells[1]), /↓/);
    assert.match(cells[2].props.className, /outOfRange/); assert.match(text(cells[2]), /↑/);
    assert.equal(cells[3].props.className, undefined); assert.equal(text(cells[3]), '12');
});
test('all dates uses an unbounded date range', async () => {
    const h = harness(); let tree = await setup(h);
    h.period(tree, 'All', '1926-01-01', '2026-12-04'); tree = await generate(h, h.render());
    const request = h.calls.find(call => call.url.endsWith('/results/query'));
    assert.equal(request.body.startDate, '1000-01-01'); assert.equal(request.body.endDate, '9999-12-30');
    assert.match(text(tree), /All order dates/);
});
test('presets and clearing the date filter update the requested range', async () => {
    const h = harness(); let tree = await setup(h);
    h.period(tree, 'This Month', '2026-12-01', '2026-12-04'); tree = await generate(h, h.render());
    assert.equal(h.calls.find(call => call.url.endsWith('/results/query')).body.startDate, '2026-12-01');
    h.period(tree, '', '', ''); tree = await generate(h, h.render());
    assert.match(text(tree), /Select a valid start and end date/);
    assert.equal(h.calls.filter(call => call.url.endsWith('/results/query')).length, 1);
});
test('reusable date picker emits ranges for presets, custom dates and clearing', () => {
    const exports = {}, changes = [];
    vm.runInNewContext(compile('components/operations/Laboratory/ResuableFilter/DateFilterReusable.tsx'), {
        exports,
        require(name) {
            if (name === 'react') return { ...React, useState: initial => [initial, () => {}] };
            return require(name);
        },
    });
    const picker = (value, startDate, endDate) => exports.default({
        value, startDate, endDate, clearOnEmpty: true,
        onChange: value => changes.push(['selection', value]),
        onDateRangeChange: (start, end) => changes.push(['range', start, end]),
    });
    let tree = picker('', undefined, undefined);
    nodes(tree, item => item.type === 'select')[0].props.onChange({ target: { value: 'Yesterday' } });
    assert.equal(changes[0][1], 'Yesterday');
    assert.match(changes[1][1], /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(changes[1][1], changes[1][2]);
    tree = picker('Custom Range', '2026-01-01', '2026-01-31');
    nodes(tree, item => item.props?.['aria-label'] === 'Custom range start date')[0].props.onChange({ target: { value: '2026-01-05' } });
    assert.deepEqual(changes[2], ['range', '2026-01-05', '2026-01-31']);
    nodes(tree, item => item.type === 'select')[0].props.onChange({ target: { value: '' } });
    assert.deepEqual(changes.slice(-2), [['selection', ''], ['range', '', '']]);
});
test('non-admin cannot opt into patient IDs; failed generation preserves previous results and reports error', async () => {
    const h = harness('scientist'); let tree = await setup(h);
    assert.equal(nodes(tree, item => item.type === 'input' && item.props.type === 'checkbox').length, 0);
    tree = await generate(h, tree); h.fail(); tree = await generate(h, tree);
    assert.match(text(tree), /Not authorized/); assert.match(text(tree), /Haemoglobin/);
});
