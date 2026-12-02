"use client";

import { useEffect, useState } from 'react';
import { customFetch } from '../../../Auth/customFetch';
import ui from '../../../Billing/billing-strategy/StrategyWorkspace.module.css';

interface ConfigurationAuditEntry {
    id: number;
    entity_type: string;
    entity_id: string | null;
    action: string;
    actor_employeeid: number | null;
    actor_name: string | null;
    changed_fields: string;
    before_data: string | null;
    after_data: string | null;
    changed_at: string;
}

const PAGE_SIZE = 25;

function isRecord(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}

function parseJson(value: string | null): unknown {
    if (value === null) return null;
    try {
        return JSON.parse(value);
    } catch {
        throw new Error('Configuration history contains invalid audit data.');
    }
}

function auditEntry(value: unknown): ConfigurationAuditEntry {
    if (!isRecord(value) ||
        typeof value.id !== 'number' ||
        typeof value.entity_type !== 'string' ||
        (value.entity_id !== null && typeof value.entity_id !== 'string') ||
        typeof value.action !== 'string' ||
        (value.actor_employeeid !== null && typeof value.actor_employeeid !== 'number') ||
        (value.actor_name !== null && typeof value.actor_name !== 'string') ||
        typeof value.changed_fields !== 'string' ||
        (value.before_data !== null && typeof value.before_data !== 'string') ||
        (value.after_data !== null && typeof value.after_data !== 'string') ||
        typeof value.changed_at !== 'string') {
        throw new Error('The configuration history response is invalid.');
    }
    parseJson(value.changed_fields);
    parseJson(value.before_data);
    parseJson(value.after_data);
    return {
        id: value.id,
        entity_type: value.entity_type,
        entity_id: value.entity_id,
        action: value.action,
        actor_employeeid: value.actor_employeeid,
        actor_name: value.actor_name,
        changed_fields: value.changed_fields,
        before_data: value.before_data,
        after_data: value.after_data,
        changed_at: value.changed_at,
    };
}

function groupLegacyParameterOrdering(entries: ConfigurationAuditEntry[]): ConfigurationAuditEntry[] {
    const grouped: ConfigurationAuditEntry[] = [];
    for (let index = 0; index < entries.length;) {
        const first = entries[index];
        const fields = parseJson(first.changed_fields);
        const isOrderingOnly = first.entity_type === 'parameter' &&
            first.action === 'update' &&
            Array.isArray(fields) &&
            fields.length === 1 &&
            fields[0] === 'ordering';
        if (!isOrderingOnly) {
            grouped.push(first);
            index++;
            continue;
        }

        const run = [first];
        let next = index + 1;
        while (next < entries.length) {
            const previous = run[run.length - 1];
            const current = entries[next];
            const currentFields = parseJson(current.changed_fields);
            if (current.entity_type !== 'parameter' ||
                current.action !== 'update' ||
                current.actor_employeeid !== first.actor_employeeid ||
                current.changed_at !== first.changed_at ||
                !Array.isArray(currentFields) ||
                currentFields.length !== 1 ||
                currentFields[0] !== 'ordering' ||
                Number(previous.id) - Number(current.id) !== 1) break;
            run.push(current);
            next++;
        }

        if (run.length === 1) {
            grouped.push(first);
        } else {
            grouped.push({
                ...first,
                entity_type: 'parameter_ordering',
                entity_id: null,
                changed_fields: JSON.stringify(run.map(entry => `${entry.entity_id}.ordering`)),
                before_data: JSON.stringify(run.map(entry => ({
                    id: Number(entry.entity_id),
                    configuration: parseJson(entry.before_data),
                }))),
                after_data: JSON.stringify(run.map(entry => ({
                    id: Number(entry.entity_id),
                    configuration: parseJson(entry.after_data),
                }))),
            });
        }
        index += run.length;
    }
    return grouped;
}

