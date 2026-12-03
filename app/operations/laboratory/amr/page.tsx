"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { customFetch, customPost } from "../../../../components/Auth/customFetch";

type CatalogueItem = { id: number; name: string };
type Organism = CatalogueItem & { code: string; gram_class: string; organism_group: string; active?: number | boolean };
type AntibiogramCell = {
    organism: string;
    gramClass: string;
    organismGroup: string;
    antibiotic: string;
    susceptible: number | null;
    intermediate: number | null;
    resistant: number | null;
    tested: number | null;
    denominator: number | null;
    susceptiblePercent: number | null;
    belowThreshold: boolean;
};
type Cohort = {
    standard: string;
    standardVersion: string;
    eligibleIsolates: number;
    excludedDuplicates: number;
    cells: AntibiogramCell[];
};
type Catalogue = { organisms: Organism[]; antibiotics: CatalogueItem[]; sampleTypes: string[] };

function localDate(date: Date) {
    const offset = date.getTimezoneOffset() * 60000;
    return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

function initialFilters() {
    const end = new Date();
    const start = new Date(end);
    start.setMonth(start.getMonth() - 3);
    return {
        startDate: localDate(start),
        endDate: localDate(end),
        minimumTested: "30",
        deduplication: "first_patient_organism",
        intermediate: "include_in_denominator",
        organismId: "",
        antibioticId: "",
        gramClass: "",
        sampleType: "",
        standard: "",
        standardVersion: "",
    };
}

export default function AmrSurveillancePage() {
    const catalogueRef = useRef<HTMLDetailsElement>(null);
    const reportSequence = useRef(0);
    const [filters, setFilters] = useState(initialFilters);
    const [appliedQuery, setAppliedQuery] = useState(() => new URLSearchParams(initialFilters()).toString());
    const [catalogue, setCatalogue] = useState<Catalogue>({ organisms: [], antibiotics: [], sampleTypes: [] });
    const [cohorts, setCohorts] = useState<Cohort[]>([]);
    const [eligibleIsolates, setEligibleIsolates] = useState(0);
    const [awaitingValidation, setAwaitingValidation] = useState(0);
    const [awaitingManagerApproval, setAwaitingManagerApproval] = useState(0);
    const [reportPolicy, setReportPolicy] = useState<any>(null);
    const [loading, setLoading] = useState(false);
    const [catalogueLoading, setCatalogueLoading] = useState(true);
    const [error, setError] = useState("");
    const [catalogueError, setCatalogueError] = useState("");
    const [savingOrganism, setSavingOrganism] = useState(false);
    const [organismForm, setOrganismForm] = useState({ code: "", name: "", gramClass: "unknown", organismGroup: "bacteria" });

    const loadCatalogue = useCallback(async () => {
        setCatalogueLoading(true);
        setCatalogueError("");
        try {
            const response = await customFetch("operations/amr/catalogue");
            if (!response?.success || !response?.data) throw new Error(response?.message || "Unable to load AMR catalogues");
            setCatalogue(response.data);
        } catch (loadError) {
            setCatalogueError(loadError instanceof Error ? loadError.message : "Unable to load AMR catalogues");
        } finally {
            setCatalogueLoading(false);
        }
    }, []);

    const reportQuery = useMemo(() => {
        const query = new URLSearchParams();
        Object.entries(filters).forEach(([key, value]) => {
            if (value) query.set(key, value);
        });
        return query.toString();
    }, [filters]);

    const loadReport = useCallback(async () => {
        const sequence = ++reportSequence.current;
        setLoading(true);
        setError("");
        try {
            const response = await customFetch(`operations/amr/antibiogram?${appliedQuery}`);
            if (!response?.success || !response?.data) throw new Error(response?.message || "Unable to generate antibiogram");
            if (!Number.isSafeInteger(response.data.awaitingValidation) || response.data.awaitingValidation < 0 ||
                !Number.isSafeInteger(response.data.awaitingManagerApproval) || response.data.awaitingManagerApproval < 0)
                throw new Error("The AMR report did not include validation status. Update the backend and retry.");
            if (sequence !== reportSequence.current) return;
            setCohorts(Array.isArray(response.data.cohorts) ? response.data.cohorts : []);
            setEligibleIsolates(Number(response.data.count) || 0);
            setAwaitingValidation(response.data.awaitingValidation);
            setAwaitingManagerApproval(response.data.awaitingManagerApproval);
            setReportPolicy(response.data.policy);
        } catch (loadError) {
            if (sequence !== reportSequence.current) return;
            setError(loadError instanceof Error ? loadError.message : "Unable to generate antibiogram");
            setCohorts([]);
            setEligibleIsolates(0);
            setReportPolicy(null);
        } finally {
            if (sequence === reportSequence.current) setLoading(false);
        }
    }, [appliedQuery]);

    useEffect(() => { void loadCatalogue(); }, [loadCatalogue]);
    useEffect(() => {
        void loadReport();
        return () => { reportSequence.current++; };
    }, [loadReport]);
    useEffect(() => {
        if (window.location.hash === "#organism-catalogue" && catalogueRef.current) {
            catalogueRef.current.open = true;
            catalogueRef.current.scrollIntoView();
        }
    }, []);

    const updateFilter = (key: keyof typeof filters, value: string) => {
        setFilters(previous => ({ ...previous, [key]: value }));
    };

    const applyFilters = () => {
        if (reportQuery === appliedQuery) void loadReport();
        else setAppliedQuery(reportQuery);
    };

    const saveOrganism = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setSavingOrganism(true);
        setCatalogueError("");
        try {
            const response = await customPost("operations/amr/organisms", "POST", organismForm);
            if (!response?.success) throw new Error(response?.message || "Unable to add organism");
            setOrganismForm({ code: "", name: "", gramClass: "unknown", organismGroup: "bacteria" });
            await loadCatalogue();
        } catch (saveError) {
            setCatalogueError(saveError instanceof Error ? saveError.message : "Unable to add organism");
        } finally {
            setSavingOrganism(false);
        }
    };

    const setOrganismActive = async (organism: Organism, active: boolean) => {
        setCatalogueError("");
        try {
            const response = await customPost(`operations/amr/organisms/${organism.id}`, "PATCH", { active });
            if (!response?.success) throw new Error(response?.message || "Unable to update organism");
            await loadCatalogue();
        } catch (updateError) {
            setCatalogueError(updateError instanceof Error ? updateError.message : "Unable to update organism");
        }
    };

    const exportHref = `/api/operations/amr/antibiogram/export?${appliedQuery}`;

    return (
        <main className="container-fluid py-4 px-3 px-lg-4">
            <section className="rounded-4 p-4 mb-4 text-white" style={{ background: "linear-gradient(120deg, #123f53, #087e83)" }}>
                <div className="d-flex flex-column flex-lg-row justify-content-between gap-3 align-items-lg-center">
                    <div>
                        <div className="small text-uppercase fw-semibold opacity-75">Laboratory surveillance</div>
                        <h1 className="h3 mt-1 mb-2">AMR Surveillance &amp; Antibiogram</h1>
                        <p className="mb-0 opacity-75">Branch-scoped, validated susceptibility data with visible denominator and reporting policy.</p>
                    </div>
                    <a className="btn btn-light" href={exportHref} aria-disabled={loading || eligibleIsolates === 0} onClick={event => {
                        if (loading || eligibleIsolates === 0) event.preventDefault();
                    }}>Download Excel</a>
                </div>
            </section>
            <div className="alert alert-info" role="note">
                Manual AST capture and aggregate antibiograms are enabled. Analyzer ingestion, automatic breakpoint interpretation, resistance-phenotype rules and WHO GLASS-formatted export remain disabled until device mappings and laboratory policies are approved.
            </div>

            <section className="card border-0 shadow-sm rounded-4 mb-4">
                <div className="card-body p-3 p-lg-4">
                    <div className="d-flex justify-content-between align-items-start flex-wrap gap-2 mb-3">
                        <div>
                            <h2 className="h5 mb-1">Report filters</h2>
                            <p className="text-body-secondary small mb-0">Dates filter by specimen collection date. Only current validated results are included, using an accepted specimen or an explicitly attested bypassed specimen. Counts below the minimum tested threshold are suppressed.</p>
                        </div>
                        <button className="btn btn-primary" type="button" onClick={applyFilters} disabled={loading}>
                            {loading ? "Generating…" : "Apply filters"}
                        </button>
                    </div>
                    <div className="row g-3">
                        <label className="col-12 col-sm-6 col-lg-3"><span className="form-label">From</span>
                            <input className="form-control" type="date" value={filters.startDate} onChange={event => updateFilter("startDate", event.target.value)} />
                        </label>
                        <label className="col-12 col-sm-6 col-lg-3"><span className="form-label">To</span>
                            <input className="form-control" type="date" value={filters.endDate} onChange={event => updateFilter("endDate", event.target.value)} />
                        </label>
                        <label className="col-12 col-sm-6 col-lg-3"><span className="form-label">Minimum tested per cell</span>
                            <input className="form-control" type="number" min="1" max="10000" value={filters.minimumTested} onChange={event => updateFilter("minimumTested", event.target.value)} />
                        </label>
                        <label className="col-12 col-sm-6 col-lg-3"><span className="form-label">Deduplication</span>
                            <select className="form-select" value={filters.deduplication} onChange={event => updateFilter("deduplication", event.target.value)}>
                                <option value="first_patient_organism">First isolate per patient / organism</option>
                                <option value="none">Include all isolates</option>
                            </select>
                        </label>
                        <label className="col-12 col-sm-6 col-lg-3"><span className="form-label">Intermediate (I) denominator</span>
                            <select className="form-select" value={filters.intermediate} onChange={event => updateFilter("intermediate", event.target.value)}>
                                <option value="include_in_denominator">Include I in denominator</option>
                                <option value="exclude">Exclude I from denominator</option>
                            </select>
                        </label>
                        <label className="col-12 col-sm-6 col-lg-3"><span className="form-label">Organism</span>
                            <select className="form-select" value={filters.organismId} onChange={event => updateFilter("organismId", event.target.value)}>
                                <option value="">All organisms</option>
                                {catalogue.organisms.filter(item => Number(item.active) !== 0).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                            </select>
                        </label>
                        <label className="col-12 col-sm-6 col-lg-3"><span className="form-label">Antimicrobial</span>
                            <select className="form-select" value={filters.antibioticId} onChange={event => updateFilter("antibioticId", event.target.value)}>
                                <option value="">All antibiotics</option>
                                {catalogue.antibiotics.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                            </select>
                        </label>
                        <label className="col-12 col-sm-6 col-lg-3"><span className="form-label">Specimen type</span>
                            <select className="form-select" value={filters.sampleType} onChange={event => updateFilter("sampleType", event.target.value)}>
                                <option value="">All specimen types</option>
                                {catalogue.sampleTypes.map(sample => <option key={sample} value={sample}>{sample}</option>)}
                            </select>
                        </label>
                        <label className="col-12 col-sm-6 col-lg-3"><span className="form-label">Interpretive standard</span>
                            <input className="form-control" maxLength={60} value={filters.standard} onChange={event => updateFilter("standard", event.target.value)} placeholder="e.g. CLSI, EUCAST" />
                        </label>
                        <label className="col-12 col-sm-6 col-lg-3"><span className="form-label">Standard version</span>
                            <input className="form-control" maxLength={60} value={filters.standardVersion} onChange={event => updateFilter("standardVersion", event.target.value)} placeholder="e.g. version or year" />
                        </label>
                        <label className="col-12 col-sm-6 col-lg-3"><span className="form-label">Gram class</span>
                            <select className="form-select" value={filters.gramClass} onChange={event => updateFilter("gramClass", event.target.value)}>
                                <option value="">All gram classes</option><option value="positive">Gram-positive</option><option value="negative">Gram-negative</option><option value="other">Other</option><option value="unknown">Unknown</option>
                            </select>
                        </label>
                    </div>
                </div>
            </section>

            {error && <div className="alert alert-danger" role="alert">{error}</div>}
            {catalogueError && <div className="alert alert-danger" role="alert">{catalogueError}</div>}
            {!loading && !error && (awaitingValidation > 0 || awaitingManagerApproval > 0) && (
                <div className="alert alert-info" role="status">
                    {awaitingValidation > 0 && <div>{awaitingValidation} saved isolate{awaitingValidation === 1 ? "" : "s"} matching these filters {awaitingValidation === 1 ? "awaits" : "await"} result validation or revalidation. Validate the result in Laboratory Operations to include {awaitingValidation === 1 ? "it" : "them"}.</div>}
                    {awaitingManagerApproval > 0 && <div>{awaitingManagerApproval} validated isolate{awaitingManagerApproval === 1 ? "" : "s"} matching these filters {awaitingManagerApproval === 1 ? "awaits" : "await"} required manager approval.</div>}
                </div>
            )}

            <section className="row g-3 mb-4" aria-label="Antibiogram summary">
                <div className="col-12 col-md-4"><div className="card border-0 shadow-sm rounded-4 h-100"><div className="card-body"><div className="small text-body-secondary">Validated isolates in report</div><div className="display-6 fw-semibold">{loading || error ? "—" : eligibleIsolates}</div></div></div></div>
                <div className="col-12 col-md-4"><div className="card border-0 shadow-sm rounded-4 h-100"><div className="card-body"><div className="small text-body-secondary">Standard/version cohorts</div><div className="display-6 fw-semibold">{loading || error ? "—" : cohorts.length}</div></div></div></div>
                <div className="col-12 col-md-4"><div className="card border-0 shadow-sm rounded-4 h-100"><div className="card-body"><div className="small text-body-secondary">I denominator policy</div><div className="fs-5 fw-semibold">{loading || error || !reportPolicy ? "—" : reportPolicy.intermediate === "exclude" ? "Excluded" : "Included"}</div><div className="small text-body-secondary">Minimum tested: {reportPolicy?.minimumTested ?? filters.minimumTested}</div></div></div></div>
            </section>

            <section className="card border-0 shadow-sm rounded-4 mb-4">
                <div className="card-body p-3 p-lg-4">
                    <h2 className="h5">Antibiogram results</h2>
                    {loading && <div className="text-body-secondary py-4">Calculating validated isolate data…</div>}
                    {!loading && !error && !cohorts.length && <div className="alert alert-light border mb-0">No validated AST data matches these filters. Check the specimen type and collection dates, organism, antimicrobial and your branch, or validate any saved results awaiting review.</div>}
                    {!loading && cohorts.map(cohort => (
                        <div key={`${cohort.standard}-${cohort.standardVersion}`} className="mt-4">
                            <div className="d-flex justify-content-between flex-wrap gap-2 mb-2">
                                <h3 className="h6 mb-0">{cohort.standard} · {cohort.standardVersion}</h3>
                                <span className="small text-body-secondary">{cohort.eligibleIsolates} eligible isolates · {cohort.excludedDuplicates} excluded by deduplication</span>
                            </div>
                            <div className="table-responsive">
                                {!cohort.cells.length && <p className="text-body-secondary small">No antimicrobial results match this filter among the eligible isolates.</p>}
                                <table className="table table-hover align-middle">
                                    <thead><tr><th>Organism</th><th>Antimicrobial</th><th>S</th><th>I</th><th>R</th><th>Tested (N)</th><th>Percent denominator</th><th>Susceptible</th></tr></thead>
                                    <tbody>
                                        {cohort.cells.map((cell, index) => {
                                            const susceptible = cell.susceptible ?? 0;
                                            const intermediate = cell.intermediate ?? 0;
                                            const resistant = cell.resistant ?? 0;
                                            const total = susceptible + intermediate + resistant;
                                            const susceptibleWidth = total ? (100 * susceptible / total) : 0;
                                            const intermediateWidth = total ? (100 * intermediate / total) : 0;
                                            const resistantWidth = total ? (100 * resistant / total) : 0;
                                            return (
                                                <tr key={`${cell.organism}-${cell.antibiotic}-${index}`}>
                                                    <td><div className="fw-semibold">{cell.organism}</div><div className="small text-body-secondary">{cell.gramClass}</div></td>
                                                    <td>{cell.antibiotic}</td>
                                                    <td>{cell.susceptible ?? "—"}</td><td>{cell.intermediate ?? "—"}</td><td>{cell.resistant ?? "—"}</td><td>{cell.tested ?? "—"}</td><td>{cell.denominator ?? "—"}</td>
                                                    <td style={{ minWidth: 165 }}>
                                                        {cell.belowThreshold
                                                            ? <span className="badge text-bg-secondary">Suppressed (&lt;{reportPolicy?.minimumTested})</span>
                                                            : cell.susceptiblePercent === null
                                                                ? <span className="text-body-secondary small">No S/R denominator</span>
                                                                : <div aria-label={`${cell.susceptiblePercent.toFixed(1)} percent susceptible`} title={`${cell.susceptiblePercent.toFixed(1)}% susceptible`}>
                                                                <div className="small fw-semibold">{cell.susceptiblePercent.toFixed(1)}%</div>
                                                                <div className="progress mt-1" role="img" aria-label={`S ${susceptible}, I ${intermediate}, R ${resistant}`}>
                                                                    <div className="progress-bar bg-success" style={{ width: `${susceptibleWidth}%` }} />
                                                                    <div className="progress-bar bg-warning" style={{ width: `${intermediateWidth}%` }} />
                                                                    <div className="progress-bar bg-danger" style={{ width: `${resistantWidth}%` }} />
                                                                </div>
                                                            </div>}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    ))}
                </div>
            </section>

            <details ref={catalogueRef} id="organism-catalogue" className="card border-0 shadow-sm rounded-4">
                <summary className="card-header bg-transparent fw-semibold py-3">Organism catalogue management</summary>
                <div className="card-body p-3 p-lg-4">
                    <p className="small text-body-secondary">Organisms are added by authorized managers or administrators. Antibiotics reuse the existing facility drug catalogue.</p>
                    {catalogueLoading ? <div className="text-body-secondary">Loading catalogue…</div> : (
                        <>
                            <form className="row g-2 align-items-end mb-4" onSubmit={saveOrganism}>
                                <label className="col-12 col-md-2"><span className="form-label">Code</span><input className="form-control" maxLength={60} required value={organismForm.code} onChange={event => setOrganismForm(previous => ({ ...previous, code: event.target.value }))} /></label>
                                <label className="col-12 col-md-3"><span className="form-label">Organism name</span><input className="form-control" maxLength={180} required value={organismForm.name} onChange={event => setOrganismForm(previous => ({ ...previous, name: event.target.value }))} /></label>
                                <label className="col-12 col-md-2"><span className="form-label">Gram class</span><select className="form-select" value={organismForm.gramClass} onChange={event => setOrganismForm(previous => ({ ...previous, gramClass: event.target.value }))}><option value="unknown">Unknown</option><option value="positive">Positive</option><option value="negative">Negative</option><option value="other">Other</option></select></label>
                                <label className="col-12 col-md-2"><span className="form-label">Group</span><select className="form-select" value={organismForm.organismGroup} onChange={event => setOrganismForm(previous => ({ ...previous, organismGroup: event.target.value }))}><option value="bacteria">Bacteria</option><option value="fungi">Fungi</option><option value="other">Other</option></select></label>
                                <div className="col-12 col-md-3"><button className="btn btn-outline-primary w-100" type="submit" disabled={savingOrganism}>{savingOrganism ? "Saving…" : "Add organism"}</button></div>
                            </form>
                            <div className="table-responsive">
                                <table className="table align-middle mb-0"><thead><tr><th>Code</th><th>Organism</th><th>Gram class</th><th>Group</th><th>Status</th><th /></tr></thead>
                                    <tbody>{catalogue.organisms.map(organism => (
                                        <tr key={organism.id}><td>{organism.code}</td><td>{organism.name}</td><td>{organism.gram_class}</td><td>{organism.organism_group}</td><td>{Number(organism.active) === 0 ? "Inactive" : "Active"}</td>
                                            <td className="text-end"><button className="btn btn-sm btn-outline-secondary" type="button" onClick={() => void setOrganismActive(organism, Number(organism.active) === 0)}>{Number(organism.active) === 0 ? "Enable" : "Disable"}</button></td></tr>
                                    ))}</tbody>
                                </table>
                            </div>
                        </>
                    )}
                </div>
            </details>
        </main>
    );
}
