"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { customFetch, currencyFormatter } from "../../../../components/Auth/customFetch";
import { useApplication } from "../../../../components/Auth/useApplicationContext";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, LineChart, Line, AreaChart, Area } from "recharts";
import { RiBarChartBoxLine, RiLineChartLine, RiBubbleChartLine, RiLoader4Line, RiErrorWarningLine, RiInbox2Line, RiCalendarEventLine, RiRefreshLine } from "@remixicon/react";
import DateFilterReusable from "../../../../components/operations/Laboratory/ResuableFilter/DateFilterReusable";

const COLOR_ACCENT = 'oklch(0.646 0.222 41.116)';
const COLOR_BORDER = 'var(--bs-border-color)';
const COLOR_TEXT_MUTED = 'var(--bs-secondary-color)';
const COLOR_TOOLTIP_BG = 'var(--bs-body-bg)';
const COLOR_TOOLTIP_FG = 'var(--bs-body-color)';

const formatExpenseCategory = (category: string) =>
    (category || "Uncategorized").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().toUpperCase();

interface TopExpenseCategory {
    category_name: string;
    expenses_paid: string;
    expense_count: number;
    avg_amount: string;
}

export default function TopExpenseCategories() {
    const application = useApplication();
    const activeBranchid = Number(application?.branchid) || null;
    const user = application?.user;
    const [data, setData] = useState<TopExpenseCategory[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [branchid, setBranchid] = useState<number | null>(activeBranchid);
    const [startDate, setStartDate] = useState<string>(() => {
        const now = new Date();
        return new Date(now.getFullYear(), 0, 1).toISOString().slice(0, 10);
    });
    const [endDate, setEndDate] = useState<string>(() => {
        const now = new Date();
        return new Date(now.getFullYear(), 11, 31).toISOString().slice(0, 10);
    });
    const [branches, setBranches] = useState<any[]>([]);
    const [chartType, setChartType] = useState<"line" | "bar" | "area">("line");
    const [dateFilter, setDateFilter] = useState<string>("This Year");
    const [searchTerm, setSearchTerm] = useState("");
    const [showAll, setShowAll] = useState(false);
    const latestRequest = useRef(0);

    const fetchData = useCallback(async (filters: { branchid: number | null; startDate: string; endDate: string; search: string }) => {
        if (!filters.branchid) return;
        const requestId = ++latestRequest.current;
        setLoading(true);
        setError(null);
        try {
            const params = new URLSearchParams({
                branchid: String(filters.branchid),
                startDate: filters.startDate,
                endDate: filters.endDate,
            });
            if (filters.search) params.set("search", filters.search);
            const endpoint = `expenses/analytics/top-categories?${params}`;
            const response = await customFetch(endpoint);
            if (requestId !== latestRequest.current) return;
            if (response && response.status === "success" && Array.isArray(response.data)) {
                setData(response.data);
            } else {
                setError("Invalid data format received");
            }
        } catch (err: any) {
            if (requestId === latestRequest.current) {
                setError(err.message || "Failed to fetch data");
            }
        } finally {
            if (requestId === latestRequest.current) setLoading(false);
        }
    }, []);

    const handleResetFilters = () => {
        const currentYear = new Date().getFullYear();
        const nextStartDate = `${currentYear}-01-01`;
        const nextEndDate = `${currentYear}-12-31`;
        const nextBranchId = branches[0]?.branchid ?? null;
        setStartDate(nextStartDate);
        setEndDate(nextEndDate);
        setDateFilter("This Year");
        setBranchid(nextBranchId);
        setSearchTerm("");
        setShowAll(false);
        if (nextBranchId) {
            void fetchData({ branchid: nextBranchId, startDate: nextStartDate, endDate: nextEndDate, search: "" });
        }
    };

    const handleDateRangeChange = (newStartDate: string, newEndDate: string) => {
        setStartDate(newStartDate);
        setEndDate(newEndDate);
    };

    useEffect(() => {
        let active = true;
        customFetch("branches")
            .then((response) => {
                if (!active) return;
                if (!response || !Array.isArray(response.result)) {
                    setError("Branches could not be loaded");
                    return;
                }
                setBranches(response.result);
                if (response.result.length > 0) {
                    setBranchid(Number(activeBranchid ?? response.result[0].branchid));
                }
            })
            .catch((err: Error) => {
                if (active) setError(err.message || "Failed to load branches");
            });
        return () => { active = false; };
    }, [activeBranchid]);

    const initialRequestStarted = useRef(false);
    useEffect(() => {
        if (!branchid || initialRequestStarted.current) return;
        initialRequestStarted.current = true;
        void fetchData({ branchid, startDate, endDate, search: "" });
    }, [branchid, endDate, fetchData, startDate]);

    const lastApplicationBranch = useRef(activeBranchid);
    useEffect(() => {
        if (!activeBranchid || lastApplicationBranch.current === activeBranchid) return;
        lastApplicationBranch.current = activeBranchid;
        setBranchid(activeBranchid);
        void fetchData({ branchid: activeBranchid, startDate, endDate, search: searchTerm.trim() });
    }, [activeBranchid, endDate, fetchData, searchTerm, startDate]);

    const chartData = data.map(item => ({
        ...item,
        total_amount: parseFloat(item.expenses_paid),
        average_amount: parseFloat(item.avg_amount),
        category_name: formatExpenseCategory(item.category_name)
    }));

    const displayedChartData = showAll ? chartData : chartData.slice(0, 10);
    const totalAmountSum = chartData.reduce((sum, entry) => sum + entry.total_amount, 0);
    const totalExpenseCount = chartData.reduce((sum, entry) => sum + entry.expense_count, 0);

    const renderChart = (): React.ReactElement<any> => {
        const commonProps = {
            data: displayedChartData,
            margin: { top: 5, right: 5, left: 20, bottom: 45 },
        };

        const xAxisProps = {
            dataKey: "category_name",
            tickFormatter: (value: string) => value.length > 15 ? `${value.substring(0, 15)}...` : value,
            angle: -45,
            textAnchor: "end" as const,
            height: 60,
            interval: "preserveStartEnd" as const,
            tick: { fontSize: 11, fill: COLOR_TEXT_MUTED },
            axisLine: { stroke: COLOR_BORDER },
            tickLine: { stroke: COLOR_BORDER },
        };

        const yAxisProps = {
            tickFormatter: (value: number) => currencyFormatter.format(value),
            tick: { fontSize: 11, fill: COLOR_TEXT_MUTED },
            axisLine: false,
            tickLine: false,
            width: 95,
        };

        const legendProps = {
            verticalAlign: "top" as const,
            align: "right" as const,
            iconType: "circle" as const,
            iconSize: 8,
            wrapperStyle: { fontSize: '13px', color: 'var(--bs-body-color)', paddingBottom: '15px' }
        };

        if (chartType === "bar") {
            return (
                <BarChart {...commonProps}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--bs-border-color-translucent)" vertical={false} />
                    <XAxis {...xAxisProps} />
                    <YAxis {...yAxisProps} />
                    <Tooltip content={<CustomTooltip />} cursor={{ fill: 'var(--bs-tertiary-bg)' }} />
                    <Legend {...legendProps} />
                    <Bar dataKey="total_amount" name="Expenses Paid" fill={COLOR_ACCENT} radius={[4, 4, 0, 0]} maxBarSize={30} />
                </BarChart>
            );
        }

        if (chartType === "line") {
            return (
                <LineChart {...commonProps}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--bs-border-color-translucent)" vertical={false} />
                    <XAxis {...xAxisProps} />
                    <YAxis {...yAxisProps} />
                    <Tooltip content={<CustomTooltip />} cursor={{ fill: 'var(--bs-tertiary-bg)' }} />
                    <Legend {...legendProps} />
                    <Line type="monotone" dataKey="total_amount" name="Expenses Paid" stroke={COLOR_ACCENT} strokeWidth={2} dot={{ r: 3, strokeWidth: 1, fill: COLOR_ACCENT }} activeDot={{ r: 6, strokeWidth: 1.5, fill: COLOR_ACCENT, stroke: COLOR_TOOLTIP_BG }} />
                </LineChart>
            );
        }

        if (chartType === "area") {
            return (
                <AreaChart {...commonProps}>
                    <defs>
                        <linearGradient id="colorTotalSpentFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={COLOR_ACCENT} stopOpacity={0.5} />
                            <stop offset="95%" stopColor={COLOR_ACCENT} stopOpacity={0.05} />
                        </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--bs-border-color-translucent)" vertical={false} />
                    <XAxis {...xAxisProps} />
                    <YAxis {...yAxisProps} />
                    <Tooltip content={<CustomTooltip />} cursor={{ fill: 'var(--bs-tertiary-bg)' }} />
                    <Legend {...legendProps} />
                    <Area
                        type="monotone"
                        dataKey="total_amount"
                        name="Expenses Paid"
                        stroke={COLOR_ACCENT}
                        fill="url(#colorTotalSpentFill)"
                        strokeWidth={2}
                        dot={{ r: 3, strokeWidth: 1, fill: COLOR_ACCENT }}
                        activeDot={{ r: 6, strokeWidth: 1.5, fill: COLOR_ACCENT, stroke: COLOR_TOOLTIP_BG }}
                    />
                </AreaChart>
            );
        }

        // Default fallback to bar chart
        return (
            <BarChart {...commonProps}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--bs-border-color-translucent)" vertical={false} />
                <XAxis {...xAxisProps} />
                <YAxis {...yAxisProps} />
                <Tooltip content={<CustomTooltip />} cursor={{ fill: 'var(--bs-tertiary-bg)' }} />
                <Legend {...legendProps} />
                <Bar dataKey="total_amount" name="Expenses Paid" fill={COLOR_ACCENT} radius={[4, 4, 0, 0]} maxBarSize={30} />
            </BarChart>
        );
    };

    const viewButtons = [
        { type: "line" as const, icon: RiLineChartLine, label: "Line" },
        { type: "bar" as const, icon: RiBarChartBoxLine, label: "Bar" },
        { type: "area" as const, icon: RiBubbleChartLine, label: "Area" },
    ];

    const CustomTooltip = ({ active, payload }: any) => {
        if (active && payload && payload.length) {
            const entry = payload[0].payload;
            return (
                <div
                    className="rounded-lg border p-2 shadow-sm"
                    style={{
                        backgroundColor: 'var(--bs-body-bg)',
                        borderColor: COLOR_BORDER,
                        minWidth: '180px',
                        fontSize: '0.85rem',
                        color: 'var(--bs-body-color)'
                    }}
                >
                    <div className="mb-1">
                        <span className="text-xs fw-medium" style={{ color: COLOR_TEXT_MUTED }}>Category</span>
                        <span className="fw-bold d-block">{entry.category_name}</span>
                    </div>
                    <div className="mb-1">
                        <span className="text-xs fw-medium" style={{ color: COLOR_TEXT_MUTED }}>Expenses Paid</span>
                        <span className="fw-bold d-block" style={{ color: COLOR_ACCENT }}>{currencyFormatter.format(entry.total_amount)}</span>
                    </div>
                    <div className="mb-1">
                        <span className="text-xs fw-medium" style={{ color: COLOR_TEXT_MUTED }}>Expense Count</span>
                        <span className="fw-bold d-block">{entry.expense_count}</span>
                    </div>
                    <div>
                        <span className="text-xs fw-medium" style={{ color: COLOR_TEXT_MUTED }}>Average</span>
                        <span className="fw-bold d-block">{currencyFormatter.format(entry.average_amount)}</span>
                    </div>
                </div>
            );
        }
        return null;
    };

    return (
        <div className="card" style={{ borderRadius: '0.75rem', borderColor: COLOR_BORDER }}>
            <div className="card-header py-3 px-4" style={{ backgroundColor: 'var(--bs-tertiary-bg)', borderColor: COLOR_BORDER }}>
                <div>
                    <h2 className="fs-6 fw-semibold text-body-emphasis mb-1 d-flex align-items-center">
                        <RiBarChartBoxLine size={22} style={{ color: COLOR_ACCENT }} className="me-2 flex-shrink-0" />
                        Expense Categories
                    </h2>
                    <p className="small text-muted mb-0">Review paid expenses by category, branch, and reporting period.</p>
                </div>
                <div className="row g-3 align-items-end mt-1">
                    <div className="col-12 col-md-6 col-xl-3">
                        <input
                            id="expense-category-search"
                            type="search"
                            className="form-control"
                            aria-label="Search category"
                            value={searchTerm}
                            onChange={event => setSearchTerm(event.target.value)}
                            placeholder="Search category"
                            aria-describedby="expense-category-search-help"
                            maxLength={100}
                        />
                        <div id="expense-category-search-help" className="visually-hidden">Search is applied on the server.</div>
                    </div>
                    <div className="col-12 col-sm-6 col-xl-2">
                        <label htmlFor="expense-category-branch" className="form-label small fw-semibold mb-1">Branch</label>
                        <select
                            id="expense-category-branch"
                            className="form-select"
                            value={branchid ?? ''}
                            onChange={event => setBranchid(Number(event.target.value))}
                            disabled={branches.length === 0}
                        >
                            {branches.map(branch => (
                                <option key={branch.branchid} value={branch.branchid}>{branch.name}</option>
                            ))}
                        </select>
                    </div>
                    <div className="col-12 col-sm-6 col-xl-4">
                        <label htmlFor="expense-category-period" className="form-label small fw-semibold mb-1">Reporting period</label>
                        <DateFilterReusable
                            id="expense-category-period"
                            value={dateFilter}
                            onChange={setDateFilter}
                            onDateRangeChange={handleDateRangeChange}
                            label="Reporting period"
                            className="w-100"
                        />
                    </div>
                    <div className="col-12 col-sm-6 col-xl-3">
                        <div className="d-flex gap-2">
                            <button
                                onClick={() => void fetchData({ branchid, startDate, endDate, search: searchTerm.trim() })}
                                className="btn btn-primary flex-grow-1"
                                type="button"
                                disabled={!branchid || loading}
                            >
                                {loading ? "Applying..." : "Apply filters"}
                            </button>
                            <button
                                onClick={handleResetFilters}
                                className="btn btn-outline-secondary d-flex align-items-center justify-content-center"
                                type="button"
                                aria-label="Reset filters"
                            >
                                <RiRefreshLine size={16} className="me-1" /> Reset
                            </button>
                        </div>
                    </div>
                </div>
                <div className="d-flex flex-column flex-xl-row justify-content-between align-items-xl-center gap-3 mt-4 pt-3 border-top" style={{ borderColor: COLOR_BORDER }}>
                    <p className="small text-muted mb-0" aria-live="polite">
                        {loading ? "Updating results..." : `${chartData.length} ${chartData.length === 1 ? "category" : "categories"} in results`}
                    </p>
                    <div className="d-flex flex-wrap align-items-center gap-3">
                        <div className="btn-group btn-group-sm" role="group" aria-label="Category result limit">
                            <button type="button" className={`btn ${showAll ? 'btn-outline-secondary' : 'btn-primary'}`} onClick={() => setShowAll(false)}>Top 10</button>
                            <button type="button" className={`btn ${showAll ? 'btn-primary' : 'btn-outline-secondary'}`} onClick={() => setShowAll(true)}>See all</button>
                        </div>
                        <div className="btn-group btn-group-sm" role="group" aria-label="Chart type">
                            {viewButtons.map(btn => (
                                <button
                                    key={btn.type}
                                    type="button"
                                    className={`btn ${chartType === btn.type ? 'btn-primary active' : 'btn-outline-secondary'}`}
                                    onClick={() => setChartType(btn.type)}
                                    style={chartType === btn.type ? { backgroundColor: COLOR_ACCENT, borderColor: COLOR_ACCENT } : {}}
                                >
                                    <btn.icon size={16} className="me-1 align-text-bottom" /> {btn.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
            <div className="card-body p-3 p-md-4">
                {loading ? (
                    <div className="d-flex flex-column justify-content-center align-items-center" style={{ minHeight: '350px' }}>
                        <RiLoader4Line size={48} className="animate-spin mb-3" style={{ color: COLOR_ACCENT }} />
                        <p className="text-muted" style={{ color: COLOR_TEXT_MUTED }}>Loading data...</p>
                    </div>
                ) : error ? (
                    <div className="d-flex flex-column justify-content-center align-items-center text-center" style={{ minHeight: '350px' }}>
                        <RiErrorWarningLine size={48} className="mb-3 text-danger" />
                        <h5 className="fw-medium mb-1">Error Loading Data</h5>
                        <p className="text-muted px-3" style={{ color: COLOR_TEXT_MUTED }}>{error}</p>
                    </div>
                ) : chartData.length === 0 ? (
                    <div className="d-flex flex-column justify-content-center align-items-center text-center" style={{ minHeight: '350px' }}>
                        <RiInbox2Line size={48} className="mb-3 text-muted" style={{ color: COLOR_TEXT_MUTED }} />
                        <h5 className="fw-medium mb-1">No Data Available</h5>
                        <p className="text-muted px-3" style={{ color: COLOR_TEXT_MUTED }}>
                            No expense category data matches the selected period, branch, or search.
                        </p>
                    </div>
                ) : (
                    <div style={{ width: "100%", height: 350 }}>
                        <ResponsiveContainer>
                            {renderChart()}
                        </ResponsiveContainer>
                    </div>
                )}
            </div>
            {chartData.length > 0 && (
                <div className="card-footer bg-body-tertiary p-3 p-md-4" style={{ borderTop: `1px solid ${COLOR_BORDER}` }}>
                    <div className="print-date-range" style={{ display: 'none' }}>
                        Top Expense Categories Report Period: {new Date(startDate).toLocaleDateString()} - {new Date(endDate).toLocaleDateString()}
                    </div>
                    <div className="d-flex justify-content-between mb-2">
                        <h4 className="fs-6 fw-medium mb-3">
                            {showAll ? 'All Expense Categories' : 'Top 10 Expense Categories'}
                        </h4>
                        <button className="btn btn-sm btn-outline-primary" onClick={() => window.print()}>
                            Print
                        </button>
                    </div>
                    <div className="table-responsive">
                        <table className="table table-sm table-hover table-striped small printable-table-with-borders">
                            <thead className="sticky-top bg-body-tertiary">
                                <tr>
                                    <th scope="col" className="py-2 text-start">Category</th>
                                    <th scope="col" className="py-2 text-start">Expenses Paid</th>
                                    <th scope="col" className="py-2 text-start">Expense Count</th>
                                    <th scope="col" className="py-2 text-start">Average</th>
                                </tr>
                            </thead>
                            <tbody>
                                {displayedChartData.map((entry, idx) => (
                                    <tr key={idx}>
                                        <td className="py-2 text-start">{entry.category_name}</td>
                                        <td className="py-2 text-start fw-medium">{currencyFormatter.format(entry.total_amount)}</td>
                                        <td className="py-2 text-start">{entry.expense_count}</td>
                                        <td className="py-2 text-start">{currencyFormatter.format(entry.average_amount)}</td>
                                    </tr>
                                ))}
                            </tbody>
                            <tfoot>
                                <tr className="fw-bold border-top">
                                    <td className="py-2 text-start">Total across matching categories</td>
                                    <td className="py-2 text-start">{currencyFormatter.format(totalAmountSum)}</td>
                                    <td className="py-2 text-start">{totalExpenseCount}</td>
                                    <td className="py-2 text-start">-</td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                </div>
            )}
            <style jsx global>{`
                .animate-spin {
                    animation: spin 1s linear infinite;
                }
                @keyframes spin {
                    from { transform: rotate(0deg); }
                    to { transform: rotate(360deg); }
                }
                .table-responsive thead.sticky-top th {
                    border-bottom: 2px solid var(--bs-border-color); 
                }
                .table-responsive thead th {
                    font-weight: bold !important;
                    color: #000 !important;
                }
                @media print {
                    .printable-table-with-borders tbody tr {
                        border: none !important;
                        border-bottom: 2px solid #000 !important;
                    }
                    .printable-table-with-borders tbody tr:nth-child(odd) {
                        background-color: #f8f9fa !important;
                    }
                    .printable-table-with-borders th,
                    .printable-table-with-borders td {
                        padding: 0.25rem 0.5rem !important;
                    }
                }
            `}</style>
        </div>
    );
}
