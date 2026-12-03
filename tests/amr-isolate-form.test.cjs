const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');

const source = readFileSync(path.join(__dirname, '..', 'components', 'LabTestForms', 'AMRIsolateForm.tsx'), 'utf8');

function setup(data) {
    let cursor = 0, insideSetter = false, changeInsideSetter = false, changed = [];
    const state = [], refs = [], deps = [], effects = [], listeners = new Map();
    const react = {
        ...React,
        useState(initial) {
            const index = cursor++;
            if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
            return [state[index], next => {
                insideSetter = true;
                state[index] = typeof next === 'function' ? next(state[index]) : next;
                insideSetter = false;
            }];
        },
        useEffect(effect, values) {
            const index = cursor++;
            if (!deps[index] || values.some((value, i) => !Object.is(value, deps[index][i]))) {
                deps[index] = values;
                effects.push(effect);
            }
        },
        useRef(initial) {
            const index = cursor++;
            if (!refs[index]) refs[index] = { current: initial };
            return refs[index];
        },
        useCallback(callback, values) {
            const index = cursor++;
            if (!deps[index] || values.some((value, i) => !Object.is(value, deps[index][i]))) {
                deps[index] = values;
                state[index] = callback;
            }
            return state[index];
        },
    };
    const exports = {};
    vm.runInNewContext(ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText, {
        exports,
        window: {
            addEventListener(name, callback) { listeners.set(name, callback); },
            removeEventListener(name) { listeners.delete(name); },
        },
        require(name) {
            if (name === 'react') return react;
            if (name === 'react/jsx-runtime') return require(name);
            if (name.endsWith('customFetch')) return { customFetch: async () => typeof data === 'function' ? data() : ({ success: true, data }) };
            throw new Error(`Unexpected dependency ${name}`);
        },
    });
    const props = {
        ascensionid: 123,
        onChange(value) { changed = value; changeInsideSetter ||= insideSetter; },
        onLoaded() {},
    };
    return {
        render() { cursor = 0; return exports.default(props); },
        async load() { effects.splice(0).forEach(effect => effect()); for (let i = 0; i < 10; i++) await Promise.resolve(); },
        focus() { listeners.get('focus')(); },
        get changed() { return changed; },
        get changeInsideSetter() { return changeInsideSetter; },
    };
}

const nodes = (tree, predicate) => tree == null || typeof tree !== 'object' ? [] : Array.isArray(tree)
    ? tree.flatMap(child => nodes(child, predicate))
    : [...(predicate(tree) ? [tree] : []), ...nodes(tree.props?.children, predicate)];
const button = (tree, text) => nodes(tree, node => node.type === 'button' && node.props.children === text)[0];
const selectUnderLabel = (tree, text) => {
    const label = nodes(tree, node => node.type === 'label' && nodes(node, child => child.type === 'span' && child.props.children === text).length)[0];
    return nodes(label, node => node.type === 'select')[0];
};

test('bypassed collection allows an isolate with an empty catalogue and refresh preserves the draft', async () => {
    const data = {
        specimens: [], specimenTypes: [{ id: 3, name: 'STOOL' }], organisms: [], antibiotics: [],
        workflow: { collectionBypassed: true, validationBypassed: true, manualSpecimenCaptureAllowed: true },
    };
    const app = setup(data);
    app.render(); await app.load();
    let tree = app.render();
    assert.equal(button(tree, 'Add isolate').props.disabled, false);
    button(tree, 'Add isolate').props.onClick();
    tree = app.render();
    assert.equal(selectUnderLabel(tree, 'Interpretive standard').props.value, '');
    selectUnderLabel(tree, 'Interpretive standard').props.onChange({ target: { value: 'Other' } });
    tree = app.render();
    assert.equal(nodes(tree, node => node.type === 'input' && node.props.placeholder === 'Enter the exact standard name').length, 1);
    selectUnderLabel(tree, 'Specimen type').props.onChange({ target: { value: '3' } });
    tree = app.render();
    button(tree, 'Add antimicrobial result').props.onClick();
    tree = app.render();
    assert.equal(app.changed[0].specimenTypeId, 3);
    assert.equal(app.changed[0].results.length, 2);
    data.organisms = [{ id: 7, name: 'Example organism' }];
    app.focus();
    await app.load();
    tree = app.render();
    assert.equal(app.changed[0].specimenTypeId, 3);
    assert.equal(app.changed[0].results.length, 2);
    assert.equal(nodes(selectUnderLabel(tree, 'Organism'), node => node.type === 'option' && node.props.children === 'Example organism').length, 1);
    assert.ok(button(tree, 'Refresh organisms'));
    assert.equal(nodes(tree, node => node.type === 'summary' && Array.isArray(node.props.children)
        && node.props.children[0] === 'Organism catalogue (').length, 1);
    assert.equal(nodes(tree, node => node.type === 'strong' && node.props.children === 'The organism catalogue is empty.').length, 0);
    assert.equal(app.changeInsideSetter, false);
});

test('a specimen is still required when manual bypass is not allowed', async () => {
    const app = setup({
        specimens: [], organisms: [], antibiotics: [],
        workflow: { collectionBypassed: false, validationBypassed: false, manualSpecimenCaptureAllowed: false },
    });
    app.render(); await app.load();
    assert.equal(button(app.render(), 'Add isolate').props.disabled, true);
});

test('a late catalogue refresh cannot overwrite newer organism data', async () => {
    const pending = [];
    let first = true;
    const base = {
        specimens: [], specimenTypes: [], organisms: [], antibiotics: [],
        workflow: { collectionBypassed: true, validationBypassed: true, manualSpecimenCaptureAllowed: true },
    };
    const app = setup(() => {
        if (first) { first = false; return { success: true, data: base }; }
        return new Promise(resolve => pending.push(resolve));
    });
    app.render(); await app.load();
    app.focus(); app.focus();
    pending[1]({ success: true, data: { ...base, organisms: [{ id: 2, name: 'New' }] } });
    await app.load();
    pending[0]({ success: true, data: { ...base, organisms: [{ id: 1, name: 'Stale' }] } });
    await app.load();
    let tree = app.render();
    button(tree, 'Add isolate').props.onClick();
    tree = app.render();
    const options = nodes(selectUnderLabel(tree, 'Organism'), node => node.type === 'option').map(node => node.props.children);
    assert.ok(options.includes('New'));
    assert.ok(!options.includes('Stale'));
});
