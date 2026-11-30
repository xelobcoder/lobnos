"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { customFetch } from "../../../../components/Auth/customFetch";
import { useApplication } from "../../../../components/Auth/useApplicationContext";
import { RiBarChartBoxLine, RiErrorWarningLine, RiLoader4Line, RiRefreshLine } from "@remixicon/react";

type SpendRow = {
    category_id: number | null;
    category_name: string;
    currency: string;
    item_name?: string;
    current_paid: number | string;
    previous_paid: number | string;
    current_expense_count: number | string;
    previous_expense_count: number | string;
};

type ItemPagination = {
    totalItems: number;
    page: number;
    pageSize: number;
    totalPages: number;
};

function localDate(date: Date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function defaultPeriods() {
    const now = new Date();
    return {
        currentStart: localDate(new Date(now.getFullYear(), now.getMonth(), 1)),
        currentEnd: localDate(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
        previousStart: localDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
        previousEnd: localDate(new Date(now.getFullYear(), now.getMonth(), 0)),
    };
}

function amount(value: number | string) {
    return Number(value) || 0;
}

const currencyFormatters = new Map<string, Intl.NumberFormat>();

function formatCurrency(value: number | string, currency: string) {
    const code = String(currency || "GHS").toUpperCase();
    try {
        let formatter = currencyFormatters.get(code);
        if (!formatter) {
            formatter = new Intl.NumberFormat("en-GH", {
                style: "currency",
                currency: code,
                currencyDisplay: "code",
            });
            currencyFormatters.set(code, formatter);
        }
        return formatter.format(amount(value));
    } catch {
        return `${code} ${amount(value).toFixed(2)}`;
    }
}

function comparison(currentValue: number | string, previousValue: number | string) {
    const current = amount(currentValue);
    const previous = amount(previousValue);
    const difference = current - previous;
    const percent = previous === 0 ? (current === 0 ? "0%" : "New") : `${((difference / previous) * 100).toFixed(1)}%`;
    const tone = difference > 0 ? "text-danger" : difference < 0 ? "text-success" : "text-muted";

    return { difference, percent, tone };
}

function SpendTable({ rows, itemRows = false }: { rows: SpendRow[]; itemRows?: boolean }) {
    if (!rows.length) return <p className="text-muted mb-0">No paid expenses were recorded in these periods.</p>;

    return (
        <div className="table-responsive">
            <table className="table table-hover align-middle">
                <thead>
                    <tr>
                        <th scope="col">{itemRows ? "Item" : "Category"}</th>
                        <th scope="col" className="text-end">Current paid</th>
                        <th scope="col" className="text-end">Previous paid</th>
                        <th scope="col" className="text-end">Change</th>
                        <th scope="col" className="text-end">Expenses (current / previous)</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => {
                        const delta = comparison(row.current_paid, row.previous_paid);
                        const key = itemRows
                            ? `${row.category_id ?? "none"}:${row.item_name}:${row.currency}`
                            : `${row.category_id ?? "none"}:${row.category_name}:${row.currency}`;

                        return (
                            <tr key={key}>
                                <th scope="row">{itemRows ? row.item_name : row.category_name}</th>
                                <td className="text-end">{formatCurrency(row.current_paid, row.currency)}</td>
                                <td className="text-end">{formatCurrency(row.previous_paid, row.currency)}</td>
                                <td className={`text-end ${delta.tone}`}>
                                    {delta.difference > 0 ? "+" : ""}{formatCurrency(delta.difference, row.currency)} ({delta.percent})
                                </td>
                                <td className="text-end">{amount(row.current_expense_count)} / {amount(row.previous_expense_count)}</td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}

export default function ExpenseCategoryItemComparison() {
    const branchid = Number(useApplication()?.branchid) || null;
    const defaults = defaultPeriods();
    const [currentStart, setCurrentStart] = useState(defaults.currentStart);
    const [currentEnd, setCurrentEnd] = useState(defaults.currentEnd);
    const [previousStart, setPreviousStart] = useState(defaults.previousStart);
    const [previousEnd, setPreviousEnd] = useState(defaults.previousEnd);
    const [categories, setCategories] = useState<SpendRow[]>([]);
    const [items, setItems] = useState<SpendRow[]>([]);
    const [itemPage, setItemPage] = useState(1);
    const [itemPagination, setItemPagination] = useState<ItemPagination | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const itemsByCategory = useMemo(() => {
        const groups = new Map<string, { category_id: number | null; category_name: string; currency: string; rows: SpendRow[] }>();
        for (const row of items) {
            const currency = row.currency || "GHS";
            const key = `${row.category_id ?? "none"}:${row.category_name}:${currency}`;
            const group = groups.get(key) || {
                category_id: row.category_id,
                category_name: row.category_name,
                currency,
                rows: [],
            };
            group.rows.push(row);
            groups.set(key, group);
        }
        return Array.from(groups.values());
    }, [items]);

    const load = useCallback(async () => {
        if (currentStart > currentEnd || previousStart > previousEnd) {
            setError("Each period must start on or before its end date.");
            return;
        }

        setLoading(true);
        setError("");
        try {
            const query = new URLSearchParams({ currentStart, currentEnd, previousStart, previousEnd, itemPage: String(itemPage) });
            if (branchid) query.set("branchid", String(branchid));
            const response = await customFetch(`expenses/analytics/category-item-comparison?${query}`);
            if (
                response?.status !== "success" ||
                !Array.isArray(response.data?.categories) ||
                !Array.isArray(response.data?.items) ||
                !response.data?.itemPagination
            ) {
                throw new Error(response?.message || "Unable to load category and item comparisons.");
            }
            setCategories(response.data.categories);
            setItems(response.data.items);
            setItemPagination(response.data.itemPagination);
        } catch (requestError: unknown) {
            setError(requestError instanceof Error ? requestError.message : "Unable to load category and item comparisons.");
        } finally {
            setLoading(false);
        }
    }, [branchid, currentStart, currentEnd, previousStart, previousEnd, itemPage]);

    useEffect(() => {
        // Keep the comparison data synchronized with the active filters.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void load();
    }, [load]);

    return (
        <main className="container-fluid p-3 p-lg-4">
            <header className="mb-4">
                <h1 className="h3"><RiBarChartBoxLine className="me-2" />Expense Category &amp; Item Comparison</h1>
                <p className="text-muted mb-0">
                    Compare non-reversed payments made during each period. Every item is included and grouped under its category; use the page controls to browse the full list. Unpaid expenses are excluded.
                </p>
            </header>

            <form
                className="card card-body mb-4"
                onSubmit={(event) => {
                    event.preventDefault();
                    void load();
                }}
            >
                <div className="row g-3 align-items-end">
                    <div className="col-12 col-md-3">
                        <label className="form-label" htmlFor="current-start">Current period from</label>
                        <input id="current-start" className="form-control" type="date" value={currentStart} onChange={(event) => { setCurrentStart(event.target.value); setItemPage(1); }} required />
                    </div>
                    <div className="col-12 col-md-3">
                        <label className="form-label" htmlFor="current-end">Current period to</label>
                        <input id="current-end" className="form-control" type="date" value={currentEnd} onChange={(event) => { setCurrentEnd(event.target.value); setItemPage(1); }} required />
                    </div>
                    <div className="col-12 col-md-3">
                        <label className="form-label" htmlFor="previous-start">Previous period from</label>
                        <input id="previous-start" className="form-control" type="date" value={previousStart} onChange={(event) => { setPreviousStart(event.target.value); setItemPage(1); }} required />
                    </div>
                    <div className="col-12 col-md-3">
                        <label className="form-label" htmlFor="previous-end">Previous period to</label>
                        <input id="previous-end" className="form-control" type="date" value={previousEnd} onChange={(event) => { setPreviousEnd(event.target.value); setItemPage(1); }} required />
                    </div>
                    <div className="col-12 d-flex justify-content-end">
                        <button className="btn btn-primary" type="submit" disabled={loading}>
                            {loading ? <RiLoader4Line className="me-2" /> : <RiRefreshLine className="me-2" />}
                            {loading ? "Loading comparison..." : "Compare periods"}
                        </button>
                    </div>
                </div>
            </form>

            {error && (
                <div className="alert alert-danger d-flex align-items-start gap-2" role="alert">
                    <RiErrorWarningLine size={20} />
                    <span>{error}</span>
                </div>
            )}

            {loading ? (
                <div className="text-center text-muted py-5" role="status">
                    <RiLoader4Line className="me-2" />Loading expense analytics…
                </div>
            ) : !error && (
                <>
                    <section className="card mb-4">
                        <div className="card-header"><h2 className="h5 mb-0">Spend by category</h2></div>
                        <div className="card-body">
                            <SpendTable rows={categories} />
                        </div>
                    </section>
                    <section className="card">
                        <div className="card-header"><h2 className="h5 mb-0">All items spent by category</h2></div>
                        <div className="card-body">
                            {itemsByCategory.length ? itemsByCategory.map((group) => (
                                <section className="mb-4" key={`${group.category_id ?? "none"}:${group.category_name}:${group.currency}`}>
                                    <h3 className="h6 border-bottom pb-2">{group.category_name} · {group.currency}</h3>
                                    <SpendTable rows={group.rows} itemRows />
                                </section>
                            )) : <p className="text-muted mb-0">No paid expense items were recorded in these periods.</p>}
                            {!!itemPagination && itemPagination.totalPages > 1 && (
                                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 border-top pt-3">
                                    <span className="text-muted" aria-live="polite">
                                        Showing {(itemPagination.page - 1) * itemPagination.pageSize + 1}–{Math.min(itemPagination.page * itemPagination.pageSize, itemPagination.totalItems)} of {itemPagination.totalItems} items
                                    </span>
                                    <div className="btn-group" role="group" aria-label="Expense item pages">
                                        <button
                                            className="btn btn-outline-secondary"
                                            type="button"
                                            onClick={() => setItemPage((page) => page - 1)}
                                            disabled={loading || itemPage <= 1}
                                        >
                                            Previous
                                        </button>
                                        <span className="btn btn-outline-secondary disabled" aria-current="page">
                                            Page {itemPagination.page} of {itemPagination.totalPages}
                                        </span>
                                        <button
                                            className="btn btn-outline-secondary"
                                            type="button"
                                            onClick={() => setItemPage((page) => page + 1)}
                                            disabled={loading || itemPage >= itemPagination.totalPages}
                                        >
                                            Next
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </section>
                </>
            )}
        </main>
    );
}
