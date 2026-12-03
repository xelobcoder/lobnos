"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { customFetch, customPost } from "../../../../components/Auth/customFetch";
import { useAmrSetting } from "../../../../components/Auth/useAmrSetting";
import { useApplicationSettings } from "../../../../components/Auth/useApplicationContext";
import { RiDownload2Line, RiFlaskLine, RiPieChart2Line } from "@remixicon/react";
import s from "./Antibiogram.module.css";

type CatalogueItem = { id: number; name: string };
type Organism = CatalogueItem & { code: string; gram_class: string; organism_group: string; active?: number | boolean };
type AntibiogramCell = {
    organismId: number;
    antibioticId: number;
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
    const tenantId = useApplicationSettings().applicationsettings?.tenantId;
    const { status, refresh } = useAmrSetting(tenantId);
    if (status !== "enabled") return <main className="container py-4">
        <h1 className="h3">AMR Surveillance &amp; Antibiogram</h1>
        <div className="alert alert-warning" role="status">{status === "disabled" ? "AMR is disabled by an administrator. Existing records are preserved." : status === "error" ? "AMR setting unavailable. The dashboard cannot be opened until it is confirmed." : "Checking AMR availability…"}
        {status === "error" && <button className="btn btn-sm btn-outline-secondary ms-2" onClick={() => void refresh()}>Retry</button>}</div>
    </main>;
    return <AmrDashboard />;
}

