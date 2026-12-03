'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { RiArrowLeftLine, RiContactsLine, RiSave3Line, RiShieldCheckLine } from '@remixicon/react';
import { customFetch, customFetchMutation } from '../../../../components/Auth/customFetch';
import { useApplicationSettings } from '../../../../components/Auth/useApplicationContext';
import { roleAllowed } from '../../../../components/Auth/roles';
import ui from '../../../../components/Billing/billing-strategy/StrategyWorkspace.module.css';
import styles from '../FacilitySettingsWorkspace.module.css';

const endpoint = 'applicationsettings/registration/contact-requirement';

export default function RegistrationFieldsSettings() {
    const { applicationsettings } = useApplicationSettings();
    const canManage = roleAllowed(applicationsettings?.user?.role, ['admin']);
    const [required, setRequired] = useState(false);
    const [saved, setSaved] = useState<boolean | null>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [retry, setRetry] = useState(0);
    const lock = useRef(false);

    useEffect(() => {
        let active = true;
        customFetch(endpoint).then(response => {
            if (response?.status !== 'success' || typeof response?.result?.requirePatientContactNumber !== 'boolean') {
                throw new Error(response?.message || 'Unable to load registration contact settings.');
            }
            if (active) {
                setRequired(response.result.requirePatientContactNumber);
                setSaved(response.result.requirePatientContactNumber);
            }
        }).catch((err: unknown) => {
            if (active) setError(err instanceof Error ? err.message : 'Unable to load registration contact settings.');
        }).finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [retry]);

    async function save() {
        if (lock.current || loading || saved === null || !canManage) return;
        lock.current = true;
        setSaving(true);
        setError('');
        setSuccess('');
        try {
            const response = await customFetchMutation(endpoint, 'PUT', { requirePatientContactNumber: required });
            if (response?.status !== 'success' || typeof response?.result?.requirePatientContactNumber !== 'boolean') {
                throw new Error(response?.message || 'Unable to save registration contact settings.');
            }
            setRequired(response.result.requirePatientContactNumber);
            setSaved(response.result.requirePatientContactNumber);
            setSuccess('Registration contact settings saved.');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Unable to save registration contact settings.');
        } finally {
            lock.current = false;
            setSaving(false);
        }
    }

    return <main className={ui.workspace}>
        <header className={ui.header}>
            <div className={ui.heading}>
                <span className={ui.icon}><RiContactsLine size={24} aria-hidden="true" /></span>
                <div>
                    <span className={ui.eyebrow}>Facility configuration</span>
                    <h1>Registration contact</h1>
                    <p>Decide whether a phone number is required when registering a new patient.</p>
                </div>
            </div>
            <Link href="/settings/applicationsettings" className={ui.secondary}>
                <RiArrowLeftLine size={18} aria-hidden="true" /> Application settings
            </Link>
        </header>

        {error && <div className={ui.error} role="alert">
            <span>{error}</span>
            {saved === null && <button className={ui.secondary} type="button" disabled={loading} onClick={() => { setError(''); setLoading(true); setRetry(value => value + 1); }}>Retry loading</button>}
        </div>}
        {success && <div className={ui.success} role="status">{success}</div>}

        <div className={ui.editorGrid}>
            <div className={ui.formSections}>
                <section className={ui.panel} aria-labelledby="contact-setting-heading" aria-busy={loading}>
                    <div className={ui.sectionTitle}>
                        <div>
                            <h2 id="contact-setting-heading">Contact requirement</h2>
                            <p className={ui.help}>This policy applies to new patient registrations at your facility.</p>
                        </div>
                        {saved !== null && <span className={ui.badge}>{required ? 'Required' : 'Optional'}</span>}
                    </div>
                    {loading ? <p className={ui.help} role="status">Loading contact settings…</p>
                        : saved === null ? <p className={ui.help}>The setting is unavailable until it can be loaded.</p>
                        : <div className={styles.settingChoice}>
                            <label htmlFor="require-contact">
                                <strong>Require a primary phone number</strong>
                                <span className={ui.help}>A primary phone number for the patient or their representative must be provided before registration can be completed.</span>
                            </label>
                            <input id="require-contact" type="checkbox" checked={required} disabled={!canManage || saving} onChange={event => { setRequired(event.target.checked); setSuccess(''); }} />
                        </div>}
                    {!canManage && <p className={`${ui.help} ${styles.spacedTop}`}>Only an administrator can change this setting.</p>}
                </section>
                <div className={ui.saveBar}>
                    <span className={ui.help}>{saved === null ? 'Load the setting before making changes.' : required !== saved ? 'You have unsaved changes.' : 'No unsaved changes.'}</span>
                    <button className={ui.primary} type="button" disabled={!canManage || loading || saving || saved === null || required === saved} onClick={() => void save()}>
                        <RiSave3Line size={18} aria-hidden="true" /> {saving ? 'Saving…' : 'Save changes'}
                    </button>
                </div>
            </div>
            <aside className={`${ui.panel} ${ui.summary}`} aria-label="Contact policy guidance">
                <div className={styles.cardHeading}>
                    <span className={ui.icon}><RiShieldCheckLine size={21} aria-hidden="true" /></span>
                    <div><h2>Policy guidance</h2><p className={ui.help}>What this setting controls</p></div>
                </div>
                <dl>
                    <div><dt>When required</dt><dd>A primary patient or representative phone is needed</dd></div>
                    <div><dt>When optional</dt><dd>New patients may be registered without a phone</dd></div>
                    <div><dt>Existing patients</dt><dd>Existing records are not affected</dd></div>
                </dl>
                <p className={ui.help}>Email or WhatsApp alone does not meet the phone requirement.</p>
            </aside>
        </div>
    </main>;
}