async function loadConfigurationHistory(testid: number, page: number): Promise<{ entries: ConfigurationAuditEntry[]; total: number }> {
    const response: unknown = await customFetch(
        `testpanel/configuration-audit?testid=${testid}&page=${page}&count=${PAGE_SIZE}`
    );
    if (!isRecord(response) || response.status !== 'success' || !Array.isArray(response.result)) {
        throw new Error(isRecord(response) && typeof response.message === 'string'
            ? response.message
            : 'Unable to load configuration history.');
    }
    if (typeof response.total !== 'number' || !Number.isSafeInteger(response.total)) {
        throw new Error('The configuration history response is invalid.');
    }
    return { entries: groupLegacyParameterOrdering(response.result.map(auditEntry)), total: response.total };
}

function formatFieldName(field: string): string {
    const labels: Record<string, string> = {
        id: 'ID',
        testid: 'Test ID',
        ordering: 'Ordering',
        hasunits: 'Has units',
        isValueTracked: 'Value tracked',
        textReference: 'Text reference',
        upperlimit: 'Upper limit',
        lowerlimit: 'Lower limit',
        undercategory: 'Undercategory',
        categoryid: 'Category ID',
        valueAlert: 'Value alert',
        upperLimitFemale: 'Upper limit (female)',
        lowerLimitFemale: 'Lower limit (female)',
        upperLimitMale: 'Upper limit (male)',
        lowerLimitMale: 'Lower limit (male)',
        upperLimitChildren: 'Upper limit (children)',
        lowerLimitChildren: 'Lower limit (children)',
        upperLimitNeonates: 'Upper limit (neonates)',
        lowerLimitNeonates: 'Lower limit (neonates)',
        isRequired: 'Required',
        result_type: 'Result type',
        reference_mode: 'Reference mode',
        unit_code: 'Unit code',
        linearity_lower: 'Linearity lower limit',
        linearity_upper: 'Linearity upper limit',
        linearity_enabled: 'Linearity enabled',
        manual_rerun_enabled: 'Manual rerun enabled',
    };
    return field
        .split('.')
        .map(part => {
            const label = labels[part] ?? part.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
            return label.charAt(0).toUpperCase() + label.slice(1);
        })
        .join(' / ');
}

function valueAtPath(value: unknown, path: string): unknown {
    return path.split('.').reduce<unknown>((current, key) => {
        if (isRecord(current)) return current[key];
        if (Array.isArray(current) && /^\d+$/.test(key)) return current[Number(key)];
        return undefined;
    }, value);
}

function formatValue(value: unknown): string {
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (typeof value === 'string' || typeof value === 'number') return String(value);
    if (Array.isArray(value)) return value.map(formatValue).join('; ') || '—';
    if (isRecord(value)) {
        return Object.entries(value)
            .map(([field, nestedValue]) => `${formatFieldName(field)}: ${formatValue(nestedValue)}`)
            .join('; ') || '—';
    }
    return String(value);
}

function configurationMap(value: unknown): Map<string, unknown> | null {
    if (!Array.isArray(value) || !value.every(item => isRecord(item) && 'id' in item && 'configuration' in item)) {
        return null;
    }
    return new Map(value.map(item => [String((item as Record<string, unknown>).id), (item as Record<string, unknown>).configuration]));
}

function findItemName(value: unknown): string | null {
    if (!isRecord(value)) return null;
    if (typeof value.name === 'string' && value.name.trim()) return value.name;
    for (const nested of Object.values(value)) {
        const name = findItemName(nested);
        if (name) return name;
    }
    return null;
}

function changedValueRows(entry: ConfigurationAuditEntry): { item: string; field: string; before: string; after: string }[] {
    const changed = parseJson(entry.changed_fields);
    if (!Array.isArray(changed)) return [];

    const before = parseJson(entry.before_data);
    const after = parseJson(entry.after_data);
    const beforeById = configurationMap(before);
    const afterById = configurationMap(after);

    return changed.filter((field): field is string => typeof field === 'string').map(field => {
        const separator = field.indexOf('.');
        if (beforeById && afterById && separator > 0) {
            const id = field.slice(0, separator);
            const parameterField = field.slice(separator + 1);
            const previous = beforeById.get(id);
            const next = afterById.get(id);
            const name = findItemName(next) ?? findItemName(previous) ?? `Parameter ${id}`;
            return {
                item: name,
                field: formatFieldName(parameterField),
                before: formatValue(valueAtPath(previous, parameterField)),
                after: formatValue(valueAtPath(next, parameterField)),
            };
        }

        const itemName = findItemName(after) ?? findItemName(before);
        return {
            item: itemName ?? (entry.entity_id
                ? `${formatFieldName(entry.entity_type)} #${entry.entity_id}`
                : formatFieldName(entry.entity_type)),
            field: formatFieldName(field),
            before: formatValue(valueAtPath(before, field)),
            after: formatValue(valueAtPath(after, field)),
        };
    });
}

