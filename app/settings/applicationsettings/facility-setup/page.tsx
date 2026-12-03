'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { RiArrowLeftLine, RiArrowRightLine, RiCheckLine, RiFlowChart, RiRefreshLine, RiShieldCheckLine } from '@remixicon/react';
import { customFetch, customFetchMutation } from '../../../../components/Auth/customFetch';
import ui from '../../../../components/Billing/billing-strategy/StrategyWorkspace.module.css';
import styles from '../FacilitySettingsWorkspace.module.css';

type Preset = { key: string; name: string; description: string };
type Change = { field: string; from: unknown; to: unknown };
type Preview = Preset & { revision: string; changes: Change[] };

const labels: Record<string, string> = {
    byPassCollection: 'Sample collection',
    byPassSampleValidation: 'Separate sample validation',
    byPassProcessing: 'Separate processing stage',
    byPassValidation: 'Result validation',
    requireExplicitResultRelease: 'Sign & Release',
    requireManagerApprovalBeforeRelease: 'Manager approval',
    requireDifferentValidatorFromResultAuthor: 'Validator different from result author',
    requireDifferentReleaserFromValidator: 'Releaser different from validator',
    electronicConsentMode: 'Collection consent',
};

function display(field: string, value: unknown) {
    if (value === null) return 'Existing default';
    if (field.startsWith('byPass')) return Number(value) === 1 ? 'Bypassed' : 'Required';
    if (field === 'electronicConsentMode') return String(value);
    return value === true || value === 1 ? 'Required' : 'Not required';
}