function AmrDashboard() {
    const catalogueRef = useRef<HTMLElement>(null);
    const reportSequence = useRef(0);
    const [filters, setFilters] = useState(initialFilters);
    const [appliedQuery, setAppliedQuery] = useState(() => new URLSearchParams(initialFilters()).toString());
    const [catalogue, setCatalogue] = useState<Catalogue>({ organisms: [], antibiotics: [], sampleTypes: [] });
    const [cohorts, setCohorts] = useState<Cohort[]>([]);
    const [eligibleIsolates, setEligibleIsolates] = useState(0);
    const [awaitingValidation, setAwaitingValidation] = useState(0);
    const [awaitingManagerApproval, setAwaitingManagerApproval] = useState(0);
    const [reportPolicy, setReportPolicy] = useState<any>(null);
    const [matrixPages, setMatrixPages] = useState<Record<string, { organisms: number; antibiotics: number }>>({});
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
    const appliedFilters = new URLSearchParams(appliedQuery);

    const resistanceMatrix = (cohort: Cohort) => {
        const key = JSON.stringify([cohort.standard, cohort.standardVersion]);
        const organisms = [...new Map(cohort.cells.map(cell => [cell.organismId, cell.organism])).entries()]
            .sort((a, b) => a[1].localeCompare(b[1]) || a[0] - b[0]);
        const antibiotics = [...new Map(cohort.cells.map(cell => [cell.antibioticId, cell.antibiotic])).entries()]
            .sort((a, b) => a[1].localeCompare(b[1]) || a[0] - b[0]);
        const matrix = new Map(cohort.cells.map(cell => [`${cell.organismId}:${cell.antibioticId}`, cell]));
        const requested = matrixPages[key] || { organisms: 0, antibiotics: 0 };
        const organismPage = Math.min(requested.organisms, Math.max(0, Math.ceil(organisms.length / 20) - 1));
        const antibioticPage = Math.min(requested.antibiotics, Math.max(0, Math.ceil(antibiotics.length / 12) - 1));
        const visibleOrganisms = organisms.slice(organismPage * 20, organismPage * 20 + 20);
        const visibleAntibiotics = antibiotics.slice(antibioticPage * 12, antibioticPage * 12 + 12);
        const changePage = (field: "organisms" | "antibiotics", value: number) =>
            setMatrixPages(previous => ({ ...previous, [key]: { organisms: organismPage, antibiotics: antibioticPage, [field]: value } }));

        return <div className={s.matrix}>
            <div className={s.matrixHeader}>
                <div><h4>Resistance and susceptibility</h4><p>Organism by antimicrobial · percentage and tested counts</p></div>
                <div className={s.matrixTools}>
                    <span className={s.period}>{appliedFilters.get("startDate")} to {appliedFilters.get("endDate")}</span>
                </div>
            </div>
            <p className={s.matrixHelp}>Each cell shows resistant (R) and susceptible (S) results ÷ the selected denominator and tested count. The selected deduplication and intermediate policies apply within each standard/version cohort. Cells below the minimum tested are suppressed. Shading describes the observed resistance percentage, not a clinical recommendation.</p>
            <div className={s.tableWrap} role="region" aria-label={`${cohort.standard} ${cohort.standardVersion} matrix results`} tabIndex={0}>
                <table className={s.matrixTable} aria-label={`${cohort.standard} ${cohort.standardVersion} resistance matrix`}>
                    <caption>Resistance and susceptibility by organism and antimicrobial; separated by interpretive standard and version. Scroll horizontally to view more antimicrobials.</caption>
                    <thead><tr><th scope="col">Organism</th>{visibleAntibiotics.map(([id, name]) => <th scope="col" key={id}>{name}</th>)}</tr></thead>
                    <tbody>{visibleOrganisms.map(([organismId, organism]) => <tr key={organismId}>
                        <th scope="row">{organism}</th>
                        {visibleAntibiotics.map(([antibioticId]) => {
                            const cell = matrix.get(`${organismId}:${antibioticId}`);
                            if (!cell) return <td key={antibioticId} className={s.cellEmpty}>Not tested</td>;
                            if (cell.belowThreshold) return <td key={antibioticId} className={s.cellEmpty}>Suppressed</td>;
                            if (cell.denominator === 0) return <td key={antibioticId} className={s.cellEmpty}>No denominator</td>;
                            if (cell.denominator == null || cell.tested == null ||
                                !Number.isFinite(cell.denominator) || !Number.isFinite(cell.tested) ||
                                cell.denominator < 0 || cell.tested < cell.denominator)
                                return <td key={antibioticId} className="text-danger">Data unavailable</td>;
                            const denominator = cell.denominator;
                            const validCount = (count: number | null): count is number => count != null && Number.isFinite(count) && count >= 0 && count <= denominator;
                            const resistance = validCount(cell.resistant) ? 100 * cell.resistant / denominator : null;
                            const susceptibility = validCount(cell.susceptible) ? 100 * cell.susceptible / denominator : null;
                            return <td key={antibioticId} style={resistance === null ? undefined : { backgroundColor: `rgba(26, 110, 160, ${0.06 + resistance / 100 * 0.18})` }}>
                                {resistance === null ? <span className="text-danger">Resistance unavailable</span> : <><strong className={s.value}>R {resistance.toFixed(1)}%</strong><span className={s.subvalue}>R {cell.resistant} / {denominator}</span></>}
                                {susceptibility === null ? <span className="text-danger">Susceptibility unavailable</span> : <><strong className={s.value}>S {susceptibility.toFixed(1)}%</strong><span className={s.subvalue}>S {cell.susceptible} / {denominator}</span></>}
                                <span className={s.subvalue}>Tested {cell.tested}</span>
                            </td>;
                        })}
                    </tr>)}</tbody>
                </table>
            </div>
            <div className={s.matrixFooter}>
                <div className={s.scale}>Lower <span className={s.scaleBar} aria-hidden="true" /> Higher observed resistance</div>
                {organisms.length > 20 && <div className={s.pager}>
                    <button type="button" className={s.secondary} disabled={organismPage === 0} onClick={() => changePage("organisms", organismPage - 1)}>Previous organisms</button>
                    <span>Organisms {organismPage * 20 + 1}–{Math.min((organismPage + 1) * 20, organisms.length)} of {organisms.length}</span>
                    <button type="button" className={s.secondary} disabled={(organismPage + 1) * 20 >= organisms.length} onClick={() => changePage("organisms", organismPage + 1)}>Next organisms</button>
                </div>}
                {antibiotics.length > 12 && <div className={s.pager}>
                    <button type="button" className={s.secondary} disabled={antibioticPage === 0} onClick={() => changePage("antibiotics", antibioticPage - 1)}>Previous antibiotics</button>
                    <span>Antibiotics {antibioticPage * 12 + 1}–{Math.min((antibioticPage + 1) * 12, antibiotics.length)} of {antibiotics.length}</span>
                    <button type="button" className={s.secondary} disabled={(antibioticPage + 1) * 12 >= antibiotics.length} onClick={() => changePage("antibiotics", antibioticPage + 1)}>Next antibiotics</button>
                </div>}
            </div>
        </div>;
    };

    return (
        <main className={s.workspace}>
            <header className={s.header}>
                <div className={s.heading}><span className={s.icon}><RiFlaskLine size={24} /></span><div>
                    <span className={s.eyebrow}>Laboratory surveillance</span>
                    <h1>AMR surveillance &amp; antibiogram</h1>
                    <p>Explore validated results for your branch by organism and antimicrobial.</p>
                </div></div>
                <div className={s.actions}><a className={s.secondary} href={exportHref} aria-disabled={loading || eligibleIsolates === 0} onClick={event => {
                    if (loading || eligibleIsolates === 0) event.preventDefault();
                }}><RiDownload2Line size={18} />Download Excel</a></div>
            </header>

            <section className={s.panel} aria-labelledby="amr-filters-heading">
                <div className={s.sectionHeader}><div><h2 id="amr-filters-heading">Report filters</h2><p>Filter by specimen collection date and apply your selection to update the report.</p></div></div>
                <div className={s.filters}>
                    <label className={s.field}>From<input type="date" value={filters.startDate} onChange={event => updateFilter("startDate", event.target.value)} /></label>
                    <label className={s.field}>To<input type="date" value={filters.endDate} onChange={event => updateFilter("endDate", event.target.value)} /></label>
                    <label className={s.field}>Organism<select value={filters.organismId} onChange={event => updateFilter("organismId", event.target.value)}>
                        <option value="">All organisms</option>{catalogue.organisms.filter(item => Number(item.active) !== 0).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select></label>
                    <label className={s.field}>Antimicrobial<select value={filters.antibioticId} onChange={event => updateFilter("antibioticId", event.target.value)}>
                        <option value="">All antibiotics</option>{catalogue.antibiotics.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select></label>
                    <label className={s.field}>Specimen type<select value={filters.sampleType} onChange={event => updateFilter("sampleType", event.target.value)}>
                        <option value="">All specimen types</option>{catalogue.sampleTypes.map(sample => <option key={sample} value={sample}>{sample}</option>)}
                    </select></label>
                </div>
                <section className={s.advanced} aria-labelledby="amr-policy-filters">
                    <h3 id="amr-policy-filters">Advanced filters &amp; reporting policy</h3>
                    <div className={s.advancedGrid}>
                        <label className={s.field}>Minimum tested per cell<input type="number" min="1" max="10000" value={filters.minimumTested} onChange={event => updateFilter("minimumTested", event.target.value)} /></label>
                        <label className={s.field}>Deduplication<select value={filters.deduplication} onChange={event => updateFilter("deduplication", event.target.value)}>
                            <option value="first_patient_organism">First isolate per patient / organism</option><option value="none">Include all isolates</option>
                        </select></label>
                        <label className={s.field}>Intermediate (I) denominator<select value={filters.intermediate} onChange={event => updateFilter("intermediate", event.target.value)}>
                            <option value="include_in_denominator">Include I in denominator</option><option value="exclude">Exclude I from denominator</option>
                        </select></label>
                        <label className={s.field}>Interpretive standard<input maxLength={60} value={filters.standard} onChange={event => updateFilter("standard", event.target.value)} placeholder="e.g. CLSI, EUCAST" /></label>
                        <label className={s.field}>Standard version<input maxLength={60} value={filters.standardVersion} onChange={event => updateFilter("standardVersion", event.target.value)} placeholder="e.g. version or year" /></label>
                        <label className={s.field}>Gram class<select value={filters.gramClass} onChange={event => updateFilter("gramClass", event.target.value)}>
                            <option value="">All gram classes</option><option value="positive">Gram-positive</option><option value="negative">Gram-negative</option><option value="other">Other</option><option value="unknown">Unknown</option>
                        </select></label>
                    </div>
                </section>
                <div className={s.filterFooter}><p>Results use the applied filters, not changes awaiting application.</p><button className={s.primary} type="button" onClick={applyFilters} disabled={loading}>{loading ? "Generating…" : "Apply filters"}</button></div>
            </section>

            {error && <div className={s.error} role="alert">{error}</div>}
            {catalogueError && <div className={s.error} role="alert">{catalogueError}</div>}
            {!loading && !error && (awaitingValidation > 0 || awaitingManagerApproval > 0) && (
                <div className={s.notice} role="status">
                    {awaitingValidation > 0 && <div>{awaitingValidation} saved isolate{awaitingValidation === 1 ? "" : "s"} matching these filters {awaitingValidation === 1 ? "awaits" : "await"} result validation or revalidation. Validate the result in Laboratory Operations to include {awaitingValidation === 1 ? "it" : "them"}.</div>}
                    {awaitingManagerApproval > 0 && <div>{awaitingManagerApproval} validated isolate{awaitingManagerApproval === 1 ? "" : "s"} matching these filters {awaitingManagerApproval === 1 ? "awaits" : "await"} required manager approval.</div>}
                </div>
            )}

            <section className={s.stats} aria-label="Antibiogram summary">
                <div className={s.stat}><span className={s.icon}><RiFlaskLine size={21} /></span><div><strong>{loading || error ? "—" : eligibleIsolates}</strong><span>Validated isolates in report</span></div></div>
                <div className={s.stat}><span className={s.icon}><RiPieChart2Line size={21} /></span><div><strong>{loading || error ? "—" : cohorts.length}</strong><span>Standard/version cohorts</span></div></div>
                <div className={s.stat}><span className={s.icon}><RiPieChart2Line size={21} /></span><div><strong>{loading || error || !reportPolicy ? "—" : reportPolicy.intermediate === "exclude" ? "Excluded" : "Included"}</strong><span>Intermediate (I) in denominator</span><small>Minimum tested: {loading || error || !reportPolicy ? "—" : reportPolicy.minimumTested}</small></div></div>
            </section>

            <section className={`${s.panel} ${s.reportPanel}`} aria-busy={loading}>
                <div className={s.reportIntro}><div className={s.sectionHeader} style={{ marginBottom: 0 }}><div><h2>Antibiogram results</h2><p>{loading || error || !reportPolicy ? "The report uses validated results." : `${appliedFilters.get("deduplication") === "none" ? "All isolates" : "First isolate per patient / organism"} · I ${reportPolicy.intermediate === "exclude" ? "excluded from" : "included in"} denominator · Suppress below ${reportPolicy.minimumTested} tested`}</p></div></div></div>
                    {loading && <div className={s.empty} role="status">Calculating validated isolate data…</div>}
                    {!loading && !error && !cohorts.length && <div className={s.empty}>No validated AST data matches these filters. Check the specimen type and collection dates, organism, antimicrobial and your branch, or validate any saved results awaiting review.</div>}
                    {!loading && cohorts.map(cohort => (
                        <div key={`${cohort.standard}-${cohort.standardVersion}`} className={s.cohort}>
                            <div className={s.cohortHeader}>
                                <h3>{cohort.standard} · {cohort.standardVersion}</h3>
                                <span>{cohort.eligibleIsolates} eligible isolates · {cohort.excludedDuplicates} excluded by deduplication</span>
                            </div>
                            {cohort.cells.length > 0 && resistanceMatrix(cohort)}
                            <section className={s.disclosure} aria-label={`${cohort.standard} ${cohort.standardVersion} detailed S / I / R results`}>
                                <h4>Detailed S / I / R results</h4>
                            <div className={`table-responsive ${s.tableWrap}`} role="region" aria-label={`${cohort.standard} ${cohort.standardVersion} detailed results`} tabIndex={0}>
                                {!cohort.cells.length && <p className="text-body-secondary small">No antimicrobial results match this filter among the eligible isolates.</p>}
                                <table className="table table-hover align-middle">
                                    <thead><tr><th>Organism</th><th>Antimicrobial</th><th>S</th><th>I</th><th>R</th><th>Tested (N)</th><th>Percent denominator</th><th>Susceptible</th></tr></thead>
                                    <tbody>
                                        {cohort.cells.map((cell, index) => {
                                            const susceptible = cell.belowThreshold ? 0 : cell.susceptible ?? 0;
                                            const intermediate = cell.belowThreshold ? 0 : cell.intermediate ?? 0;
                                            const resistant = cell.belowThreshold ? 0 : cell.resistant ?? 0;
                                            const total = susceptible + intermediate + resistant;
                                            const susceptibleWidth = total ? (100 * susceptible / total) : 0;
                                            const intermediateWidth = total ? (100 * intermediate / total) : 0;
                                            const resistantWidth = total ? (100 * resistant / total) : 0;
                                            return (
                                                <tr key={`${cell.organism}-${cell.antibiotic}-${index}`}>
                                                    <td><div className="fw-semibold">{cell.organism}</div><div className="small text-body-secondary">{cell.gramClass}</div></td>
                                                    <td>{cell.antibiotic}</td>
                                                    <td>{cell.belowThreshold ? "—" : cell.susceptible ?? "—"}</td><td>{cell.belowThreshold ? "—" : cell.intermediate ?? "—"}</td><td>{cell.belowThreshold ? "—" : cell.resistant ?? "—"}</td><td>{cell.belowThreshold ? "—" : cell.tested ?? "—"}</td><td>{cell.belowThreshold ? "—" : cell.denominator ?? "—"}</td>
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
                            </section>
                        </div>
                    ))}
            </section>

            <section className={`${s.panel} ${s.policy}`} aria-labelledby="amr-about-heading">
                <h2 id="amr-about-heading">About this report</h2>
                <p>Only current validated results are included, using an accepted specimen or an explicitly attested bypassed specimen. Manual AST capture and aggregate antibiograms are enabled. Analyzer ingestion, automatic breakpoint interpretation, resistance-phenotype rules and WHO GLASS-formatted export remain disabled until device mappings and laboratory policies are approved.</p>
            </section>

            <section ref={catalogueRef} id="organism-catalogue" className={`${s.panel} ${s.catalogue}`} aria-labelledby="amr-catalogue-heading">
                <h2 id="amr-catalogue-heading">Organism catalogue management</h2>
                <div className={s.catalogueBody}>
                    <p>Organisms are added by authorized managers or administrators. Antibiotics reuse the existing facility drug catalogue.</p>
                    {catalogueLoading ? <div className="text-body-secondary">Loading catalogue…</div> : (
                        <>
                            <form className={s.catalogueForm} onSubmit={saveOrganism}>
                                <label className={s.field}>Code<input maxLength={60} required value={organismForm.code} onChange={event => setOrganismForm(previous => ({ ...previous, code: event.target.value }))} /></label>
                                <label className={s.field}>Organism name<input maxLength={180} required value={organismForm.name} onChange={event => setOrganismForm(previous => ({ ...previous, name: event.target.value }))} /></label>
                                <label className={s.field}>Gram class<select value={organismForm.gramClass} onChange={event => setOrganismForm(previous => ({ ...previous, gramClass: event.target.value }))}><option value="unknown">Unknown</option><option value="positive">Positive</option><option value="negative">Negative</option><option value="other">Other</option></select></label>
                                <label className={s.field}>Group<select value={organismForm.organismGroup} onChange={event => setOrganismForm(previous => ({ ...previous, organismGroup: event.target.value }))}><option value="bacteria">Bacteria</option><option value="fungi">Fungi</option><option value="other">Other</option></select></label>
                                <button className={s.secondary} type="submit" disabled={savingOrganism}>{savingOrganism ? "Saving…" : "Add organism"}</button>
                            </form>
                            <div className={s.tableWrap} role="region" aria-label="Organism catalogue" tabIndex={0}>
                                <table className={s.catalogueTable}><thead><tr><th>Code</th><th>Organism</th><th>Gram class</th><th>Group</th><th>Status</th><th>Actions</th></tr></thead>
                                    <tbody>{catalogue.organisms.map(organism => (
                                        <tr key={organism.id}><td>{organism.code}</td><td>{organism.name}</td><td>{organism.gram_class}</td><td>{organism.organism_group}</td><td>{Number(organism.active) === 0 ? "Inactive" : "Active"}</td>
                                            <td><button className={s.secondary} type="button" onClick={() => void setOrganismActive(organism, Number(organism.active) === 0)}>{Number(organism.active) === 0 ? "Enable" : "Disable"}</button></td></tr>
                                    ))}</tbody>
                                </table>
                            </div>
                        </>
                    )}
                </div>
            </section>
        </main>
    );
}
