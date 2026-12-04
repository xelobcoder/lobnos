'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { RiFlaskLine } from '@remixicon/react';
import { useApplicationSettings } from '../../../../components/Auth/useApplicationContext';
import { roleAllowed } from '../../../../components/Auth/roles';
import DateFilterReusable from '../../../../components/operations/Laboratory/ResuableFilter/DateFilterReusable';
import s from '../../../../components/Billing/billing-strategy/StrategyWorkspace.module.css';
import tableStyles from './researchTable.module.css';
import { cancelResearchExport, completedJob, filtersFromDraft, initialDraft, pageSize, researchRequest, terminalJob, validJob, type Draft, type Filters, type Job, type Report, type Test } from './researchModel';

const errorText = (error: unknown) => error instanceof Error ? error.message : 'The research request failed.';
const genderLabel = (gender: string | null) => {
    const value = gender?.trim();
    if (/^female$/i.test(value ?? '')) return 'F';
    if (/^male$/i.test(value ?? '')) return 'M';
    return value || '—';
};
function resultCell(value: string | null | undefined, assessment: NonNullable<Report['rows'][number]['rangeAssessments']>[string] | undefined, key: string) {
    if (!assessment) return <td key={key}>{value ?? '—'}</td>;
    const description = `${assessment.status === 'within' ? 'Within' : assessment.status === 'low' ? 'Below' : 'Above'} current reference range ${assessment.lower} to ${assessment.upper}`;
    return <td key={key} className={assessment.status === 'within' ? tableStyles.inRange : tableStyles.outOfRange} title={description}>
        {value}<span className={tableStyles.rangeIndicator} aria-hidden="true">{assessment.status === 'within' ? '✓' : assessment.status === 'low' ? '↓' : '↑'}</span><span className={tableStyles.srOnly}>, {description}</span>
    </td>;
}

