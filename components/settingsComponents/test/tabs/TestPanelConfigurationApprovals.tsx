"use client";

import { useCallback, useEffect, useState } from 'react';
import { customFetch, customFetchMutation } from '../../../Auth/customFetch';

interface ConfigurationProposal {
    id: number;
    testid: number;
    change_type: 'parameters' | 'report_validation';
    submitted_by: number;
    submitter_role: string;
    submitter_name: string | null;
    status: 'pending' | 'approved' | 'rejected';
    before_data: unknown;
    proposed_data: unknown;
    reviewer_name: string | null;
    review_comment: string | null;
    submitted_at: string;
    reviewed_at: string | null;
}

interface ChangeRow {
    parameter: string;
    field: string;
    before: string;
    proposed: string;
}

const ignoredFields = new Set([
    'id',
    'testid',
    'fieldid',
    'created_at',
    'createdon',
    'created_on',
    'updated_at',
    'updatedon',
    'updated_on',
    'updatedby',
    'updated_by',
]);

const fieldLabels: Record<string, string> = {
    ordering: 'Ordering',
    hasunits: 'Has units',
    isValueTracked: 'Value tracked',
    textReference: 'Text reference',
    upperlimit: 'Upper limit',
    lowerlimit: 'Lower limit',
    upperLimit: 'Upper limit',
    lowerLimit: 'Lower limit',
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
    linearity_enabled: 'Linearity check',
    linearity_lower: 'Linearity lower limit',
    linearity_upper: 'Linearity upper limit',
    delta_enabled: 'Delta check',
    max_absolute: 'Maximum absolute change',
    max_percent: 'Maximum percentage change',
    window_hours: 'Lookback hours',
    action: 'When exceeded',
    plan: 'Field type',
};

function isRecord(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}

function formatField(field: string): string {
    return field.split('.').map(part => {
        const label = fieldLabels[part] ?? part.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
        return label.charAt(0).toUpperCase() + label.slice(1);
    }).join(' / ');
}

function displayValue(value: unknown): string {
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (typeof value === 'string' || typeof value === 'number') return String(value);
    if (Array.isArray(value)) return value.map(displayValue).join('; ') || '—';
    if (isRecord(value)) {
        return Object.entries(value)
            .map(([field, nested]) => `${formatField(field)}: ${displayValue(nested)}`)
            .join('; ') || '—';
    }
    return String(value);
}

function normalized(value: unknown): unknown {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
    if (typeof value === 'boolean') return value ? 1 : 0;
    return value;
}

function flatten(value: unknown, prefix = '', result = new Map<string, unknown>()): Map<string, unknown> {
    if (value === undefined) return result;
    if (value === null) {
        if (prefix) result.set(prefix, null);
        return result;
    }
    if (isRecord(value)) {
        for (const [field, nested] of Object.entries(value)) {
            if (ignoredFields.has(field.toLowerCase())) continue;
            flatten(nested, prefix ? `${prefix}.${field}` : field, result);
        }
        return result;
    }
    if (Array.isArray(value)) {
        if (value.every(item => item === null || ['string', 'number', 'boolean'].includes(typeof item))) {
            if (prefix) result.set(prefix, value);
        } else {
            value.forEach((item, index) => flatten(item, `${prefix} [${index + 1}]`.trim(), result));
        }
        return result;
    }
    if (prefix) result.set(prefix, value);
    return result;
}

function proposalRows(proposal: ConfigurationProposal): ChangeRow[] {
    if (!Array.isArray(proposal.before_data) || !Array.isArray(proposal.proposed_data)) return [];
    const before = proposal.before_data.filter(isRecord);
    const proposed = proposal.proposed_data.filter(isRecord);
    const keyOf = (row: Record<string, unknown>) => String(row.fieldid ?? row.id ?? row.name ?? '');
    const beforeByKey = new Map(before.map(row => [keyOf(row), row]));
    const proposedByKey = new Map(proposed.map(row => [keyOf(row), row]));
    const keys = new Set([...beforeByKey.keys(), ...proposedByKey.keys()]);
    const rows: ChangeRow[] = [];

    for (const key of keys) {
        const previous = beforeByKey.get(key);
        const next = proposedByKey.get(key);
        const mergedNext = previous && next ? { ...previous, ...next } : next;
        const label = String(mergedNext?.name ?? previous?.name ?? `Parameter ${key}`);
        const previousValues = flatten(previous);
        const proposedValues = flatten(mergedNext);
        const fields = new Set([...previousValues.keys(), ...proposedValues.keys()]);
        for (const field of fields) {
            const oldValue = previousValues.get(field);
            const newValue = proposedValues.get(field);
            if (JSON.stringify(normalized(oldValue)) === JSON.stringify(normalized(newValue))) continue;
            rows.push({
                parameter: label,
                field: formatField(field),
                before: displayValue(oldValue),
                proposed: displayValue(newValue),
            });
        }
    }
    return rows;
}

