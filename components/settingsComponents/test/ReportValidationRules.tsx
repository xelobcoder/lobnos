"use client";
import { useCallback, useEffect, useState } from 'react';
import { customFetch, customFetchMutation } from '../../Auth/customFetch';

interface ValidationRule {
    fieldid: number;
    name: string;
    units?: string | null;
    linearity_enabled: number | boolean;
    linearity_lower: number | string | null;
    linearity_upper: number | string | null;
    delta_enabled: number | boolean;
    max_absolute: number | string | null;
    max_percent: number | string | null;
    window_hours: number | string;
    action: 'warn' | 'block';
}

interface ValidationRulesResponse {
    success: boolean;
    message?: string;
    pendingApproval?: boolean;
    data: ValidationRule[];
    inheritedRules?: unknown[];
}

export default function ReportValidationRules({ testid }: { testid: number }) {
    const [rules, setRules] = useState<ValidationRule[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [saveMessage, setSaveMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
    const [inherited, setInherited] = useState<unknown[]>([]);

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        setSaveMessage(null);
        try {
            const response = await customFetch(`testpanel/${testid}/validation-rules`) as ValidationRulesResponse;
            if (!response?.success || !Array.isArray(response.data)) {
                throw new Error(response?.message || 'Unable to load validation rules.');
            }
            setRules(response.data);
            setInherited(response.inheritedRules ?? []);
        } catch (loadError) {
            setError(loadError instanceof Error ? loadError.message : 'Unable to load validation rules.');
        } finally {
            setLoading(false);
        }
    }, [testid]);

    useEffect(() => {
        void load();
    }, [load]);

    const update = (id: number, key: keyof ValidationRule, value: string | boolean) => {
        setRules(rows => rows.map(row => row.fieldid === id ? { ...row, [key]: value } : row));
        setSaveMessage(null);
    };

    const save = async () => {
        if (saving || loading || error) return;
        setSaving(true);
        setSaveMessage(null);
        try {
            const response = await customFetchMutation(`testpanel/${testid}/validation-rules`, 'PUT', { rules });
            if (!response?.success) {
                throw new Error(response?.message || 'Unable to save report validation rules.');
            }
            if (response.pendingApproval) await load();
            setSaveMessage({
                kind: 'success',
                text: response.pendingApproval
                    ? response.message || 'Report validation changes submitted for approval. Live settings remain unchanged until approved.'
                    : 'Report validation rules saved.',
            });
        } catch (saveError) {
            setSaveMessage({
                kind: 'error',
                text: saveError instanceof Error ? saveError.message : 'Unable to save report validation rules.',
            });
        } finally {
            setSaving(false);
        }
    };

    const check = (row: ValidationRule, key: 'linearity_enabled' | 'delta_enabled', label: string) => (
        <label className="d-flex align-items-center gap-2">
            <input
                type="checkbox"
                checked={Boolean(Number(row[key]))}
                onChange={event => update(row.fieldid, key, event.target.checked)}
            />
            <strong>{label}</strong>
        </label>
    );

    const input = (row: ValidationRule, key: 'linearity_lower' | 'linearity_upper' | 'window_hours' | 'max_absolute' | 'max_percent', label: string, min?: number) => (
        <label className="d-block flex-grow-1">
            {label}
            <input
                aria-label={`${row.name} ${label}`}
                type="number"
                step="any"
                min={min}
                className="custom-input w-100"
                value={row[key] ?? ''}
                onChange={event => update(row.fieldid, key, event.target.value)}
            />
        </label>
    );

    return (
        <section aria-labelledby="report-validation-heading" className="mt-4 border rounded p-3 bg-white">
            <fieldset disabled={saving} style={{ minWidth: 0 }}>
                <h5 id="report-validation-heading">Report Validation Rules</h5>
                <p className="text-muted">
                    Linearity Check verifies the measurable range. Delta Check compares a patient&apos;s previous result.
                    These are separate from reference ranges.
                </p>
                {error && (
                    <div role="alert" className="alert alert-danger">
                        {error}
                        <button type="button" className="btn btn-sm btn-outline-secondary ms-2" onClick={() => void load()}>
                            Retry loading rules
                        </button>
                    </div>
                )}
                {loading ? <p role="status">Loading rules...</p> : (
                    <>
                        {inherited.length > 0 && (
                            <p className="alert alert-info">
                                {inherited.length} active panel or global Delta Check rule(s) also apply. Disabling a parameter rule falls back to inherited rules.
                            </p>
                        )}
                        {!rules.length && <p>Add parameters before configuring validation rules.</p>}
                        {rules.map(row => (
                            <div key={row.fieldid} className="border-bottom pb-3 mb-3">
                                <h6 className="fw-bold">
                                    {row.name} {row.units && <span className="text-muted">({row.units})</span>}
                                </h6>
                                {check(row, 'linearity_enabled', 'Linearity Check')}
                                {Boolean(Number(row.linearity_enabled)) && (
                                    <div className="d-flex flex-wrap gap-3 mt-2">
                                        {input(row, 'linearity_lower', 'Linearity lower limit')}
                                        {input(row, 'linearity_upper', 'Linearity upper limit')}
                                    </div>
                                )}
                                <div className="mt-3">{check(row, 'delta_enabled', 'Delta Check')}</div>
                                {Boolean(Number(row.delta_enabled)) && (
                                    <div className="d-flex flex-wrap gap-3 mt-2">
                                        {input(row, 'window_hours', 'Lookback hours', 1)}
                                        {input(row, 'max_absolute', 'Maximum absolute change', 0)}
                                        {input(row, 'max_percent', 'Maximum percentage change', 0)}
                                        <label className="d-block">
                                            When exceeded
                                            <select
                                                className="custom-select d-block"
                                                value={row.action}
                                                onChange={event => update(row.fieldid, 'action', event.target.value)}
                                            >
                                                <option value="warn">Warn and audit</option>
                                                <option value="block">Require acknowledgement</option>
                                            </select>
                                        </label>
                                    </div>
                                )}
                            </div>
                        ))}
                        {saveMessage && (
                            <div className={`alert ${saveMessage.kind === 'success' ? 'alert-success' : 'alert-danger'}`} role={saveMessage.kind === 'success' ? 'status' : 'alert'}>
                                {saveMessage.text}
                            </div>
                        )}
                        <p className="text-muted">Save these rules independently from Test Details.</p>
                        <button type="button" className="btn btn-success btn-sm" disabled={saving || Boolean(error)} onClick={() => void save()}>
                            {saving ? 'Saving...' : 'Save Validation Rules'}
                        </button>
                    </>
                )}
            </fieldset>
        </section>
    );
}
