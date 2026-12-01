"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { customFetch } from "../../components/Auth/customFetch";

type MonitoringInstance = {
    instance_id: string;
    host_name: string;
    service_name: string;
    process_id: number;
    started_at: string;
    last_heartbeat_at: string;
    status: "online" | "stale";
};

type MonitoringEvent = {
    id: number;
    instance_id: string;
    event_type: "error" | "outage";
    severity: string;
    error_code: string | null;
    summary: string;
    event_start: string | null;
    event_end: string | null;
    duration_seconds: number | null;
    created_at: string;
};

type MonitoringDashboard = {
    instances: MonitoringInstance[];
    events: MonitoringEvent[];
    errorCount24h: number;
    outageCount30d: number;
};

function formatTime(value: string | null | undefined): string {
    if (!value) return "-";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "-" : date.toLocaleString();
}

function formatDuration(seconds: number | null): string {
    if (seconds === null) return "-";
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    if (minutes < 60) return `${minutes}m ${remainingSeconds}s`;
    const hours = Math.floor(minutes / 60);
    return `${hours}h ${minutes % 60}m`;
}

export default function Monitoring() {
    const [dashboard, setDashboard] = useState<MonitoringDashboard | null>(null);
    const [filter, setFilter] = useState<"all" | "error" | "outage">("all");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [updatedAt, setUpdatedAt] = useState<string | null>(null);
    const requestInFlight = useRef(false);

    const refresh = useCallback(async () => {
        if (requestInFlight.current) return;
        requestInFlight.current = true;
        try {
            const response = await customFetch("platform/monitoring?limit=100");
            if (response?.status !== "success") throw new Error(response?.message || "Monitoring data could not be loaded.");
            setDashboard(response.result);
            setUpdatedAt(new Date().toISOString());
            setError("");
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : "Monitoring data could not be loaded.");
        } finally {
            requestInFlight.current = false;
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void refresh();
        const timer = window.setInterval(() => void refresh(), 30_000);
        return () => window.clearInterval(timer);
    }, [refresh]);

    const events = (dashboard?.events || []).filter(item => filter === "all" || item.event_type === filter);
    const onlineInstances = dashboard?.instances.filter(instance => instance.status === "online").length || 0;

    return <section className="p-3" aria-busy={loading}>
        <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
            <div>
                <h1 className="h4 mb-1">Server monitoring</h1>
                <p className="text-muted mb-0">Server errors and availability intervals reported by PLS servers.</p>
            </div>
            <div className="d-flex align-items-center gap-2">
                {updatedAt && <small className="text-muted">Updated {formatTime(updatedAt)}</small>}
                <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => void refresh()} disabled={loading}>
                    Refresh
                </button>
            </div>
        </div>

        {error && <p className="alert alert-danger" role="alert">{error}</p>}
        {!dashboard && loading && <p role="status">Loading monitoring data...</p>}
        {dashboard && <>
            <div className="row g-3 mb-4">
                <div className="col-sm-6 col-xl-3">
                    <div className="card h-100"><div className="card-body">
                        <div className="text-muted small">Server instances online</div>
                        <div className="fs-4 fw-semibold">{onlineInstances} / {dashboard.instances.length}</div>
                    </div></div>
                </div>
                <div className="col-sm-6 col-xl-3">
                    <div className="card h-100"><div className="card-body">
                        <div className="text-muted small">Errors in the last 24 hours</div>
                        <div className="fs-4 fw-semibold">{dashboard.errorCount24h}</div>
                    </div></div>
                </div>
                <div className="col-sm-6 col-xl-3">
                    <div className="card h-100"><div className="card-body">
                        <div className="text-muted small">Outages in the last 30 days</div>
                        <div className="fs-4 fw-semibold">{dashboard.outageCount30d}</div>
                    </div></div>
                </div>
                <div className="col-sm-6 col-xl-3">
                    <div className="card h-100"><div className="card-body">
                        <div className="text-muted small">Latest heartbeat</div>
                        <div className="fw-semibold">{formatTime(dashboard.instances[0]?.last_heartbeat_at)}</div>
                    </div></div>
                </div>
            </div>

            <h2 className="h5">Server instances</h2>
            {dashboard.instances.length === 0 ? <p className="text-muted">No server heartbeat has been recorded yet.</p>
                : <div className="table-responsive mb-4">
                    <table className="table table-sm align-middle">
                        <thead><tr><th>Server</th><th>Service</th><th>Process</th><th>Status</th><th>Last heartbeat</th><th>Started</th></tr></thead>
                        <tbody>{dashboard.instances.map(instance => <tr key={instance.instance_id}>
                            <th scope="row">{instance.host_name}</th>
                            <td>{instance.service_name}</td>
                            <td>{instance.process_id}</td>
                            <td><span className={`badge ${instance.status === "online" ? "text-bg-success" : "text-bg-danger"}`}>{instance.status}</span></td>
                            <td>{formatTime(instance.last_heartbeat_at)}</td>
                            <td>{formatTime(instance.started_at)}</td>
                        </tr>)}</tbody>
                    </table>
                </div>}

            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                <h2 className="h5 mb-0">Recent events</h2>
                <label className="d-flex align-items-center gap-2">
                    <span className="small">Show</span>
                    <select className="form-select form-select-sm w-auto" value={filter} onChange={event => setFilter(event.target.value as typeof filter)}>
                        <option value="all">Errors and outages</option>
                        <option value="error">Errors</option>
                        <option value="outage">Outages</option>
                    </select>
                </label>
            </div>
            {events.length === 0 ? <p className="text-muted">No matching events are recorded.</p>
                : <div className="table-responsive">
                    <table className="table table-sm align-middle">
                        <thead><tr><th>Type</th><th>Server</th><th>Recorded</th><th>Outage interval</th><th>Duration</th><th>Code</th><th>Details</th></tr></thead>
                        <tbody>{events.map(item => <tr key={item.id}>
                            <td><span className={`badge ${item.event_type === "outage" ? "text-bg-danger" : "text-bg-warning"}`}>{item.event_type}</span></td>
                            <td>{item.instance_id}</td>
                            <td>{formatTime(item.created_at)}</td>
                            <td>{item.event_type === "outage" ? `${formatTime(item.event_start)} - ${formatTime(item.event_end)}` : "-"}</td>
                            <td>{formatDuration(item.duration_seconds)}</td>
                            <td><code>{item.error_code || "-"}</code></td>
                            <td className="text-break">{item.summary}</td>
                        </tr>)}</tbody>
                    </table>
                </div>}
            <p className="small text-muted mb-0">The dashboard refreshes every 30 seconds. Outage intervals are estimated from the last heartbeat and recorded when the server restarts.</p>
        </>}
    </section>;
}
