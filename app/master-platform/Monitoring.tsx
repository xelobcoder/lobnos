"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
    RiAlertLine,
    RiHistoryLine,
    RiRefreshLine,
    RiServerLine,
    RiTimeLine,
} from "@remixicon/react";
import { customFetch } from "../../components/Auth/customFetch";
import cardStyles from "../../components/analytics/patients-analytics/components/Dashboards.module.css";
import styles from "./Monitoring.module.css";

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
    eventCounts: { all: number; error: number; outage: number };
    pagination: { page: number; pageSize: number; totalEvents: number; totalPages: number };
    errorCount24h: number;
    outageCount30d: number;
};

type EventFilter = "all" | "error" | "outage";

function formatTime(value: string | null | undefined): string {
    if (!value) return "-";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "-" : date.toLocaleString();
}

function formatRelativeTime(value: string): string {
    const elapsedSeconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
    if (elapsedSeconds < 60) return "Just now";
    if (elapsedSeconds < 3600) return `${Math.floor(elapsedSeconds / 60)} min ago`;
    if (elapsedSeconds < 86400) return `${Math.floor(elapsedSeconds / 3600)} hr ago`;
    return `${Math.floor(elapsedSeconds / 86400)} days ago`;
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

function latestHeartbeat(instances: MonitoringInstance[]): MonitoringInstance | undefined {
    return instances.reduce<MonitoringInstance | undefined>((latest, instance) => {
        if (!latest || new Date(instance.last_heartbeat_at).getTime() > new Date(latest.last_heartbeat_at).getTime()) {
            return instance;
        }
        return latest;
    }, undefined);
}

export default function Monitoring() {
    const [dashboard, setDashboard] = useState<MonitoringDashboard | null>(null);
    const [filter, setFilter] = useState<EventFilter>("all");
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState("");
    const [updatedAt, setUpdatedAt] = useState<string | null>(null);
    const requestVersion = useRef(0);

    const refresh = useCallback(async () => {
        const requestId = ++requestVersion.current;
        setRefreshing(true);
        try {
            const query = new URLSearchParams({
                page: String(page),
                pageSize: String(pageSize),
                type: filter,
            });
            const response = await customFetch(`platform/monitoring?${query.toString()}`);
            if (response?.status !== "success") throw new Error(response?.message || "Monitoring data could not be loaded.");
            if (requestId !== requestVersion.current) return;
            setDashboard(response.result);
            if (response.result.pagination.page !== page) setPage(response.result.pagination.page);
            setUpdatedAt(new Date().toISOString());
            setError("");
        } catch (failure) {
            if (requestId === requestVersion.current) {
                setError(failure instanceof Error ? failure.message : "Monitoring data could not be loaded.");
            }
        } finally {
            if (requestId === requestVersion.current) {
                setRefreshing(false);
                setLoading(false);
            }
        }
    }, [filter, page, pageSize]);

    useEffect(() => {
        const initialRefresh = window.setTimeout(() => void refresh(), 0);
        const timer = window.setInterval(() => void refresh(), 30_000);
        return () => {
            window.clearTimeout(initialRefresh);
            window.clearInterval(timer);
        };
    }, [refresh]);

    const instances = dashboard?.instances ?? [];
    const events = dashboard?.events ?? [];
    const filteredEvents = events;
    const onlineInstances = instances.filter(instance => instance.status === "online").length;
    const staleInstances = instances.length - onlineInstances;
    const lastHeartbeat = latestHeartbeat(instances);
    const heartbeatAge = lastHeartbeat ? formatRelativeTime(lastHeartbeat.last_heartbeat_at) : "No heartbeat";
    const connectionState = error ? "error" : instances.length > 0 && staleInstances === 0 ? "online" : "stale";
    const connectionLabel = error
        ? "Connection issue"
        : instances.length === 0
            ? "Awaiting heartbeat"
            : staleInstances > 0
                ? `${staleInstances} server${staleInstances === 1 ? "" : "s"} stale`
                : "All servers online";

    const metrics = [
        {
            label: "Server instances online",
            value: `${onlineInstances} / ${instances.length}`,
            detail: instances.length ? "Currently reporting heartbeats" : "No server heartbeat recorded yet",
            tone: "blue",
            icon: <RiServerLine size={21} aria-hidden="true" />,
            share: instances.length ? Math.round((onlineInstances / instances.length) * 100) : 0,
        },
        {
            label: "Errors · last 24 hours",
            value: (dashboard?.errorCount24h ?? 0).toLocaleString(),
            detail: "Logged application errors",
            tone: "orange",
            icon: <RiAlertLine size={21} aria-hidden="true" />,
        },
        {
            label: "Restarts · last 30 days",
            value: (dashboard?.outageCount30d ?? 0).toLocaleString(),
            detail: "Recorded restart and outage intervals",
            tone: "violet",
            icon: <RiHistoryLine size={21} aria-hidden="true" />,
        },
        {
            label: "Latest heartbeat",
            value: heartbeatAge,
            detail: lastHeartbeat ? `${lastHeartbeat.host_name} · ${formatTime(lastHeartbeat.last_heartbeat_at)}` : "Waiting for the first heartbeat",
            tone: "green",
            icon: <RiTimeLine size={21} aria-hidden="true" />,
            isTime: true,
        },
    ] as const;

    const errorEvents = dashboard?.eventCounts.error ?? 0;
    const outageEvents = dashboard?.eventCounts.outage ?? 0;
    const pagination = dashboard?.pagination;
    const firstEvent = pagination && pagination.totalEvents > 0 ? (pagination.page - 1) * pagination.pageSize + 1 : 0;
    const lastEvent = pagination ? Math.min(pagination.page * pagination.pageSize, pagination.totalEvents) : 0;

    return (
        <section className={`${cardStyles.dashboard} ${styles.page}`} aria-labelledby="monitoring-title" aria-busy={loading}>
            <header className={cardStyles.header}>
                <div>
                    <p className={cardStyles.eyebrow}>Platform / Operations</p>
                    <h1 id="monitoring-title">Server monitoring</h1>
                    <p className={cardStyles.subtitle}>Review server health, application errors, and restart history.</p>
                </div>
                <div className={styles.headerActions}>
                    <div className={`${cardStyles.headerBadge} ${styles.headerBadge}`} data-state={connectionState}>
                        <span className={`${cardStyles.statusDot} ${styles.statusDot}`} aria-hidden="true" />
                        {connectionLabel}
                    </div>
                    <div className={styles.updatedAt}>
                        {updatedAt ? `Updated ${formatTime(updatedAt)}` : "Auto-refreshes every 30 seconds"}
                    </div>
                    <button className={`${cardStyles.retryButton} ${styles.refreshButton}`} type="button" onClick={() => void refresh()} disabled={refreshing}>
                        <RiRefreshLine className={refreshing ? styles.spinning : undefined} size={17} aria-hidden="true" />
                        {refreshing ? "Refreshing" : "Refresh"}
                    </button>
                </div>
            </header>

            {error && dashboard && <div className={styles.inlineError} role="alert">{error} Showing the last loaded data.</div>}

            {loading && !dashboard ? (
                <div className={cardStyles.grid} aria-label="Loading server metrics" aria-busy="true">
                    {[0, 1, 2, 3].map(item => (
                        <div className={cardStyles.skeletonCard} key={item}>
                            <div className={cardStyles.skeletonTop} />
                            <div className={cardStyles.skeletonValue} />
                            <div className={cardStyles.skeletonBottom} />
                        </div>
                    ))}
                </div>
            ) : error && !dashboard ? (
                <div className={cardStyles.stateCard} role="alert">
                    <span className={cardStyles.stateIcon}><RiAlertLine size={24} aria-hidden="true" /></span>
                    <div className={cardStyles.stateCopy}>
                        <h2>Monitoring data unavailable</h2>
                        <p>{error}</p>
                    </div>
                    <button className={cardStyles.retryButton} type="button" onClick={() => void refresh()} disabled={refreshing}>
                        <RiRefreshLine className={refreshing ? styles.spinning : undefined} size={17} aria-hidden="true" />
                        Try again
                    </button>
                </div>
            ) : dashboard && (
                <>
                    <div className={cardStyles.grid} aria-label="Server monitoring metrics">
                        {metrics.map(metric => (
                            <article className={cardStyles.metricCard} data-tone={metric.tone} key={metric.label}>
                                <div className={cardStyles.metricTop}>
                                    <span className={cardStyles.metricIcon}>{metric.icon}</span>
                                    <span className={cardStyles.metricLabel}>{metric.label}</span>
                                </div>
                                <div className={`${cardStyles.metricValue} ${"isTime" in metric && metric.isTime ? styles.timeValue : ""}`}>
                                    {metric.value}
                                </div>
                                <div className={cardStyles.metricDetail}>{metric.detail}</div>
                                {"share" in metric && (
                                    <div
                                        className={cardStyles.progressTrack}
                                        role="progressbar"
                                        aria-label="Online server instances"
                                        aria-valuemin={0}
                                        aria-valuemax={100}
                                        aria-valuenow={metric.share}
                                    >
                                        <span style={{ width: `${metric.share}%` }} />
                                    </div>
                                )}
                            </article>
                        ))}
                    </div>

                    <section className={styles.panel} aria-labelledby="instances-title">
                        <div className={styles.panelHeader}>
                            <div>
                                <h2 id="instances-title">Server instances</h2>
                                <p>Heartbeat status and process details for registered servers.</p>
                            </div>
                            <span className={styles.panelCount}>{instances.length} {instances.length === 1 ? "instance" : "instances"}</span>
                        </div>
                        {instances.length === 0 ? (
                            <div className={styles.emptyState}>
                                <RiServerLine size={25} aria-hidden="true" />
                                <strong>No server instances yet</strong>
                                <span>Instance details appear after a server sends its first heartbeat.</span>
                            </div>
                        ) : (
                            <div className={styles.tableWrap}>
                                <table className={styles.table}>
                                    <thead>
                                        <tr><th>Server</th><th>Process</th><th>Status</th><th>Last heartbeat</th><th>Started</th></tr>
                                    </thead>
                                    <tbody>
                                        {instances.map(instance => (
                                            <tr key={instance.instance_id}>
                                                <th scope="row">
                                                    <span className={styles.serverName}>{instance.host_name}</span>
                                                    <span className={styles.serverId}>{instance.instance_id}</span>
                                                </th>
                                                <td>{instance.process_id}</td>
                                                <td>
                                                    <span className={styles.statusBadge} data-status={instance.status}>
                                                        <span aria-hidden="true" />
                                                        {instance.status}
                                                    </span>
                                                </td>
                                                <td>{formatTime(instance.last_heartbeat_at)}</td>
                                                <td>{formatTime(instance.started_at)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </section>

                    <section className={styles.panel} aria-labelledby="events-title">
                        <div className={styles.panelHeader}>
                            <div>
                                <h2 id="events-title">Recent events</h2>
                                <p>Latest logged errors and restart intervals, newest first.</p>
                            </div>
                            <div className={styles.filters} role="group" aria-label="Filter monitoring events">
                                {([
                                    ["all", "All", dashboard?.eventCounts.all ?? 0],
                                    ["error", "Errors", errorEvents],
                                    ["outage", "Restarts", outageEvents],
                                ] as const).map(([value, label, count]) => (
                                    <button
                                        className={styles.filterButton}
                                        type="button"
                                        key={value}
                                        aria-pressed={filter === value}
                                        onClick={() => {
                                            setFilter(value);
                                            setPage(1);
                                        }}
                                    >
                                        {label}<span>{count}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                        {filteredEvents.length === 0 ? (
                            <div className={styles.emptyState}>
                                <RiHistoryLine size={25} aria-hidden="true" />
                                <strong>No matching events</strong>
                                <span>{filter === "all" ? "Errors and restarts will appear here when recorded." : `No ${filter === "error" ? "errors" : "restarts"} in the recent event list.`}</span>
                            </div>
                        ) : (
                            <div className={styles.tableWrap}>
                                <table className={styles.table}>
                                    <thead>
                                        <tr><th>Event</th><th>Server</th><th>Recorded</th><th>Interval</th><th>Duration</th><th>Code / details</th></tr>
                                    </thead>
                                    <tbody>
                                        {filteredEvents.map(item => (
                                            <tr key={item.id}>
                                                <td>
                                                    <span className={styles.eventBadge} data-type={item.event_type}>
                                                        {item.event_type === "outage" ? "Restart" : "Error"}
                                                    </span>
                                                    <span className={styles.severity}>{item.severity}</span>
                                                </td>
                                                <td>{item.instance_id}</td>
                                                <td>{formatTime(item.created_at)}</td>
                                                <td>{item.event_type === "outage" ? `${formatTime(item.event_start)} - ${formatTime(item.event_end)}` : "-"}</td>
                                                <td>{formatDuration(item.duration_seconds)}</td>
                                                <td className={styles.eventDetails}>
                                                    {item.error_code && <code>{item.error_code}</code>}
                                                    {item.summary}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                        {pagination && pagination.totalEvents > 0 && (
                            <nav className={styles.paginationBar} aria-label="Recent event pages">
                                <span className={styles.paginationInfo}>Showing {firstEvent}-{lastEvent} of {pagination.totalEvents.toLocaleString()} events</span>
                                <div className={styles.paginationActions}>
                                    <label className={styles.pageSize}>
                                        <span>Rows</span>
                                        <select
                                            value={pageSize}
                                            onChange={event => {
                                                setPageSize(Number(event.target.value));
                                                setPage(1);
                                            }}
                                            aria-label="Events per page"
                                        >
                                            <option value={10}>10</option>
                                            <option value={20}>20</option>
                                            <option value={50}>50</option>
                                        </select>
                                    </label>
                                    <button
                                        className={styles.pageButton}
                                        type="button"
                                        onClick={() => setPage(current => Math.max(1, current - 1))}
                                        disabled={pagination.page <= 1 || refreshing}
                                    >
                                        Previous
                                    </button>
                                    <span className={styles.pageIndicator}>Page {pagination.page} of {pagination.totalPages}</span>
                                    <button
                                        className={styles.pageButton}
                                        type="button"
                                        onClick={() => setPage(current => Math.min(pagination.totalPages, current + 1))}
                                        disabled={pagination.page >= pagination.totalPages || refreshing}
                                    >
                                        Next
                                    </button>
                                </div>
                            </nav>
                        )}
                    </section>

                    <p className={styles.footerNote}>Refreshes automatically every 30 seconds. Restart intervals are estimated from the last heartbeat.</p>
                </>
            )}
        </section>
    );
}
