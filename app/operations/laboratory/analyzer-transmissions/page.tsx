"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Alert, Button, Spinner } from "react-bootstrap";
import { customFetch } from "../../../../components/Auth/customFetch";
import DateFilterReusable from "../../../../components/operations/Laboratory/ResuableFilter/DateFilterReusable";

interface AnalyzerTransmission {
    id: number;
    ascensionid: number;
    testid: number;
    patientid: number;
    fieldid: number;
    field: string;
    transmitted_value: string;
    device: string;
    received_by: number;
    received_by_name?: string | null;
    received_at: string;
    manual_override_by?: number | null;
    manual_override_by_name?: string | null;
    manual_override_at?: string | null;
    was_manually_overridden: boolean;
}

interface TransmissionFilters {
    ascensionid: string;
    device: string;
    overridden: string;
    from: string;
    to: string;
}

const PAGE_SIZE = 25;
const EMPTY_FILTERS: TransmissionFilters = {
    ascensionid: "",
    device: "",
    overridden: "",
    from: "",
    to: "",
};

function formatDate(value?: string | null): string {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function AnalyzerTransmissionsPage() {
    const [rows, setRows] = useState<AnalyzerTransmission[]>([]);
    const [draftFilters, setDraftFilters] = useState(EMPTY_FILTERS);
    const [filters, setFilters] = useState(EMPTY_FILTERS);
    const [datePreset, setDatePreset] = useState("");
    const [page, setPage] = useState(1);
    const [total, setTotal] = useState(0);
    const [refresh, setRefresh] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let current = true;
        const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
        Object.entries(filters).forEach(([key, value]) => {
            if (value) params.set(key, value);
        });

        customFetch(`result/analyzer-transmissions?${params.toString()}`)
            .then((response) => {
                if (!current) return;
                if (!response || !Array.isArray(response.data) || !Number.isFinite(Number(response.total))) {
                    throw new Error(response?.message || "Analyzer transmission history could not be loaded.");
                }
                setRows(response.data);
                setTotal(Number(response.total));
            })
            .catch((reason: unknown) => {
                if (!current) return;
                setRows([]);
                setTotal(0);
                setError(reason instanceof Error ? reason.message : "Analyzer transmission history could not be loaded.");
            })
            .finally(() => {
                if (current) setLoading(false);
            });

        return () => {
            current = false;
        };
    }, [filters, page, refresh]);

    const applyFilters = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setLoading(true);
        setError("");
        setPage(1);
        setFilters({ ...draftFilters });
    };

    const clearFilters = () => {
        setLoading(true);
        setError("");
        setDraftFilters(EMPTY_FILTERS);
        setFilters({ ...EMPTY_FILTERS });
        setDatePreset("");
        setPage(1);
    };

    const refreshRows = () => {
        setLoading(true);
        setError("");
        setRefresh(value => value + 1);
    };

    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

    return (
        <main className="container-fluid py-3">
            <header className="mb-4 border-bottom pb-3">
                <h1 className="h4 mb-1">Analyzer Transmissions</h1>
                <p className="text-muted mb-0">
                    Review results received from analyzers and see when a later manual save changed their entry mode.
                </p>
            </header>

            <form className="card card-body mb-3" onSubmit={applyFilters}>
                <div className="row g-3 align-items-end">
                    <div className="col-12 col-md-4 col-xl-2">
                        <label className="form-label" htmlFor="transmission-ascension">Ordered test ID</label>
                        <input
                            id="transmission-ascension"
                            className="form-control"
                            inputMode="numeric"
                            value={draftFilters.ascensionid}
                            onChange={event => setDraftFilters(current => ({ ...current, ascensionid: event.target.value }))}
                        />
                    </div>
                    <div className="col-12 col-md-4 col-xl-2">
                        <label className="form-label" htmlFor="transmission-device">Analyzer</label>
                        <select
                            id="transmission-device"
                            className="form-select"
                            value={draftFilters.device}
                            onChange={event => setDraftFilters(current => ({ ...current, device: event.target.value }))}
                        >
                            <option value="">All analyzers</option>
                            <option value="MindRay">MindRay</option>
                            <option value="AgileS20">AgileS20</option>
                            <option value="BioeLab">BioeLab</option>
                        </select>
                    </div>
                    <div className="col-12 col-md-4 col-xl-2">
                        <label className="form-label" htmlFor="transmission-status">Manual override</label>
                        <select
                            id="transmission-status"
                            className="form-select"
                            value={draftFilters.overridden}
                            onChange={event => setDraftFilters(current => ({ ...current, overridden: event.target.value }))}
                        >
                            <option value="">All records</option>
                            <option value="true">Overridden manually</option>
                            <option value="false">No manual override</option>
                        </select>
                    </div>
                    <div className="col-12 col-md-6 col-xl-4">
                        <label className="form-label" htmlFor="transmission-period">Received period</label>
                        <DateFilterReusable
                            id="transmission-period"
                            value={datePreset}
                            onChange={setDatePreset}
                            onDateRangeChange={(from, to) => setDraftFilters(current => ({ ...current, from, to }))}
                            label="Received period"
                            className="w-100"
                            clearOnEmpty
                        />
                    </div>
                    <div className="col-12 col-md-6 col-xl-2 d-flex gap-2">
                        <Button type="submit" variant="primary">Apply filters</Button>
                        <Button type="button" variant="outline-secondary" onClick={clearFilters}>Clear</Button>
                    </div>
                </div>
            </form>

            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                <span className="text-muted small">{total.toLocaleString()} transmission records</span>
                <Button
                    type="button"
                    size="sm"
                    variant="outline-secondary"
                    disabled={loading}
                    onClick={refreshRows}
                >
                    Refresh
                </Button>
            </div>

            {error && <Alert variant="danger" role="alert">{error}</Alert>}
            {loading ? (
                <div className="d-flex align-items-center gap-2 py-4" role="status">
                    <Spinner animation="border" size="sm" />
                    Loading analyzer transmissions…
                </div>
            ) : error ? null : rows.length === 0 ? (
                <Alert variant="light" className="text-center border">No analyzer transmissions match these filters.</Alert>
            ) : (
                <>
                    <div className="table-responsive border rounded">
                        <table className="table table-hover align-middle mb-0">
                            <thead className="table-light">
                                <tr>
                                    <th scope="col">Received</th>
                                    <th scope="col">Ordered test</th>
                                    <th scope="col">Analyzer</th>
                                    <th scope="col">Parameter</th>
                                    <th scope="col">Transmitted value</th>
                                    <th scope="col">Manual override</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map(row => (
                                    <tr key={row.id}>
                                        <td>
                                            <div>{formatDate(row.received_at)}</div>
                                            <small className="text-muted">
                                                {row.received_by_name || `Employee #${row.received_by}`}
                                            </small>
                                        </td>
                                        <td>
                                            <div>Order #{row.ascensionid}</div>
                                            <small className="text-muted">Patient #{row.patientid} · Test #{row.testid}</small>
                                        </td>
                                        <td>{row.device}</td>
                                        <td>{row.field} <small className="text-muted">#{row.fieldid}</small></td>
                                        <td className="fw-semibold">{row.transmitted_value}</td>
                                        <td>
                                            {row.was_manually_overridden ? (
                                                <>
                                                    <span className="badge text-bg-warning">Manually overridden</span>
                                                    <div className="small mt-1">
                                                        {row.manual_override_by_name || `Employee #${row.manual_override_by}`}
                                                    </div>
                                                    <small className="text-muted">{formatDate(row.manual_override_at)}</small>
                                                </>
                                            ) : (
                                                <span className="badge text-bg-success">No manual override recorded</span>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <footer className="d-flex justify-content-between align-items-center gap-2 mt-3">
                        <span className="small text-muted">Page {page} of {pages}</span>
                        <div className="d-flex gap-2">
                            <Button
                                type="button"
                                size="sm"
                                variant="outline-secondary"
                                disabled={loading || page <= 1}
                                onClick={() => {
                                    setLoading(true);
                                    setPage(current => current - 1);
                                }}
                            >
                                Previous
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline-secondary"
                                disabled={loading || page >= pages}
                                onClick={() => {
                                    setLoading(true);
                                    setPage(current => current + 1);
                                }}
                            >
                                Next
                            </Button>
                        </div>
                    </footer>
                </>
            )}
        </main>
    );
}
