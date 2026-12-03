const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');

const source = readFileSync(path.join(__dirname, '..', 'app', 'operations', 'laboratory', 'amr', 'page.tsx'), 'utf8');
const text = tree => tree == null || typeof tree === 'boolean' ? '' : typeof tree !== 'object' ? String(tree)
    : Array.isArray(tree) ? tree.map(text).join('') : text(tree.props?.children);
const nodes = (tree, predicate) => !tree || typeof tree !== 'object' ? [] : Array.isArray(tree)
    ? tree.flatMap(item => nodes(item, predicate))
    : [...(predicate(tree) ? [tree] : []), ...nodes(tree.props?.children, predicate)];

function dashboard(report, status = 'enabled') {
    let cursor = 0;
    const state = [], deps = [], effects = [], requests = [];
    const react = {
        ...React,
        useState(initial) {
            const index = cursor++;
            if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
            return [state[index], value => { state[index] = typeof value === 'function' ? value(state[index]) : value; }];
        },
        useRef(initial) {
            const index = cursor++;
            if (!(index in state)) state[index] = { current: initial };
            return state[index];
        },
        useMemo(factory, values) {
            const index = cursor++;
            if (!deps[index] || values.some((value, i) => !Object.is(value, deps[index][i]))) {
                deps[index] = values;
                state[index] = factory();
            }
            return state[index];
        },
        useCallback(callback, values) { return react.useMemo(() => callback, values); },
        useEffect(callback, values) {
            const index = cursor++;
            if (!deps[index] || values.some((value, i) => !Object.is(value, deps[index][i]))) {
                deps[index] = values;
                effects.push(callback);
            }
        },
    };
    const exports = {};
    vm.runInNewContext(ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
    }).outputText, {
        exports, URLSearchParams, window: { location: { hash: '' } },
        require(name) {
            if (name === 'react') return react;
            if (name === 'react/jsx-runtime') return require(name);
            if (name === '@remixicon/react') return { RiDownload2Line: () => null, RiFlaskLine: () => null, RiPieChart2Line: () => null };
            if (name.endsWith('.module.css')) return { __esModule: true, default: new Proxy({}, { get: (_, key) => key }) };
            if (name.endsWith('useAmrSetting')) return { useAmrSetting: () => ({ status, refresh() {} }) };
            if (name.endsWith('useApplicationContext')) return { useApplicationSettings: () => ({ applicationsettings: {} }) };
            if (name.endsWith('customFetch')) return {
                customFetch: async url => {
                    requests.push(url);
                    return url.includes('catalogue') ? { success: true, data: { organisms: [], antibiotics: [], sampleTypes: [] } } : report;
                },
            };
            throw new Error(`Unexpected dependency ${name}`);
        },
    });
    return {
        render() { cursor = 0; const result = exports.default(); return typeof result?.type === 'function' ? result.type(result.props) : result; },
        async load() { effects.splice(0).forEach(effect => effect()); for (let i = 0; i < 10; i++) await Promise.resolve(); },
        requests,
    };
}

test('shows saved isolates awaiting validation separately from the validated antibiogram', async () => {
    const app = dashboard({ success: true, data: {
        count: 0, cohorts: [], awaitingValidation: 1, awaitingManagerApproval: 0,
        policy: { minimumTested: 30, intermediate: 'include_in_denominator' },
    } });
    app.render(); await app.load();
    const output = text(app.render());
    assert.match(output, /1 saved isolate matching these filters awaits result validation or revalidation/);
    assert.match(output, /No validated AST data matches these filters/);
});

test('disabled and unavailable dashboards never request AMR data', async () => {
    for (const status of ['disabled', 'error', 'loading']) {
        const app = dashboard(null, status);
        const output = text(app.render());
        await app.load();
        assert.match(output, status === 'disabled' ? /AMR is disabled/ : status === 'error' ? /setting unavailable/ : /Checking AMR/);
        assert.doesNotMatch(output, /No validated AST data/);
    }
});

test('does not present an unavailable report as zero validated isolates', async () => {
    const app = dashboard({ success: false, message: 'Report unavailable' });
    app.render(); await app.load();
    const output = text(app.render());
    assert.match(output, /Report unavailable/);
    assert.doesNotMatch(output, /No validated AST data matches/);
});

