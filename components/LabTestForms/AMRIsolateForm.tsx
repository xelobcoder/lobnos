"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { customFetch } from "../Auth/customFetch";

type CatalogueItem = { id: number; name: string };
type Specimen = { id: number; label: string; status: "accepted" | "collected" | "received"; sampleTypeId: number | "" };
type SpecimenType = { id: number; name: string };
type AstResult = {
    antibioticId: number | "";
    micValue: string;
    micOperator: string;
    micUnit: string;
    zoneDiameterMm: string;
    classification: string;
    antibioticName?: string;
};
type Isolate = {
    sampleId: number | "";
    specimenMode?: "tracked" | "tracked_bypassed" | "manual_bypassed";
    specimenTypeId: number | "";
    specimenTypeName?: string;
    specimenCollectedOn: string;
    specimenAttested: boolean;
    organismId: number | "";
    organismName?: string;
    sampleLabel?: string;
    identificationMethod: string;
    astMethod: string;
    interpretiveStandard: string;
    standardVersion: string;
    results: AstResult[];
};

const blankResult = (): AstResult => ({
    antibioticId: "",
    micValue: "",
    micOperator: "",
    micUnit: "",
    zoneDiameterMm: "",
    classification: "not_tested",
});

const inputStyle = {
    backgroundColor: "var(--bs-body-bg)",
    borderColor: "var(--bs-border-color)",
    color: "var(--bs-body-color)",
};