export default function TestPanelConfigurationHistory({ testid }: { testid: number }) {
    const [entries, setEntries] = useState<ConfigurationAuditEntry[]>([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [retryToken, setRetryToken] = useState(0);

    useEffect(() => {
        let active = true;
        loadConfigurationHistory(testid, page)
            .then(result => {
                if (!active) return;
                setEntries(result.entries);
                setTotal(result.total);
            })
            .catch(loadError => {
                if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load configuration history.');
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => { active = false; };
    }, [page, retryToken, testid]);

    if (loading) return <div className="p-3" role="status">Loading configuration history...</div>;
    if (error) {
        return (
            <div className={ui.error} role="alert">
                <span>{error}</span>
                <button className={ui.secondary} type="button" onClick={() => { setLoading(true); setError(''); setRetryToken(value => value + 1); }}>Retry</button>
            </div>
        );
    }

    return (
        <section className="p-3" aria-labelledby="test-panel-history-title">
            <h4 id="test-panel-history-title">Configuration history</h4>
            <p className="text-muted">Test settings, parameters, reference limits, and report-validation changes are recorded with the editor and previous values.</p>
            {entries.length === 0 ? (
                <div className="alert alert-info" role="status">No configuration changes have been recorded for this test.</div>
            ) : (
                <ol className="list-group list-group-numbered">
                    {entries.map(entry => {
                        const rows = changedValueRows(entry);
                        return (
                            <li className="list-group-item" key={entry.id}>
                                <div className="d-flex flex-wrap justify-content-between gap-2">
                                    <strong>{entry.action} {entry.entity_type.replace(/_/g, ' ')}</strong>
                                    <time dateTime={entry.changed_at}>{new Date(entry.changed_at).toLocaleString()}</time>
                                </div>
                                <div className="text-muted">
                                    {entry.actor_name || (entry.actor_employeeid ? `Employee #${entry.actor_employeeid}` : 'Unknown editor')}
                                    {entry.entity_id ? ` · Item ${entry.entity_id}` : ''}
                                </div>
                                <details className="mt-2">
                                    <summary>Review changes</summary>
                                    <div className="table-responsive mt-2">
                                        <table className="table table-sm table-bordered">
                                            <thead>
                                                <tr>
                                                    <th scope="col">Parameter / item</th>
                                                    <th scope="col">Changed field</th>
                                                    <th scope="col">Previous value</th>
                                                    <th scope="col">New value</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {rows.map((row, index) => (
                                                    <tr key={`${row.item}-${row.field}-${index}`}>
                                                        <th scope="row">{row.item}</th>
                                                        <td>{row.field}</td>
                                                        <td>{row.before}</td>
                                                        <td>{row.after}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                    {rows.length === 0 && <p className="text-muted mt-2">No field-level changes were recorded.</p>}
                                </details>
                            </li>
                        );
                    })}
                </ol>
            )}
            {total > PAGE_SIZE && (
                <div className="d-flex align-items-center gap-2 mt-3">
                    <button className="btn btn-outline-secondary btn-sm" type="button" disabled={page === 1} onClick={() => { setLoading(true); setError(''); setPage(current => current - 1); }}>Previous</button>
                    <span>Page {page} of {Math.ceil(total / PAGE_SIZE)}</span>
                    <button className="btn btn-outline-secondary btn-sm" type="button" disabled={page * PAGE_SIZE >= total} onClick={() => { setLoading(true); setError(''); setPage(current => current + 1); }}>Next</button>
                </div>
            )}
        </section>
    );
}