test('matrix shows resistance using the actual denominator and keeps standards separate', async () => {
    const app = dashboard({ success: true, data: {
        count: 4, awaitingValidation: 0, awaitingManagerApproval: 0,
        policy: { minimumTested: 1, intermediate: 'include_in_denominator' },
        cohorts: [
            { standard: 'CLSI', standardVersion: '2026', eligibleIsolates: 4, excludedDuplicates: 0, cells: [
                { organismId: 1, antibioticId: 1, organism: 'Organism A', antibiotic: 'Drug A', susceptible: 1, intermediate: 2, resistant: 1, tested: 4, denominator: 4, susceptiblePercent: 25, belowThreshold: false },
                { organismId: 2, antibioticId: 2, organism: 'Organism B', antibiotic: 'Drug B', susceptible: 3, intermediate: 0, resistant: 0, tested: 3, denominator: 3, susceptiblePercent: 100, belowThreshold: false },
            ] },
            { standard: 'EUCAST', standardVersion: '2025', eligibleIsolates: 1, excludedDuplicates: 0, cells: [
                { organismId: 1, antibioticId: 1, organism: 'Organism A', antibiotic: 'Drug A', susceptible: 0, intermediate: 0, resistant: 1, tested: 1, denominator: 1, susceptiblePercent: 0, belowThreshold: false },
            ] },
        ],
    } });
    app.render(); await app.load(); const tree = app.render();
    const matrices = nodes(tree, node => node.type === 'table' && node.props['aria-label']?.includes('resistance matrix'));
    assert.equal(matrices.length, 2);
    assert.match(text(matrices[0]), /Organism A/);
    assert.match(text(matrices[0]), /Drug A/);
    assert.match(text(matrices[0]), /25\.0%.*1\s*\/\s*4/);
    assert.match(text(matrices[0]), /0\.0%.*0\s*\/\s*3/);
    assert.match(text(matrices[1]), /100\.0%.*1\s*\/\s*1/);
    assert.doesNotMatch(text(matrices[1]), /Organism B/);
    assert.ok(nodes(matrices[0], node => node.type === 'td' && text(node).includes('Not tested')).length);
});

test('matrix does not disclose suppressed counts or present a zero denominator as zero resistance', async () => {
    const app = dashboard({ success: true, data: {
        count: 2, awaitingValidation: 0, awaitingManagerApproval: 0,
        policy: { minimumTested: 2, intermediate: 'exclude' },
        cohorts: [{ standard: 'CLSI', standardVersion: '2026', eligibleIsolates: 2, excludedDuplicates: 0, cells: [
            { organismId: 1, antibioticId: 1, organism: 'Organism A', antibiotic: 'Drug A', susceptible: 1, intermediate: 0, resistant: 0, tested: 1, denominator: 1, susceptiblePercent: 100, belowThreshold: true },
            { organismId: 1, antibioticId: 2, organism: 'Organism A', antibiotic: 'Drug B', susceptible: 0, intermediate: 2, resistant: 0, tested: 2, denominator: 0, susceptiblePercent: null, belowThreshold: false },
        ] }],
    } });
    app.render(); await app.load(); const tree = app.render();
    const matrix = nodes(tree, node => node.type === 'table' && node.props['aria-label']?.includes('resistance matrix'))[0];
    assert.ok(matrix);
    assert.match(text(matrix), /Suppressed/);
    assert.match(text(matrix), /No denominator/);
    assert.doesNotMatch(text(matrix), /0\.0%/);
    const suppressedRow = nodes(tree, node => node.type === 'tr' && nodes(node, child => child.type === 'td' && text(child) === 'Drug A').length)[0];
    assert.deepEqual(nodes(suppressedRow, node => node.type === 'td').slice(2, 7).map(text), ['—', '—', '—', '—', '—']);
});

