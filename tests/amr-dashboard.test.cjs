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

function dashboard(report) {
    let cursor = 0;
    const state = [], deps = [], effects = [];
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
        compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText, {
        exports, URLSearchParams, window: { location: { hash: '' } },
        require(name) {
            if (name === 'react') return react;
            if (name === 'react/jsx-runtime') return require(name);
            if (name.endsWith('customFetch')) return {
                customFetch: async url => url.includes('catalogue')
                    ? { success: true, data: { organisms: [], antibiotics: [], sampleTypes: [] } }
                    : report,
            };
            throw new Error(`Unexpected dependency ${name}`);
        },
    });
    return {
        render() { cursor = 0; return exports.default(); },
        async load() { effects.splice(0).forEach(effect => effect()); for (let i = 0; i < 10; i++) await Promise.resolve(); },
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

test('does not present an unavailable report as zero validated isolates', async () => {
    const app = dashboard({ success: false, message: 'Report unavailable' });
    app.render(); await app.load();
    const output = text(app.render());
    assert.match(output, /Report unavailable/);
    assert.doesNotMatch(output, /No validated AST data matches/);
});
