const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const root = path.join(__dirname, "..");
const nodes = (tree, predicate) => !tree || typeof tree !== "object" ? [] : Array.isArray(tree)
    ? tree.flatMap(item => nodes(item, predicate))
    : [...(predicate(tree) ? [tree] : []), ...nodes(tree.props?.children, predicate)];
const text = tree => tree == null || typeof tree === "boolean" ? "" : typeof tree !== "object" ? String(tree)
    : Array.isArray(tree) ? tree.map(text).join("") : text(tree.props?.children);
const tick = () => new Promise(resolve => setImmediate(resolve));

function harness({ pin = false, bulk = false, error = false, finalized = false, settingsUnavailable = false, drugDetails = {}, fetchReview } = {}) {
    let cursor = 0;
    const states = [], effects = [], deps = [], writes = [], closes = [];
    const react = {
        ...React,
        useState(initial) {
            const i = cursor++;
            if (!(i in states)) states[i] = typeof initial === "function" ? initial() : initial;
            return [states[i], value => { states[i] = typeof value === "function" ? value(states[i]) : value; }];
        },
        useRef(initial) { const i = cursor++; if (!(i in states)) states[i] = { current: initial }; return states[i]; },
        useEffect(callback, next) {
            const i = cursor++;
            if (!deps[i] || next.some((value, index) => value !== deps[i][index])) { deps[i] = next; effects.push(callback); }
        },
    };
    const bootstrap = { Modal: Object.assign("Modal", {}), Button: "button", Spinner: "Spinner", Form: { Check: "Check" } };
    bootstrap.Modal = Object.assign(function Modal() {}, { Header: "Header", Title: "Title", Body: "Body", Footer: "Footer" });
    const api = {
        ResultEntrydefaultData: { maximumResultValidation: 3, minimumResultValidation: 2 },
        getResultEntrySettings: async () => settingsUnavailable ? undefined : ({ maximumResultValidation: 3, minimumResultValidation: 2 }),
        customFetch: async url => {
            if (error) throw new Error("Current review unavailable");
            const id = Number(new URLSearchParams(url.split("?")[1]).get("ascensionid"));
            if (fetchReview) await fetchReview(id);
            return { staff: [{ employeeid: 2, username: "Recorded reviewer" }], approval_revision: 4, requires_revalidation: true, hasDrugs: false, drugResults: [], amrIsolates: [], ...drugDetails[id] };
        },
        validatePin: async () => ({ status: true }),
        customPost: async (url, method, body) => { writes.push({ url, method, body }); return { status: true, finalized }; },
    };
    const exports = {};
    const source = ts.transpileModule(fs.readFileSync(path.join(root, "components", "operations", "Laboratory", "ValidationModal.jsx"), "utf8"), {
        compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText;
    vm.runInNewContext(source, {
        exports, console, window: {}, URLSearchParams,
        require(name) {
            if (name === "react") return react;
            if (name === "react/jsx-runtime") return require(name);
            if (name === "react-bootstrap") return bootstrap;
            if (name === "react-toastify") return { toast: { error() {}, warn() {}, info() {}, success() {} } };
            if (name.includes("customFetch")) return api;
            if (name.includes("useApplicationContext")) return { useApplicationSettings: () => ({ applicationsettings: { user: { employeeid: 1 }, settings: { pinOnResultValidation: pin ? 1 : 0 } } }) };
            if (name.endsWith(".css")) return { __esModule: true, default: new Proxy({}, { get: (_, key) => key }) };
            return { __esModule: true, default: name.includes("PreviewPatient") ? "Patient" : name.includes("Comment") ? "Comments" : "Results" };
        },
    });
    const selected = { ascensionid: 7, id: 3, patientid: 9, billingid: 11, name: "Synthetic ESR", fullname: "Synthetic patient" };
    const props = { show: true, onClose: value => closes.push(value), selectedAscension: bulk ? [selected, { ...selected, ascensionid: 8 }] : selected, isBulk: bulk };
    return {
        writes, closes,
        render() { cursor = 0; return exports.default(props); },
        flush() { while (effects.length) effects.shift()(); },
        select(value) { props.selectedAscension = value; },
    };
}

test("review uses compact patient details, scoped comments, current revisions and real recorded approvals", async () => {
    const h = harness();
    h.render(); h.flush(); await tick(); const tree = h.render();
    assert.equal(nodes(tree, n => n.type === "Patient")[0].props.compact, true);
    assert.equal(nodes(tree, n => n.type === "Comments")[0].props.reviewMode, true);
    assert.match(text(tree), /Revision 4/);
    assert.match(text(tree), /Updated result - revalidation required/);
    assert.match(text(tree), /Recorded reviewer/);
    assert.match(text(tree), /1 recorded \/ 2 required/);
    assert.doesNotMatch(text(tree), /Approved without PIN|Remove Validation|Do you approve this result/);
});
test("checking the review confirmation stages approval without falsely marking it recorded", async () => {
    const h = harness();
    h.render(); h.flush(); await tick(); let tree = h.render();
    const save = () => nodes(tree, n => n.type === "button" && text(n) === "Record approval")[0];
    assert.equal(save().props.disabled, true);
    nodes(tree, n => n.type === "Check")[0].props.onChange({ target: { checked: true } });
    h.render(); h.flush(); tree = h.render();
    assert.match(text(tree), /not saved until/);
    assert.match(text(tree), /1 recorded \/ 2 required/);
    assert.equal(save().props.disabled, false);
    await save().props.onClick();
    assert.equal(h.writes.length, 1);
    assert.equal(h.writes[0].body.approval_revision, 4);
    assert.equal(h.writes[0].body.employeeid, 1);
});
test("PIN verification remains required and changing a verified PIN disables submission again", async () => {
    const h = harness({ pin: true });
    h.render(); h.flush(); await tick(); let tree = h.render();
    nodes(tree, n => n.type === "Check")[0].props.onChange({ target: { checked: true } });
    tree = h.render();
    nodes(tree, n => n.type === "input")[0].props.onChange({ target: { value: "1234" } });
    tree = h.render();
    await nodes(tree, n => n.type === "button" && text(n) === "Verify PIN")[0].props.onClick();
    tree = h.render();
    assert.equal(nodes(tree, n => n.type === "button" && text(n) === "Record approval")[0].props.disabled, false);
    nodes(tree, n => n.type === "input")[0].props.onChange({ target: { value: "5678" } });
    tree = h.render();
    assert.equal(nodes(tree, n => n.type === "button" && text(n) === "Record approval")[0].props.disabled, true);
});
test("bulk review keeps each test identity and submits the reviewed revision for every test", async () => {
    const h = harness({ bulk: true });
    h.render(); h.flush(); await tick(); let tree = h.render();
    assert.equal(nodes(tree, n => n.type === "Patient").length, 2);
    nodes(tree, n => n.type === "Check")[0].props.onChange({ target: { checked: true } });
    tree = h.render();
    await nodes(tree, n => n.type === "button" && text(n) === "Record all approvals")[0].props.onClick();
    assert.deepEqual(h.writes.map(write => write.body.ascensionid), [7, 8]);
    assert.ok(h.writes.every(write => write.body.approval_revision === 4));
});
test("changing a bulk selection immediately hides stale reviews and blocks approval until new snapshots load", async () => {
    const h = harness({ bulk: true });
    h.render(); h.flush(); await tick(); let tree = h.render();
    nodes(tree, n => n.type === "Check")[0].props.onChange({ target: { checked: true } });
    tree = h.render();
    assert.equal(nodes(tree, n => n.type === "button" && text(n) === "Record all approvals")[0].props.disabled, false);
    h.select([
        { ascensionid: 8, id: 3, patientid: 9, billingid: 11, name: "Synthetic ESR" },
        { ascensionid: 9, id: 4, patientid: 9, billingid: 11, name: "Synthetic culture" },
    ]);
    tree = h.render();
    assert.match(text(tree), /Loading current result revisions/);
    assert.equal(nodes(tree, n => n.type === "Patient").length, 0);
    const save = nodes(tree, n => n.type === "button" && text(n) === "Record all approvals")[0];
    assert.equal(save.props.disabled, true);
    await save.props.onClick();
    assert.equal(h.writes.length, 0);
    h.flush(); await tick(); tree = h.render();
    assert.equal(nodes(tree, n => n.type === "Patient").length, 2);
    assert.match(text(tree), /Ordered test #9/);
    assert.equal(nodes(tree, n => n.type === "button" && text(n) === "Record all approvals")[0].props.disabled, true);
});
test("a failed new selection never reuses a previous review for approval", async () => {
    const h = harness({ bulk: true, fetchReview: async id => { if (id === 9) throw new Error("New review unavailable"); } });
    h.render(); h.flush(); await tick(); h.render();
    h.select([{ ascensionid: 9, id: 4, patientid: 9, billingid: 11, name: "Synthetic culture" }]);
    h.render(); h.flush(); await tick(); const tree = h.render();
    assert.match(text(tree), /New review unavailable/);
    assert.equal(nodes(tree, n => n.type === "Patient").length, 0);
    assert.equal(nodes(tree, n => n.type === "button" && text(n) === "Record all approvals")[0].props.disabled, true);
    assert.equal(h.writes.length, 0);
});
test("drug sensitivities are read-only and scoped to each ordered test in bulk review", async () => {
    const h = harness({ bulk: true, drugDetails: {
        7: { hasDrugs: true, drugResults: [{ id: 1, drug: "Antibiotic A", sensitivity: "Sensitive" }, { id: 2, drug: "Antibiotic B", sensitivity: "Resistant" }], amrIsolates: [{
            organismName: "Organism A", specimenMode: "tracked_bypassed", sampleLabel: "Specimen A", specimenTypeName: "Type A", specimenCollectedOn: "2026-01-01", specimenAttested: true,
            identificationMethod: "Method A", astMethod: "Method B", interpretiveStandard: "Standard A", standardVersion: "2026",
            results: [{ antibioticId: 3, antibioticName: "Antibiotic C", classification: "I", micOperator: "<=", micValue: "0.5", micUnit: "mg/L", zoneDiameterMm: "0" }],
        }] },
        8: { hasDrugs: true, drugResults: [], amrIsolates: [{
            organismName: "Organism B", specimenMode: "manual_bypassed", sampleId: "", specimenTypeName: "Type B", specimenCollectedOn: "2026-02-01", specimenAttested: true,
            identificationMethod: "Method C", astMethod: "Method D", interpretiveStandard: "Standard B", standardVersion: "2025",
            results: [{ antibioticId: 4, antibioticName: "Antibiotic D", classification: "R", micValue: "", zoneDiameterMm: "20" },
                { antibioticId: 5, antibioticName: "Antibiotic E", classification: "S", micValue: "1", micUnit: "mg/L", zoneDiameterMm: "" }],
        }] },
    } });
    h.render(); h.flush(); await tick(); const tree = h.render();
    const sections = nodes(tree, n => n.props?.["aria-label"] === "Legacy antibiotic sensitivity results");
    assert.equal(sections.length, 2);
    assert.match(text(sections[0]), /Antibiotic A.*Sensitive.*Antibiotic B.*Resistant/);
    assert.doesNotMatch(text(sections[0]), /Antibiotic C/);
    assert.match(text(sections[1]), /No legacy sensitivity results recorded/);
    assert.equal(nodes(sections, n => ["input", "select", "button"].includes(n.type)).length, 0);
    const ast = nodes(tree, n => n.props?.["aria-label"] === "Structured isolate and AST results");
    assert.equal(ast.length, 2);
    assert.match(text(ast[0]), /Organism A.*tracked_bypassed.*Specimen A.*Type A.*2026-01-01.*attestation: Recorded.*Method A.*Method B.*Standard A.*2026/);
    assert.match(text(ast[0]), /Antibiotic C.*I.*<=0.5 mg\/L.*0/);
    assert.doesNotMatch(text(ast[0]), /Organism B|Antibiotic D/);
    assert.match(text(ast[1]), /Organism B.*manual_bypassed.*Specimen record: Not recorded.*Type B.*attestation: Recorded/);
    assert.match(text(ast[1]), /Antibiotic D.*R.*Not recorded.*20.*Antibiotic E.*S.*1 mg\/L.*Not recorded/);
    assert.equal(nodes(ast, n => ["input", "select", "button"].includes(n.type)).length, 0);
});
test("drug-enabled tests with no results show an explicit empty state", async () => {
    const h = harness({ drugDetails: { 7: { hasDrugs: true, drugResults: [] } } });
    h.render(); h.flush(); await tick(); const tree = h.render();
    assert.match(text(tree), /No legacy sensitivity results recorded/);
});
test("single review shows structured AST even without legacy sensitivities or the current drug flag", async () => {
    const h = harness({ drugDetails: { 7: { hasDrugs: false, drugResults: [], amrIsolates: [{
        organismName: "Organism A", specimenMode: "tracked", sampleId: 7, specimenTypeName: "Type A", specimenCollectedOn: "", specimenAttested: false,
        identificationMethod: "Method A", astMethod: "Method B", interpretiveStandard: "Standard A", standardVersion: "2026",
        results: [{ antibioticId: 1, antibioticName: "Antibiotic A", classification: "S", micValue: "", zoneDiameterMm: "22" }],
    }] } } });
    h.render(); h.flush(); await tick(); const tree = h.render();
    const ast = nodes(tree, n => n.props?.["aria-label"] === "Structured isolate and AST results")[0];
    assert.match(text(ast), /Organism A.*tracked.*Specimen record: #7.*Recorded collection date: Not recorded.*Specimen attestation: Not recorded/);
    assert.match(text(ast), /Antibiotic A.*S.*Not recorded.*22/);
    assert.equal(nodes(tree, n => n.props?.["aria-label"] === "Legacy antibiotic sensitivity results").length, 0);
});
test("previously saved legacy results remain visible if the test drug flag was changed", async () => {
    const h = harness({ drugDetails: { 7: { hasDrugs: false, drugResults: [{ id: 1, drug: "Antibiotic A", sensitivity: "Resistant" }] } } });
    h.render(); h.flush(); await tick(); const tree = h.render();
    const legacy = nodes(tree, n => n.props?.["aria-label"] === "Legacy antibiotic sensitivity results")[0];
    assert.match(text(legacy), /Antibiotic A.*Resistant/);
});
test("reloading a review replaces the displayed sensitivities", async () => {
    const drugDetails = { 7: { hasDrugs: true, drugResults: [{ id: 1, drug: "Antibiotic A", sensitivity: "Sensitive" }],
        amrIsolates: [{ organismName: "Organism A", results: [{ antibioticName: "Antibiotic B", classification: "S", micValue: "1" }] }] } };
    const h = harness({ drugDetails });
    h.render(); h.flush(); await tick(); let tree = h.render();
    assert.match(text(tree), /Antibiotic A.*Sensitive/);
    drugDetails[7] = { hasDrugs: true, drugResults: [{ id: 1, drug: "Antibiotic A", sensitivity: "Resistant" }],
        amrIsolates: [{ organismName: "Organism B", results: [{ antibioticName: "Antibiotic B", classification: "R", micValue: "2" }] }] };
    await nodes(tree, n => n.type === "button" && text(n) === "Reload latest results")[0].props.onClick();
    tree = h.render();
    assert.match(text(tree), /Antibiotic A.*Resistant/);
    assert.doesNotMatch(text(tree), /Antibiotic A.*Sensitive/);
    assert.match(text(tree), /Organism B.*Antibiotic B.*R.*2/);
    assert.doesNotMatch(text(tree), /Organism A/);
});
test("missing drug review data blocks approval", async () => {
    const h = harness({ drugDetails: { 7: { hasDrugs: true, drugResults: undefined } } });
    h.render(); h.flush(); await tick(); const tree = h.render();
    assert.match(text(tree), /Unable to load the current result revision/);
    assert.equal(nodes(tree, n => n.type === "button" && text(n) === "Record approval")[0].props.disabled, true);
});
test("missing or malformed structured AST data blocks review and approval", async () => {
    for (const amrIsolates of [undefined, [{ organismName: "Organism A" }]]) {
        const h = harness({ drugDetails: { 7: { hasDrugs: true, amrIsolates } } });
        h.render(); h.flush(); await tick(); const tree = h.render();
        assert.match(text(tree), /Unable to load the current result revision/);
        assert.equal(nodes(tree, n => n.type === "button" && text(n) === "Record approval")[0].props.disabled, true);
    }
});
test("a failed revision load leaves approval unavailable and presents retry guidance", async () => {
    const h = harness({ error: true });
    h.render(); h.flush(); await tick(); const tree = h.render();
    assert.match(text(tree), /Current review unavailable/);
    assert.equal(nodes(tree, n => n.type === "button" && text(n) === "Record approval")[0].props.disabled, true);
    assert.equal(nodes(tree, n => n.type === "Patient").length, 0);
});
test("missing validation settings show an actionable error instead of crashing the review", async () => {
    const h = harness({ settingsUnavailable: true });
    h.render(); h.flush(); await tick(); const tree = h.render();
    assert.match(text(tree), /Unable to load result validation settings/);
    assert.match(text(tree), /Approval is unavailable until the review loads/);
    assert.equal(nodes(tree, n => n.type === "Patient").length, 0);
});
for (const bulk of [false, true]) {
    test(`finalized ${bulk ? 'bulk' : 'single'} approvals close directly without a success modal`, async () => {
        const h = harness({ bulk, finalized: true });
        h.render(); h.flush(); await tick(); let tree = h.render();
        nodes(tree, n => n.type === "Check")[0].props.onChange({ target: { checked: true } });
        h.render(); h.flush(); tree = h.render();
        await nodes(tree, n => n.type === 'button' && text(n) === (bulk ? 'Record all approvals' : 'Record approval'))[0].props.onClick();
        assert.equal(h.closes.length, 1);
        assert.deepEqual(JSON.parse(JSON.stringify(h.closes[0])), bulk ? [7, 8] : 7);
        assert.doesNotMatch(text(h.render()), /Validation Successful|Would you like to proceed/);
    });
}