export default function TestPanelConfigurationApprovals({ testid }: { testid: number }) {
    const [proposals, setProposals] = useState<ConfigurationProposal[]>([]);
    const [comments, setComments] = useState<Record<number, string>>({});
    const [loading, setLoading] = useState(true);
    const [busyId, setBusyId] = useState<number | null>(null);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');

    const fetchProposals = useCallback(async () => {
        const response = await customFetch(`testpanel/configuration-proposals?testid=${testid}`);
        if (!response?.success || !Array.isArray(response.data)) {
            throw new Error(response?.message || 'Unable to load configuration proposals.');
        }
        return response.data as ConfigurationProposal[];
    }, [testid]);

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            setProposals(await fetchProposals());
        } catch (loadError) {
            setError(loadError instanceof Error ? loadError.message : 'Unable to load configuration proposals.');
        } finally {
            setLoading(false);
        }
    }, [fetchProposals]);

    useEffect(() => {
        let current = true;
        fetchProposals()
            .then(data => { if (current) setProposals(data); })
            .catch(loadError => { if (current) setError(loadError instanceof Error ? loadError.message : 'Unable to load configuration proposals.'); })
            .finally(() => { if (current) setLoading(false); });
        return () => { current = false; };
    }, [fetchProposals]);

    const decide = async (proposal: ConfigurationProposal, decision: 'approve' | 'reject') => {
        const comment = comments[proposal.id] ?? '';
        if (decision === 'reject' && comment.trim().length < 3) {
            setError('Enter a rejection reason of at least 3 characters.');
            return;
        }
        setBusyId(proposal.id);
        setError('');
        setNotice('');
        try {
            const response = await customFetchMutation(
                `testpanel/configuration-proposals/${proposal.id}/decision`,
                'POST',
                { decision, comment },
            );
            if (!response?.success) throw new Error(response?.message || 'Unable to review this proposal.');
            setNotice(response.message || `Proposal ${decision}d.`);
            await load();
        } catch (reviewError) {
            setError(reviewError instanceof Error ? reviewError.message : 'Unable to review this proposal.');
        } finally {
            setBusyId(null);
        }
    };

    return (
        <section className="p-3" aria-labelledby="configuration-approvals-title">
            <h4 id="configuration-approvals-title">Configuration approvals</h4>
            <p className="text-muted">Review submitted parameter and report-validation changes. Approval applies the proposal; rejection leaves live configuration unchanged.</p>
            {error && <div className="alert alert-danger" role="alert">{error}<button className="btn btn-link" type="button" onClick={() => void load()}>Retry</button></div>}
            {notice && <div className="alert alert-success" role="status">{notice}</div>}
            {loading ? <p role="status">Loading configuration proposals...</p> : proposals.length === 0 ? (
                <div className="alert alert-info" role="status">No configuration proposals have been submitted for this test.</div>
            ) : (
                <div className="d-flex flex-column gap-3">
                    {proposals.map(proposal => {
                        const rows = proposalRows(proposal);
                        return (
                            <article className="border rounded p-3" key={proposal.id}>
                                <div className="d-flex flex-wrap justify-content-between gap-2">
                                    <strong>{proposal.change_type === 'parameters' ? 'Parameter configuration' : 'Report validation rules'}</strong>
                                    <span className={`badge ${proposal.status === 'pending' ? 'bg-warning text-dark' : proposal.status === 'approved' ? 'bg-success' : 'bg-secondary'}`}>
                                        {proposal.status}
                                    </span>
                                </div>
                                <p className="mb-2 text-muted">
                                    Submitted by {proposal.submitter_name || `Employee #${proposal.submitted_by}`}
                                    {' · '}{new Date(proposal.submitted_at).toLocaleString()}
                                </p>
                                <div className="table-responsive">
                                    <table className="table table-sm table-bordered">
                                        <thead>
                                            <tr>
                                                <th scope="col">Parameter</th>
                                                <th scope="col">Changed field</th>
                                                <th scope="col">Current value</th>
                                                <th scope="col">Proposed value</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {rows.map((row, index) => (
                                                <tr key={`${row.parameter}-${row.field}-${index}`}>
                                                    <th scope="row">{row.parameter}</th>
                                                    <td>{row.field}</td>
                                                    <td>{row.before}</td>
                                                    <td>{row.proposed}</td>
                                                </tr>
                                            ))}
                                            {!rows.length && <tr><td colSpan={4}>No differences found.</td></tr>}
                                        </tbody>
                                    </table>
                                </div>
                                {proposal.status === 'pending' ? (
                                    <>
                                        <label className="form-label" htmlFor={`proposal-comment-${proposal.id}`}>Reviewer note or rejection reason</label>
                                        <textarea
                                            id={`proposal-comment-${proposal.id}`}
                                            className="form-control mb-2"
                                            maxLength={2000}
                                            value={comments[proposal.id] ?? ''}
                                            onChange={event => setComments(current => ({ ...current, [proposal.id]: event.target.value }))}
                                            disabled={busyId === proposal.id}
                                        />
                                        <div className="d-flex gap-2">
                                            <button type="button" className="btn btn-success btn-sm" disabled={busyId === proposal.id} onClick={() => void decide(proposal, 'approve')}>
                                                {busyId === proposal.id ? 'Reviewing...' : 'Approve and apply'}
                                            </button>
                                            <button type="button" className="btn btn-outline-danger btn-sm" disabled={busyId === proposal.id} onClick={() => void decide(proposal, 'reject')}>
                                                Reject
                                            </button>
                                        </div>
                                    </>
                                ) : (
                                    <p className="mb-0 text-muted">
                                        Reviewed by {proposal.reviewer_name || 'an authorized reviewer'}
                                        {proposal.review_comment ? ` · ${proposal.review_comment}` : ''}
                                    </p>
                                )}
                            </article>
                        );
                    })}
                </div>
            )}
        </section>
    );
}