test('shows resistance and susceptibility together using the selected denominator', async () => {
    const app = dashboard({ success: true, data: {
        count: 4, awaitingValidation: 0, awaitingManagerApproval: 0,
        policy: { minimumTested: 1, intermediate: 'include_in_denominator' },
        cohorts: [{ standard: 'CLSI', standardVersion: '2026', eligibleIsolates: 4, excludedDuplicates: 0, cells: [
            { organismId: 1, antibioticId: 1, organism: 'Organism A', antibiotic: 'Drug A', susceptible: 2, intermediate: 1, resistant: 1, tested: 4, denominator: 4, susceptiblePercent: 50, belowThreshold: false },
        ] }],
    } });
    app.render(); await app.load(); const tree = app.render();
    const matrix = nodes(tree, node => node.type === 'table' && node.props['aria-label']?.includes('resistance matrix'))[0];
    assert.match(text(matrix), /R 25\.0%.*R 1\s*\/\s*4/);
    assert.match(text(matrix), /S 50\.0%.*S 2\s*\/\s*4/);
    assert.equal(nodes(tree, node => node.type === 'button' && node.props['aria-pressed'] !== undefined).length, 0);
    assert.equal(nodes(tree, node => node.type === 'details').length, 0);
    for (const section of ['Advanced filters & reporting policy', 'Detailed S / I / R results', 'About this report', 'Organism catalogue management']) {
        assert.match(text(tree), new RegExp(section.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    }
});

test('advanced reporting policy changes are applied explicitly', async () => {
    const app = dashboard({ success: true, data: {
        count: 0, cohorts: [], awaitingValidation: 0, awaitingManagerApproval: 0,
        policy: { minimumTested: 30, intermediate: 'include_in_denominator' },
    } });
    app.render(); await app.load(); let tree = app.render();
    const minimum = nodes(tree, node => node.type === 'input' && node.props.type === 'number')[0];
    minimum.props.onChange({ target: { value: '1' } });
    tree = app.render();
    assert.match(text(tree), /Minimum tested: 30/);
    assert.equal(app.requests.filter(url => url.includes('antibiogram')).length, 1);
    nodes(tree, node => node.type === 'button' && text(node) === 'Apply filters')[0].props.onClick();
    app.render(); await app.load(); app.render();
    assert.match(app.requests.filter(url => url.includes('antibiogram'))[1], /minimumTested=1/);
});

test('large matrices paginate both organisms and antibiotics without dropping results', async () => {
    const cells = Array.from({ length: 21 }, (_, index) => ({
        organismId: index + 1, antibioticId: index % 13 + 1,
        organism: `Organism ${String(index + 1).padStart(2, '0')}`,
        antibiotic: `Drug ${String(index % 13 + 1).padStart(2, '0')}`,
        susceptible: 1, intermediate: 0, resistant: 1, tested: 2, denominator: 2, susceptiblePercent: 50, belowThreshold: false,
    }));
    const app = dashboard({ success: true, data: {
        count: 21, awaitingValidation: 0, awaitingManagerApproval: 0,
        policy: { minimumTested: 1, intermediate: 'include_in_denominator' },
        cohorts: [{ standard: 'CLSI', standardVersion: '2026', eligibleIsolates: 21, excludedDuplicates: 0, cells }],
    } });
    app.render(); await app.load(); let tree = app.render();
    let matrix = nodes(tree, node => node.type === 'table' && node.props['aria-label']?.includes('resistance matrix'))[0];
    assert.match(text(matrix), /Organism 01/);
    assert.doesNotMatch(text(matrix), /Organism 21/);
    assert.doesNotMatch(text(matrix), /Drug 13/);
    nodes(tree, node => node.type === 'button' && text(node) === 'Next organisms')[0].props.onClick();
    tree = app.render();
    nodes(tree, node => node.type === 'button' && text(node) === 'Next antibiotics')[0].props.onClick();
    tree = app.render();
    matrix = nodes(tree, node => node.type === 'table' && node.props['aria-label']?.includes('resistance matrix'))[0];
    assert.match(text(matrix), /Organism 21/);
    assert.match(text(matrix), /Drug 13/);
    assert.match(text(tree), /Organisms 21–21 of 21/);
    assert.match(text(tree), /Antibiotics 13–13 of 13/);
});
