'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { RiArrowLeftLine, RiSave3Line, RiShieldCheckLine } from '@remixicon/react';
import { customFetch, customFetchMutation } from '../../../../components/Auth/customFetch';
import { roleAllowed } from '../../../../components/Auth/roles';
import { useApplicationSettings } from '../../../../components/Auth/useApplicationContext';
import ManagerApprovalTests, { ApprovalTest } from '../../../../components/settingsComponents/ManagerApprovalTests';
import ui from '../../../../components/Billing/billing-strategy/StrategyWorkspace.module.css';

const endpoint = 'applicationsetting/resultsettings/resultentrysettings/manager-approval-tests';

function validIds(value: unknown): value is number[] {
    return Array.isArray(value) && value.every(id => Number.isSafeInteger(id) && id > 0) && new Set(value).size === value.length;
}

function sameIds(left: number[], right: number[]) {
    return left.length === right.length && left.every(id => right.includes(id));
}

export default function ManagerApprovalSettings() {
    const { applicationsettings } = useApplicationSettings();
    const canManage = roleAllowed(applicationsettings?.user?.role, ['admin', 'manager']);
    const [tests, setTests] = useState<ApprovalTest[]>([]);
    const [saved, setSaved] = useState<number[] | null>(null);
    const [selected, setSelected] = useState<number[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [confirmed, setConfirmed] = useState(false);
    const [conflict, setConflict] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [retry, setRetry] = useState(0);
    const lock = useRef(false);

    useEffect(() => {
        if (!canManage) return;
        let active = true;
        Promise.all([customFetch(endpoint), customFetch('testpanel/list/bulk')]).then(([policy, catalogue]) => {
            if (!validIds(policy?.testIds)) throw new Error(policy?.message || 'Unable to load the manager approval policy.');
            if (catalogue?.status !== 'success' || !Array.isArray(catalogue.data)) throw new Error(catalogue?.message || 'Unable to load the test catalogue.');
            const rows: ApprovalTest[] = catalogue.data.map((item: { id: unknown; name: unknown }) => ({
                id: Number(item.id), name: typeof item.name === 'string' ? item.name : '',
            }));
            if (rows.some(row => !Number.isSafeInteger(row.id) || row.id <= 0 || !row.name) || new Set(rows.map(row => row.id)).size !== rows.length) {
                throw new Error('The test catalogue is invalid. No changes can be saved.');
            }
            if (active) {
                setTests(rows);
                setSaved(policy.testIds);
                setSelected(policy.testIds);
            }
        }).catch((err: unknown) => {
            if (active) setError(err instanceof Error ? err.message : 'Unable to load manager approval settings.');
        }).finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [canManage, retry]);

    async function save() {
        if (lock.current || !canManage || saved === null || sameIds(selected, saved) || !confirmed || conflict) return;
        lock.current = true;
        setSaving(true);
        setError('');
        setNotice('');
        try {
            const response = await customFetchMutation(endpoint, 'PUT', { testIds: selected, expectedTestIds: saved });
            if (response?.statusCode === 409) setConflict(true);
            if (!validIds(response?.testIds)) throw new Error(response?.message || 'Unable to save the manager approval policy.');
            setSaved(response.testIds);
            setSelected(response.testIds);
            setConfirmed(false);
            setConflict(false);
            setNotice('Manager approval test selection saved.');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Unable to save the manager approval policy.');
        } finally {
            lock.current = false;
            setSaving(false);
        }
    }

    function reload() {
        setError('');
        setNotice('');
        setSaved(null);
        setConfirmed(false);
        setConflict(false);
        setLoading(true);
        setRetry(value => value + 1);
    }

    return <main className={ui.workspace}>
        <header className={ui.header}>
            <div className={ui.heading}>
                <span className={ui.icon}><RiShieldCheckLine size={24} aria-hidden="true" /></span>
                <div><span className={ui.eyebrow}>Result authorization</span><h1>Manager approval tests</h1>
                    <p>Choose which tests require manager approval after scientist validation.</p></div>
            </div>
            <Link className={ui.secondary} href="/settings/applicationsettings/resultentrysettings"><RiArrowLeftLine size={18} aria-hidden="true" /> Result entry settings</Link>
        </header>
        {!canManage ? <div className={ui.error} role="alert">Only a manager or administrator can configure this policy.</div> : <>
            {error && <div className={ui.error} role="alert"><span>{error}</span>
                <button type="button" className={ui.secondary} disabled={loading || saving} onClick={reload}>Discard changes and reload</button>
            </div>}
            {notice && <div className={ui.success} role="status">{notice}</div>}
            {loading ? <div className={ui.panel} role="status">Loading test approval policy…</div>
                : saved !== null && <div className={ui.editorGrid}>
                    <div className={ui.formSections}>
                        <div className={ui.panel}>
                            <ManagerApprovalTests tests={tests} selected={selected} disabled={saving} onChange={value => { setSelected(value); setNotice(''); setConfirmed(false); }} />
                            {!sameIds(selected, saved) && <label className={ui.check}>
                                <input type="checkbox" checked={confirmed} disabled={saving} onChange={event => setConfirmed(event.target.checked)} />
                                <span>I understand this change applies to existing results. Removing a test can allow its results to be issued without manager approval unless all-tests approval is enabled.</span>
                            </label>}
                        </div>
                        <div className={ui.saveBar}>
                            <span className={ui.help}>{sameIds(selected, saved) ? 'No unsaved changes.' : 'You have unsaved changes.'}</span>
                            <button type="button" className={ui.primary} disabled={saving || sameIds(selected, saved) || !confirmed || conflict} onClick={() => void save()}><RiSave3Line size={18} aria-hidden="true" />{saving ? 'Saving…' : 'Save selection'}</button>
                        </div>
                    </div>
                    <aside className={`${ui.panel} ${ui.summary}`}>
                        <h2>How this works</h2>
                        <dl>
                            <div><dt>Selected tests</dt><dd>Need manager approval before results can be issued or printed</dd></div>
                            <div><dt>Other tests</dt><dd>Continue through the usual result workflow</dd></div>
                            <div><dt>Scientist validation</dt><dd>Remains a separate step</dd></div>
                        </dl>
                        <p className={ui.help}>Approval is recorded for the current result version. Changes to results may require a new approval.</p>
                    </aside>
                </div>}
        </>}
    </main>;
}