export default function ResearchDataExplorer() {
    const role = useApplicationSettings().applicationsettings?.user?.role;
    const canIncludePatientId = roleAllowed(role, ['admin']);
    const [draft, setDraft] = useState<Draft>(initialDraft);
    const [dateFilter, setDateFilter] = useState('');
    const dateFilterRef = useRef('');
    const [search, setSearch] = useState('');
    const [tests, setTests] = useState<Test[]>([]);
    // Keep the selected test even when the search text changes.
    const [selected, setSelected] = useState<Test | null>(null);
    const [searching, setSearching] = useState(true);
    const [searchError, setSearchError] = useState('');
    const [retrySearch, setRetrySearch] = useState(0);
    const [applied, setApplied] = useState<Filters | null>(null);
    const [report, setReport] = useState<Report | null>(null);
    const [cursors, setCursors] = useState<(string | null)[]>([null]);
    const [page, setPage] = useState(0);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [job, setJob] = useState<Job | null>(null);
    const [exportBusy, setExportBusy] = useState(false);
    const [exportError, setExportError] = useState('');
    const [pollRetry, setPollRetry] = useState(0);
    const jobSequence = useRef(0);

    useEffect(() => {
        let current = true;
        const timer = setTimeout(() => {
            setSearching(true); setSearchError('');
            void researchRequest<{ tests: Test[] }>(`tests?search=${encodeURIComponent(search)}`).then(data => {
                if (!Array.isArray(data.tests)) throw new Error('Invalid test catalogue response.');
                if (current) setTests(data.tests);
            }).catch(err => { if (current) { setTests([]); setSearchError(errorText(err)); } })
                .finally(() => { if (current) setSearching(false); });
        }, 250);
        return () => { current = false; clearTimeout(timer); };
    }, [search, retrySearch]);

    useEffect(() => {
        if (!job || terminalJob(job.status) || exportBusy) return;
        let current = true;
        const sequence = jobSequence.current;
        const timer = setTimeout(() => {
            void researchRequest<Job>(`exports/${encodeURIComponent(String(job.id))}`).then(validJob).then(data => {
                if (current && sequence === jobSequence.current) { setJob(data); setExportError(''); }
            }).catch(err => { if (current && sequence === jobSequence.current) setExportError(errorText(err)); });
        }, 2000);
        return () => { current = false; clearTimeout(timer); };
    }, [job, exportBusy, pollRetry]);

    const update = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft(previous => ({ ...previous, [key]: value }));
    async function load(filters: Filters, cursor: string | null, nextPage: number, nextCursors: (string | null)[]) {
        setLoading(true); setError('');
        try {
            const data = await researchRequest<Report>('results/query', 'POST', { ...filters, cursor, pageSize });
            if (!data.test || !Array.isArray(data.columns) || !Array.isArray(data.rows) || !Number.isSafeInteger(data.total) || data.total < 0 || !(typeof data.nextCursor === 'string' || data.nextCursor === null)) throw new Error('Invalid research report response.');
            if (!filters.includePatientId && data.rows.some(row => typeof row.clientId !== 'string' || !/^Client [a-f0-9]{20}$/.test(row.clientId))) throw new Error('Invalid pseudonymized report response.');
            setApplied(filters); setReport(data); setCursors(nextCursors); setPage(nextPage);
        } catch (err) { setError(errorText(err)); }
        finally { setLoading(false); }
    }
    function generate(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (loading) return;
        try {
            const filters = filtersFromDraft(draft, selected ? [selected] : [], canIncludePatientId);
            void load(filters, null, 0, [null]);
        } catch (err) { setError(errorText(err)); }
    }
    async function createExport() {
        if (!applied || exportBusy || (job && !terminalJob(job.status))) return;
        setExportBusy(true); setExportError(''); jobSequence.current++;
        try { setJob(validJob(await researchRequest<Job>('exports', 'POST', applied))); }
        catch (err) { setExportError(errorText(err)); }
        finally { setExportBusy(false); }
    }
    async function cancelExport() {
        if (!job || exportBusy) return;
        setExportBusy(true); setExportError(''); jobSequence.current++;
        try {
            await cancelResearchExport(job.id);
            setJob(validJob(await researchRequest<Job>(`exports/${encodeURIComponent(String(job.id))}`)));
        }
        catch (err) { setExportError(errorText(err)); }
        finally { setExportBusy(false); }
    }

    return <main className={`${s.workspace} ${tableStyles.workspace}`}>
        <header className={s.header}><div className={s.heading}><span className={s.icon}><RiFlaskLine size={24}/></span><div><span className={s.eyebrow}>Laboratory research</span><h1>Research Data Explorer</h1><p>Generate a focused view of laboratory results for an approved research purpose.</p></div></div></header>
        <form className={s.panel} onSubmit={generate}>
            <h2>Report filters</h2>
            <p className={s.help}>Changes do not affect the current report until you generate again. Patient IDs are excluded by default. Pseudonymized results remain sensitive.</p>
            <p className={s.help}>Results are current saved values and may be unvalidated or change later. Dates use the test order. Ages use Y for years, M for months and d for days. When date of birth is unavailable, recorded patient age is shown and used for filtering; it may not reflect age at the test date. Days are approximated as 365 per year for filtering.</p>
            <div className={s.fields} style={{ marginTop: 16 }}>
                <div className={s.field}><label htmlFor="research-search">Search tests</label><input id="research-search" type="search" value={search} onChange={e => { setSearching(true); setSearch(e.target.value); }} placeholder="Search by test name"/><span className={s.help} role="status">{searching ? 'Searching tests…' : `${tests.length} tests found`}</span>{searchError && <div role="alert">{searchError} <button type="button" className={s.textButton} onClick={() => { setSearching(true); setRetrySearch(n => n + 1); }}>Retry</button></div>}</div>
                <div className={s.field}><label htmlFor="research-test">Test</label><select id="research-test" value={draft.testId} onChange={e => { const found = [selected, ...tests].find(item => item && String(item.id) === e.target.value) || null; setSelected(found); update('testId', e.target.value); }}><option value="">Select a test</option>{selected && !tests.some(item => String(item.id) === String(selected.id)) && <option value={String(selected.id)}>{selected.name}</option>}{tests.map(item => <option key={String(item.id)} value={String(item.id)}>{item.name}</option>)}</select></div>
                <div className={s.field}><label htmlFor="research-period">Order date range</label><DateFilterReusable id="research-period" value={dateFilter} onChange={value => { dateFilterRef.current = value; setDateFilter(value); }} onDateRangeChange={(startDate, endDate) => setDraft(previous => ({ ...previous, startDate: dateFilterRef.current === 'All' ? '1000-01-01' : startDate, endDate: dateFilterRef.current === 'All' ? '9999-12-30' : endDate }))} startDate={dateFilter === 'All' ? undefined : draft.startDate || undefined} endDate={dateFilter === 'All' ? undefined : draft.endDate || undefined} label="Choose date range" className="w-100" clearOnEmpty /><span className={s.help}>{dateFilter === 'All' ? 'All order dates' : draft.startDate && draft.endDate ? `${draft.startDate} to ${draft.endDate}` : 'Select a date range'}</span></div>
                <div className={s.field}><label htmlFor="research-gender">Gender</label><select id="research-gender" value={draft.gender} onChange={e => update('gender', e.target.value)}><option value="">All genders</option><option value="male">Male</option><option value="female">Female</option></select></div>
                <div className={s.field}><label htmlFor="research-min-age">Minimum age (years)</label><input id="research-min-age" type="number" min="0" step="1" value={draft.minAge} onChange={e => update('minAge', e.target.value)}/></div>
                <div className={s.field}><label htmlFor="research-max-age">Maximum age (years)</label><input id="research-max-age" type="number" min="0" step="1" value={draft.maxAge} onChange={e => update('maxAge', e.target.value)}/></div>
                {canIncludePatientId && <div className={s.field}><label className={s.check}><input type="checkbox" checked={draft.includePatientId} onChange={e => update('includePatientId', e.target.checked)}/> Include patient IDs (identifiable access)</label><span className={s.help}>Only select this when identifiable data is necessary.</span></div>}
            </div>
            <div className={s.actions} style={{ justifyContent: 'flex-start', marginTop: 18 }}><button className={s.primary} type="submit" disabled={loading}>{loading ? 'Generating…' : 'Generate report'}</button></div>
        </form>
        {error && <div className={s.error} role="alert">{error}</div>}
        <section className={`${s.panel} ${tableStyles.resultsPanel}`} aria-label="Research results" aria-busy={loading}>
            <div className={s.sectionTitle}><div><h2>{report ? report.test.name : 'Results'}</h2><p className={s.help}>{applied ? `${applied.startDate === '1000-01-01' && applied.endDate === '9999-12-30' ? 'All order dates' : `${applied.startDate} to ${applied.endDate}`} · ${applied.includePatientId ? 'Patient IDs included' : 'Pseudonyms'}` : 'Choose filters and generate a report.'}</p><p className={s.help}>Export is not yet available.</p></div><button type="button" className={s.secondary} onClick={() => void createExport()} disabled>Export current report</button></div>
            {report && applied && <><p className={s.help}>✓ Light green: within range · ↓ / ↑ Red: below / above range · No color: not assessed. Comparison uses current configured ranges, which may differ from the original report; not for clinical interpretation.</p><p className={s.help}>Scroll the table horizontally to see more parameters.</p><div className={`${s.tableWrap} ${tableStyles.scrollArea}`} role="region" aria-label="Research results table" tabIndex={0}><table className={`${s.table} ${tableStyles.table}`}><thead><tr><th scope="col"><div className={tableStyles.client}>{applied.includePatientId ? 'Patient ID' : 'Patient pseudonym'}</div></th><th scope="col"><div className={tableStyles.gender}>Gender</div></th><th scope="col"><div className={tableStyles.age}>Age</div></th>{report.columns.map(column => <th scope="col" key={String(column.id)}>{column.name}{column.units ? ` (${column.units})` : ''}</th>)}</tr></thead><tbody>{report.rows.map((row, index) => <tr key={index}><td><div className={tableStyles.client}>{row.clientId ?? '—'}</div></td><td><div className={tableStyles.gender} title={row.gender ?? undefined}>{genderLabel(row.gender)}</div></td><td><div className={tableStyles.age} title={row.ageSource === 'recorded' ? 'Recorded patient age; may not reflect age at test date' : undefined}>{row.age == null ? '—' : `${row.age} ${{ years: 'Y', months: 'M', days: 'd' }[row.ageUnit ?? 'years']}`}</div></td>{report.columns.map(column => resultCell(row.values?.[String(column.id)], row.rangeAssessments?.[String(column.id)], String(column.id)))}</tr>)}</tbody></table></div>{report.rows.length === 0 && <div className={s.empty}>No saved results match these filters on this page.</div>}<footer className={s.footer}><span aria-live="polite">{report.total} matching orders · Page {page + 1} · {report.rows.length} shown</span><nav className={s.pager} aria-label="Research result pages"><button type="button" className={s.secondary} disabled={loading || page === 0} onClick={() => void load(applied, cursors[page - 1], page - 1, cursors)}>Previous</button><button type="button" className={s.secondary} disabled={loading || !report.nextCursor} onClick={() => { if (report.nextCursor) void load(applied, report.nextCursor, page + 1, [...cursors.slice(0, page + 1), report.nextCursor]); }}>Next</button></nav></footer></>}
        </section>
        {(job || exportError || exportBusy) && <section className={s.panel} aria-label="Research export"><h2>Export</h2>{job && <><p role="status">Status: {job.status} · {job.processedRows} rows processed</p>{job.error && <p className={s.error} role="alert">{typeof job.error === 'string' ? job.error : job.error.message || 'Export failed.'}</p>}<div className={s.actions} style={{ justifyContent: 'flex-start', marginTop: 12 }}>{!terminalJob(job.status) && <button className={s.secondary} disabled={exportBusy} onClick={() => void cancelExport()}>{exportBusy ? 'Cancelling…' : 'Cancel export'}</button>}{completedJob(job.status) && <a className={s.primary} href={`/api/operations/research/exports/${encodeURIComponent(String(job.id))}/download`}>Download export</a>}</div></>}{exportError && <div className={s.error} role="alert">{exportError}{job && !terminalJob(job.status) && <button className={s.secondary} onClick={() => { setExportError(''); setPollRetry(n => n + 1); }}>Retry status</button>}</div>}</section>}
    </main>;
}