export default function AMRIsolateForm({
    ascensionid,
    onChange,
    onLoaded,
}: {
    ascensionid: number | string;
    onChange: (isolates: Isolate[], loaded?: boolean) => void;
    onLoaded: (loaded: boolean) => void;
}) {
    const [specimens, setSpecimens] = useState<Specimen[]>([]);
    const [specimenTypes, setSpecimenTypes] = useState<SpecimenType[]>([]);
    const [workflow, setWorkflow] = useState({ collectionBypassed: false, validationBypassed: false, manualSpecimenCaptureAllowed: false });
    const [organisms, setOrganisms] = useState<CatalogueItem[]>([]);
    const [antibiotics, setAntibiotics] = useState<CatalogueItem[]>([]);
    const [isolates, setIsolates] = useState<Isolate[]>([]);
    const [auditHistory, setAuditHistory] = useState<Array<{ revision: number; actor_employeeid: number; action: string; created_at: string; snapshot: Isolate[] }>>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [refreshingOrganisms, setRefreshingOrganisms] = useState(false);
    const [organismRefreshError, setOrganismRefreshError] = useState("");
    const refreshSequence = useRef(0);

    const refreshOrganisms = useCallback(async () => {
        const sequence = ++refreshSequence.current;
        setRefreshingOrganisms(true);
        setOrganismRefreshError("");
        try {
            const response = await customFetch(`operations/amr/entry/${ascensionid}`);
            if (!response?.success || !Array.isArray(response.data?.organisms)) {
                throw new Error(response?.message || "Unable to refresh the organism catalogue.");
            }
            if (sequence === refreshSequence.current) setOrganisms(response.data.organisms);
        } catch (refreshError) {
            if (sequence === refreshSequence.current)
                setOrganismRefreshError(refreshError instanceof Error ? refreshError.message : "Unable to refresh the organism catalogue.");
        } finally {
            if (sequence === refreshSequence.current) setRefreshingOrganisms(false);
        }
    }, [ascensionid]);

    useEffect(() => {
        const onFocus = () => { void refreshOrganisms(); };
        window.addEventListener("focus", onFocus);
        return () => {
            window.removeEventListener("focus", onFocus);
            refreshSequence.current++;
        };
    }, [refreshOrganisms]);

    useEffect(() => {
        let cancelled = false;
        const load = async () => {
            const organismSequence = ++refreshSequence.current;
            setLoading(true);
            setError("");
            onLoaded(false);
            try {
                const response = await customFetch(`operations/amr/entry/${ascensionid}`);
                if (response?.code === "UPSTREAM_UNAVAILABLE")
                    throw new Error("The PLS backend could not confirm the response. Check that the backend service is running, then retry.");
                if (!response?.success || !response?.data) throw new Error(response?.message || "Unable to load AST data");
                if (cancelled) return;
                const data = response.data;
                const loadedIsolates = Array.isArray(data.isolates) ? data.isolates : [];
                setSpecimens(Array.isArray(data.specimens) ? data.specimens : []);
                setSpecimenTypes(Array.isArray(data.specimenTypes) ? data.specimenTypes : []);
                setWorkflow(data.workflow || { collectionBypassed: false, validationBypassed: false, manualSpecimenCaptureAllowed: false });
                if (organismSequence === refreshSequence.current)
                    setOrganisms(Array.isArray(data.organisms) ? data.organisms : []);
                setAntibiotics(Array.isArray(data.antibiotics) ? data.antibiotics : []);
                setIsolates(loadedIsolates);
                setAuditHistory(Array.isArray(data.auditHistory) ? data.auditHistory : []);
                onChange(loadedIsolates, true);
                onLoaded(true);
            } catch (loadError) {
                if (cancelled) return;
                setError(loadError instanceof Error ? loadError.message : "Unable to load AST data");
                onLoaded(false);
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        void load();
        return () => { cancelled = true; };
    }, [ascensionid, onChange, onLoaded, loadAttempt]);

    const updateIsolate = (index: number, patch: Partial<Isolate>) => {
        const next = isolates.map((isolate, itemIndex) => itemIndex === index ? { ...isolate, ...patch } : isolate);
        setIsolates(next);
        onChange(next);
    };

    const updateResult = (isolateIndex: number, resultIndex: number, patch: Partial<AstResult>) => {
        const next = isolates.map((isolate, itemIndex) => itemIndex === isolateIndex
            ? { ...isolate, results: isolate.results.map((result, index) => index === resultIndex ? { ...result, ...patch } : result) }
            : isolate);
        setIsolates(next);
        onChange(next);
    };

    const addIsolate = () => {
        const next: Isolate[] = [...isolates, {
            sampleId: "",
            specimenTypeId: "",
            specimenCollectedOn: "",
            specimenAttested: false,
            organismId: "",
            identificationMethod: "",
            astMethod: "",
            interpretiveStandard: "",
            standardVersion: "",
            results: [blankResult()],
        }];
        setIsolates(next);
        onChange(next);
    };

    const removeIsolate = (index: number) => {
        const next = isolates.filter((_, itemIndex) => itemIndex !== index);
        setIsolates(next);
        onChange(next);
    };

    const addResult = (index: number) => updateIsolate(index, {
        results: [...isolates[index].results, blankResult()],
    });

    const removeResult = (isolateIndex: number, resultIndex: number) => updateIsolate(isolateIndex, {
        results: isolates[isolateIndex].results.filter((_, index) => index !== resultIndex),
    });

    if (loading) return <div className="alert alert-info py-2 mt-3">Loading isolate and antimicrobial data…</div>;

    return (
        <section className="mt-4 border rounded-4 p-3" aria-labelledby="amr-entry-heading" style={{ borderColor: "var(--bs-border-color)", background: "var(--bs-tertiary-bg)" }}>
            <div className="d-flex flex-column flex-md-row justify-content-between gap-2 align-items-md-center">
                <div>
                    <h5 id="amr-entry-heading" className="mb-1">AMR isolate &amp; susceptibility data</h5>
                    <p className="small text-body-secondary mb-0">Optional surveillance entry: record the organism, measured AST results and the laboratory’s interpretive standard. Existing sensitivity results above are not automatically copied or interpreted.</p>
                </div>
                <button type="button" className="btn btn-outline-primary btn-sm" onClick={addIsolate} disabled={Boolean(error) || (!specimens.length && !workflow.manualSpecimenCaptureAllowed)}>
                    Add isolate
                </button>
            </div>
            {error && <div className="alert alert-danger mt-3 mb-0 d-flex justify-content-between align-items-center gap-2" role="alert">
                <span>{error}</span>
                <button type="button" className="btn btn-sm btn-outline-danger text-nowrap" disabled={loading} onClick={() => setLoadAttempt(value => value + 1)}>Retry</button>
            </div>}
            {!error && !specimens.length && !workflow.manualSpecimenCaptureAllowed && (
                <div className="alert alert-warning mt-3 mb-0">
                    <strong>No specimen record is available for this test.</strong>
                    <p className="mb-2">{workflow.validationBypassed
                        ? "Record the physical specimen in Sample Collection first. Because sample validation is bypassed, a linked specimen can then be used with an explicit attestation."
                        : "Receive an externally collected specimen or record its collection, then have it accepted before entering susceptibility results."}</p>
                    <div className="d-flex flex-wrap gap-2 mb-2">
                        <a className="btn btn-sm btn-outline-primary" href="/operations/laboratory/sample/collection">Open Sample Collection / Reception</a>
                        {!workflow.validationBypassed && <a className="btn btn-sm btn-outline-primary" href="/operations/laboratory/sample/validation">Open Sample Validation</a>}
                    </div>
                    <p className="small mb-0">Bypassing collection does not create a specimen record. If both collection and validation are bypassed, the form will allow a manual specimen attestation instead.</p>
                </div>
            )}
            {!error && !organisms.length && <div className="alert alert-warning mt-3 mb-0">
                <strong>The organism catalogue is empty.</strong> A manager or administrator must add the identified organism before the AST entry can be saved.
                <div className="d-flex flex-wrap gap-2 mt-2">
                    <a className="btn btn-sm btn-outline-primary" href="/operations/laboratory/amr#organism-catalogue" target="_blank" rel="noopener noreferrer">Open organism catalogue</a>
                    <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => void refreshOrganisms()} disabled={refreshingOrganisms}>
                        {refreshingOrganisms ? "Refreshing…" : "Refresh organisms"}
                    </button>
                </div>
            </div>}
            {!error && !!organisms.length && <details className="small mt-3">
                <summary>Organism catalogue ({organisms.length} available)</summary>
                <p className="text-body-secondary mt-2 mb-0">If the identified organism is missing, ask a manager or administrator to add it.</p>
                <div className="d-flex flex-wrap gap-2 mt-2">
                    <a className="btn btn-sm btn-outline-primary" href="/operations/laboratory/amr#organism-catalogue" target="_blank" rel="noopener noreferrer">Open organism catalogue</a>
                    <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => void refreshOrganisms()} disabled={refreshingOrganisms}>
                        {refreshingOrganisms ? "Refreshing…" : "Refresh organisms"}
                    </button>
                </div>
            </details>}
            {organismRefreshError && <p className="text-danger small mt-2 mb-0" role="alert">{organismRefreshError}</p>}
            {!error && !antibiotics.length && <div className="alert alert-warning mt-3 mb-0">No drugs are currently in the Antibiotics category. Configure them in the existing drug catalogue.</div>}
            {!error && !specimens.length && workflow.manualSpecimenCaptureAllowed && (
                <div className="alert alert-info mt-3 mb-0">
                    <strong>Collection and validation are bypassed.</strong> You can still enter AST data for a specimen that was physically collected. Record its type and collection date and confirm the attestation; this will not create or imply an accepted specimen record.
                </div>
            )}
            {isolates.map((isolate, isolateIndex) => {
                const linkedSpecimen = specimens.find(specimen => specimen.id === Number(isolate.sampleId));
                const needsAttestation = !isolate.sampleId
                    ? workflow.manualSpecimenCaptureAllowed
                    : workflow.validationBypassed && linkedSpecimen?.status !== "accepted";
                return (
                <div key={isolateIndex} className="card mt-3 border-0 shadow-sm">
                    <div className="card-header d-flex justify-content-between align-items-center gap-2">
                        <strong>Isolate {isolateIndex + 1}{isolate.organismName ? ` · ${isolate.organismName}` : ""}</strong>
                        <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => removeIsolate(isolateIndex)} aria-label={`Remove isolate ${isolateIndex + 1}`}>Remove</button>
                    </div>
                    <div className="card-body">
                        <div className="row g-2">
                            <label className="col-md-6">
                                <span className="form-label">Specimen record</span>
                                <select className="form-select" style={inputStyle} value={isolate.sampleId} onChange={event => {
                                    const sampleId = Number(event.target.value) || "";
                                    const selectedSpecimen = specimens.find(specimen => specimen.id === Number(sampleId));
                                    updateIsolate(isolateIndex, {
                                        sampleId,
                                        specimenTypeId: selectedSpecimen?.sampleTypeId || "",
                                        specimenTypeName: "",
                                        specimenCollectedOn: "",
                                        specimenAttested: false,
                                    });
                                }}>
                                    <option value="">{workflow.manualSpecimenCaptureAllowed ? "Manual specimen attestation (no tracked record)" : "Select specimen record"}</option>
                                    {specimens.map(specimen => <option key={specimen.id} value={specimen.id}>{specimen.label} ({specimen.status})</option>)}
                                    {isolate.sampleLabel && !specimens.some(specimen => specimen.id === Number(isolate.sampleId)) &&
                                        <option value={isolate.sampleId}>{isolate.sampleLabel} (unavailable)</option>}
                                </select>
                            </label>
                            {needsAttestation && (
                                <div className="col-12">
                                    <div className="alert alert-info py-2 mb-0">
                                        <strong>{isolate.sampleId ? "Sample validation is bypassed." : "Manual specimen details"}</strong>
                                        <p className="small mb-2">{isolate.sampleId
                                            ? "Confirm that this linked specimen was physically collected and tested. This does not mark it as accepted."
                                            : "Record the real specimen details and confirm it was physically collected and tested. No accepted specimen record will be created."}</p>
                                        <div className="row g-2 align-items-end">
                                            {!isolate.sampleId && (
                                                <label className="col-md-6">
                                                    <span className="form-label small">Specimen type</span>
                                                    <select className="form-select" style={inputStyle} value={isolate.specimenTypeId} onChange={event => {
                                                        const specimenTypeId = Number(event.target.value) || "";
                                                        const specimenTypeName = specimenTypes.find(type => type.id === Number(specimenTypeId))?.name || "";
                                                        updateIsolate(isolateIndex, { specimenTypeId, specimenTypeName });
                                                    }}>
                                                        <option value="">Select specimen type</option>
                                                        {specimenTypes.map(type => <option key={type.id} value={type.id}>{type.name}</option>)}
                                                    </select>
                                                </label>
                                            )}
                                            <label className="col-md-6">
                                                <span className="form-label small">Actual collection date</span>
                                                <input type="date" className="form-control" style={inputStyle} value={isolate.specimenCollectedOn} onChange={event => updateIsolate(isolateIndex, { specimenCollectedOn: event.target.value })} />
                                            </label>
                                            <label className="col-12 form-check ms-2">
                                                <input className="form-check-input" type="checkbox" checked={isolate.specimenAttested} onChange={event => updateIsolate(isolateIndex, { specimenAttested: event.target.checked })} />
                                                <span className="form-check-label">I confirm this physical specimen was collected and used for the AST results.</span>
                                            </label>
                                        </div>
                                    </div>
                                </div>
                            )}
                            <label className="col-md-6">
                                <span className="form-label">Organism</span>
                                <select className="form-select" style={inputStyle} value={isolate.organismId} onChange={event => updateIsolate(isolateIndex, { organismId: Number(event.target.value) || "" })}>
                                    <option value="">Select organism</option>
                                    {organisms.map(organism => <option key={organism.id} value={organism.id}>{organism.name}</option>)}
                                    {isolate.organismName && !organisms.some(organism => organism.id === Number(isolate.organismId)) &&
                                        <option value={isolate.organismId}>{isolate.organismName} (inactive)</option>}
                                </select>
                            </label>
                            <label className="col-md-6">
                                <span className="form-label">Identification method</span>
                                <input className="form-control" style={inputStyle} maxLength={100} value={isolate.identificationMethod} onChange={event => updateIsolate(isolateIndex, { identificationMethod: event.target.value })} placeholder="e.g. biochemical, MALDI-TOF" />
                            </label>
                            <label className="col-md-6">
                                <span className="form-label">AST method</span>
                                <input className="form-control" style={inputStyle} maxLength={100} value={isolate.astMethod} onChange={event => updateIsolate(isolateIndex, { astMethod: event.target.value })} placeholder="e.g. disk diffusion, broth microdilution" />
                            </label>
                            <label className="col-md-6">
                                <span className="form-label">Interpretive standard</span>
                                <select className="form-select" style={inputStyle} value={!isolate.interpretiveStandard ? "" : ["CLSI", "EUCAST"].includes(isolate.interpretiveStandard) ? isolate.interpretiveStandard : "Other"} onChange={event => updateIsolate(isolateIndex, { interpretiveStandard: event.target.value })}>
                                    <option value="">Select standard</option>
                                    <option value="CLSI">CLSI</option>
                                    <option value="EUCAST">EUCAST</option>
                                    <option value="Other">Other</option>
                                </select>
                            </label>
                            {!!isolate.interpretiveStandard && !["CLSI", "EUCAST"].includes(isolate.interpretiveStandard) && (
                                <label className="col-md-6">
                                    <span className="form-label">Other interpretive standard</span>
                                    <input className="form-control" style={inputStyle} maxLength={60} value={isolate.interpretiveStandard === "Other" ? "" : isolate.interpretiveStandard} onChange={event => updateIsolate(isolateIndex, { interpretiveStandard: event.target.value || "Other" })} placeholder="Enter the exact standard name" />
                                </label>
                            )}
                            <label className="col-md-6">
                                <span className="form-label">Standard version / year</span>
                                <input className="form-control" style={inputStyle} maxLength={60} value={isolate.standardVersion} onChange={event => updateIsolate(isolateIndex, { standardVersion: event.target.value })} placeholder="Enter the exact version used" />
                            </label>
                        </div>
                        <div className="table-responsive mt-3">
                            <p className="small text-body-secondary mb-2">For a susceptible, intermediate or resistant result, enter the measured MIC or zone diameter. Use the actual standard and version followed by your laboratory.</p>
                            <table className="table table-sm align-middle">
                                <thead>
                                    <tr>
                                        <th>Antimicrobial</th><th>MIC</th><th>MIC unit</th><th>Zone (mm)</th><th>Result</th><th aria-label="Actions" />
                                    </tr>
                                </thead>
                                <tbody>
                                    {isolate.results.map((result, resultIndex) => (
                                        <tr key={resultIndex}>
                                            <td style={{ minWidth: 190 }}>
                                                <select className="form-select form-select-sm" style={inputStyle} value={result.antibioticId} onChange={event => updateResult(isolateIndex, resultIndex, { antibioticId: Number(event.target.value) || "" })}>
                                                    <option value="">Select antimicrobial</option>
                                                    {antibiotics.map(antibiotic => <option key={antibiotic.id} value={antibiotic.id}>{antibiotic.name}</option>)}
                                                    {result.antibioticName && !antibiotics.some(antibiotic => antibiotic.id === Number(result.antibioticId)) &&
                                                        <option value={result.antibioticId}>{result.antibioticName} (inactive)</option>}
                                                </select>
                                            </td>
                                            <td style={{ minWidth: 130 }}>
                                                <div className="input-group input-group-sm">
                                                    <select className="form-select" style={{ ...inputStyle, maxWidth: 62 }} value={result.micOperator} onChange={event => updateResult(isolateIndex, resultIndex, { micOperator: event.target.value })} aria-label="MIC operator">
                                                        <option value="">=</option><option value="&lt;">&lt;</option><option value="&lt;=">&le;</option><option value="&gt;">&gt;</option><option value="&gt;=">&ge;</option>
                                                    </select>
                                                    <input className="form-control" style={inputStyle} inputMode="decimal" value={result.micValue} onChange={event => updateResult(isolateIndex, resultIndex, { micValue: event.target.value })} aria-label="MIC value" />
                                                </div>
                                            </td>
                                            <td style={{ minWidth: 90 }}><input className="form-control form-control-sm" style={inputStyle} maxLength={20} value={result.micUnit} onChange={event => updateResult(isolateIndex, resultIndex, { micUnit: event.target.value })} placeholder="e.g. mg/L" /></td>
                                            <td style={{ minWidth: 95 }}><input className="form-control form-control-sm" style={inputStyle} inputMode="decimal" value={result.zoneDiameterMm} onChange={event => updateResult(isolateIndex, resultIndex, { zoneDiameterMm: event.target.value })} aria-label="Zone diameter in millimeters" /></td>
                                            <td style={{ minWidth: 150 }}>
                                                <select className="form-select form-select-sm" style={inputStyle} value={result.classification} onChange={event => updateResult(isolateIndex, resultIndex, { classification: event.target.value })}>
                                                    <option value="not_tested">Not tested</option><option value="pending">Pending</option><option value="not_applicable">Not applicable</option>
                                                    <option value="S">Susceptible (S)</option><option value="I">Intermediate (I)</option><option value="R">Resistant (R)</option>
                                                </select>
                                            </td>
                                            <td><button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => removeResult(isolateIndex, resultIndex)} aria-label={`Remove antimicrobial ${resultIndex + 1}`}>×</button></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => addResult(isolateIndex)}>Add antimicrobial result</button>
                    </div>
                </div>
            );})}
            {!isolates.length && !error && <div className="text-body-secondary small mt-3">No isolates recorded for this result revision.</div>}
            {!!auditHistory.length && (
                <details className="mt-3">
                    <summary className="small fw-semibold">AST revision audit history ({auditHistory.length})</summary>
                    <ul className="list-group list-group-flush mt-2">
                        {auditHistory.map(entry => (
                            <li key={entry.revision} className="list-group-item d-flex justify-content-between flex-wrap gap-2">
                                <span>Revision {entry.revision} · {entry.action.replace("_", " ")} · {entry.snapshot.length} isolate(s)</span>
                                <span className="small text-body-secondary">Employee {entry.actor_employeeid} · {new Date(entry.created_at).toLocaleString()}</span>
                            </li>
                        ))}
                    </ul>
                </details>
            )}
        </section>
    );
}