export default function FacilitySetup() {
    const [presets, setPresets] = useState<Preset[]>([]);
    const [preview, setPreview] = useState<Preview | null>(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [applying, setApplying] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [confirmed, setConfirmed] = useState(false);
    const [retry, setRetry] = useState(0);
    const lock = useRef(false);

    useEffect(() => {
        let active = true;
        customFetch('applicationsettings/workflow-presets')
            .then(response => {
                if (!response?.success || !Array.isArray(response.data)) throw new Error(response?.message || 'Unable to load presets');
                if (active) setPresets(response.data);
            })
            .catch((err: unknown) => {
                if (active) setError(err instanceof Error ? err.message : 'Unable to load presets');
            })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [retry]);

    async function act(preset: string, apply = false) {
        if (lock.current) return;
        lock.current = true;
        setBusy(true);
        setApplying(apply);
        setError('');
        setNotice('');
        try {
            const response = await customFetchMutation('applicationsettings/workflow-presets', 'POST', {
                preset,
                action: apply ? 'apply' : 'preview',
                revision: apply ? preview?.revision : undefined,
                confirmed: apply && confirmed,
            });
            if (!response?.success) throw new Error(response?.message || 'Unable to update workflow');
            if (apply) {
                setNotice(`${response.data.name} applied. Reload the workspace to use the updated settings.`);
                setPreview(null);
            } else {
                setPreview(response.data);
                setConfirmed(false);
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Unable to update workflow');
            if (apply) {
                setPreview(null);
                setConfirmed(false);
            }
        } finally {
            lock.current = false;
            setBusy(false);
        }
    }

    return (
        <main className={ui.workspace}>
            <header className={ui.header}>
                <div className={ui.heading}>
                    <span className={ui.icon}><RiFlowChart size={24} aria-hidden="true" /></span>
                    <div>
                        <span className={ui.eyebrow}>Facility configuration</span>
                        <h1>Facility workflow setup</h1>
                        <p>Choose a starting workflow, preview its settings and apply it when your team is ready.</p>
                    </div>
                </div>
                <Link className={ui.secondary} href="/settings/applicationsettings">
                    <RiArrowLeftLine size={18} aria-hidden="true" /> Application settings
                </Link>
            </header>

            {error && <div className={ui.error} role="alert">
                <span>{error}</span>
                {!presets.length && <button type="button" className={ui.secondary} onClick={() => { setError(''); setLoading(true); setRetry(value => value + 1); }} disabled={loading}>Retry loading</button>}
            </div>}
            {notice && <div className={ui.success} role="status">
                <span><RiCheckLine size={18} aria-hidden="true" /> {notice}</span>
                <button type="button" className={ui.secondary} onClick={() => window.location.reload()}><RiRefreshLine size={17} aria-hidden="true" /> Reload workspace</button>
            </div>}

            <div className={ui.editorGrid}>
                <div className={ui.formSections}>
                    <section className={ui.panel} aria-labelledby="preset-heading" aria-busy={loading}>
                        <div className={ui.sectionTitle}>
                            <div>
                                <h2 id="preset-heading">Choose a workflow</h2>
                                <p className={ui.help}>Preview a preset before making any changes to your facility.</p>
                            </div>
                            <span className={ui.badge}>Preview first</span>
                        </div>
                        {loading ? <div className={ui.empty} role="status">Loading workflow presets…</div>
                            : presets.length === 0 ? <div className={ui.empty}>
                                <h3>{error ? 'Presets are unavailable' : 'No workflow presets available'}</h3>
                                <p>{error ? 'Retry loading to view the available workflows.' : 'There are no workflow presets to preview.'}</p>
                            </div>
                            : <div className={styles.presetGrid}>
                                {presets.map(preset => <article className={`${ui.panel} ${styles.preset}`} key={preset.key}>
                                    <div className={styles.cardHeading}>
                                        <span className={ui.icon}><RiFlowChart size={20} aria-hidden="true" /></span>
                                        <h3>{preset.name}</h3>
                                    </div>
                                    <p className={ui.help}>{preset.description}</p>
                                    <button type="button" className={preview?.key === preset.key ? ui.primary : ui.secondary} disabled={busy} onClick={() => void act(preset.key)}>
                                        Preview {preset.name} <RiArrowRightLine size={17} aria-hidden="true" />
                                    </button>
                                </article>)}
                            </div>}
                    </section>

                    {preview && <section className={ui.panel} aria-label="Preset preview">
                        <div className={ui.sectionTitle}>
                            <div>
                                <span className={ui.eyebrow}>Review before applying</span>
                                <h2>Preview: {preview.name}</h2>
                            </div>
                            <span className={ui.badge}>{preview.changes.length} settings to review</span>
                        </div>
                        <p className={ui.help}>This applies across the facility. Existing results and signed reports are retained. Advanced requires enough authorized staff to satisfy the separation rules. Consent can be confirmed inline during collection; no wording needs to be published.</p>
                        <div className={`${ui.tableWrap} ${styles.previewTable}`} tabIndex={0} role="region" aria-label="Workflow setting changes">
                            <table className={ui.table}>
                                <thead><tr><th scope="col">Setting</th><th scope="col">Current</th><th scope="col">Proposed</th></tr></thead>
                                <tbody>{preview.changes.map(change => <tr key={change.field}>
                                    <th scope="row">{labels[change.field] || change.field}</th>
                                    <td>{display(change.field, change.from)}</td>
                                    <td><strong>{display(change.field, change.to)}</strong></td>
                                </tr>)}</tbody>
                            </table>
                        </div>
                        <label className={`${ui.check} ${styles.spacedTop}`}>
                            <input type="checkbox" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)} />
                            <span>I reviewed these changes and want to apply this workflow to the facility.</span>
                        </label>
                        <div className={`${ui.actions} ${styles.spacedTop}`} style={{ justifyContent: 'flex-start' }}>
                            <button type="button" className={ui.primary} disabled={busy || !confirmed} onClick={() => void act(preview.key, true)}>
                                <RiCheckLine size={18} aria-hidden="true" /> {busy && applying ? 'Applying…' : `Apply ${preview.name}`}
                            </button>
                            <button type="button" className={ui.secondary} disabled={busy} onClick={() => setPreview(null)}>Cancel</button>
                        </div>
                    </section>}
                </div>

                <aside className={`${ui.panel} ${ui.summary}`} aria-label="Workflow guidance">
                    <div className={styles.cardHeading}>
                        <span className={ui.icon}><RiShieldCheckLine size={21} aria-hidden="true" /></span>
                        <div><h2>What to expect</h2><p className={ui.help}>A safe starting point</p></div>
                    </div>
                    <dl>
                        <div><dt>Configured by presets</dt><dd>Laboratory stages, consent and result authorization</dd></div>
                        <div><dt>Preserved settings</dt><dd>Eligible staff, validator counts, PIN security, payment restrictions, Accounting mode and expense approvals</dd></div>
                        <div><dt>Before applying</dt><dd>Review the proposed settings and confirm your choice</dd></div>
                    </dl>
                    <p className={ui.help}>You can customize individual settings afterward. Nothing changes until you apply the preset.</p>
                </aside>
            </div>
        </main>
    );
}
