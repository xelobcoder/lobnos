"use client";

import { useEffect, useState } from 'react';
import { Alert, Button, Form, Spinner } from 'react-bootstrap';
import { RiGoogleFill } from '@remixicon/react';
import { handleLogout } from '../Auth/customFetch';
import { errorMessage } from '../../lib/patientPortal';
import { googleChallenge, patientGoogleRequest, type GoogleChallenge } from '../../lib/patientGoogle';
import GoogleIdentityButton from './GoogleIdentityButton';
import styles from './portal.module.css';

type GoogleStatus = { enabled: boolean; linked: boolean | null; googleClientId?: string };

export default function GoogleAccountLink() {
    const [status, setStatus] = useState<GoogleStatus | null>(null);
    const [password, setPassword] = useState('');
    const [flow, setFlow] = useState<GoogleChallenge | null>(null);
    const [busy, setBusy] = useState(false);
    const [loading, setLoading] = useState(true);
    const [revision, setRevision] = useState(0);
    const [notice, setNotice] = useState<{ variant: 'success' | 'danger'; text: string } | null>(null);

    useEffect(() => {
        let active = true;
        void patientGoogleRequest<{ data: GoogleStatus }>('google').then(result => {
            if (!result.data || typeof result.data.enabled !== 'boolean' ||
                (result.data.linked !== null && typeof result.data.linked !== 'boolean') ||
                (result.data.enabled && !result.data.googleClientId)) throw new Error('Invalid Google account status.');
            if (active) setStatus(result.data);
        }).catch(reason => {
            if (active) { setStatus(null); setNotice({ variant: 'danger', text: errorMessage(reason) }); }
        }).finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [revision]);

    useEffect(() => {
        if (!flow) return;
        const timer = setTimeout(() => {
            setFlow(null);
            setNotice({ variant: 'danger', text: 'Google linking expired. Start again.' });
        }, flow.expiresIn * 1000);
        return () => clearTimeout(timer);
    }, [flow]);

    const start = async () => {
        if (busy) return;
        if (!password) { setNotice({ variant: 'danger', text: 'Enter your current password.' }); return; }
        setBusy(true); setNotice(null); setFlow(null);
        try {
            const result = await patientGoogleRequest<{ data: unknown }>('google/link/start', { currentPassword: password });
            setPassword('');
            setFlow(googleChallenge(result.data));
        } catch (reason) { setNotice({ variant: 'danger', text: errorMessage(reason) }); }
        finally { setBusy(false); }
    };

    const complete = async (credential: string) => {
        if (!flow || busy) return;
        const current = flow;
        setFlow(null); setBusy(true); setNotice(null);
        try {
            const result = await patientGoogleRequest<{ data: { linked: boolean } }>('google/link/complete', {
                challenge: current.challenge, credential,
            });
            if (result.data?.linked !== true) throw new Error('The Google account link could not be confirmed.');
            setStatus(previous => previous ? { ...previous, linked: true } : previous);
            setNotice({ variant: 'success', text: 'Google is linked. You can use it to sign in to this facility.' });
        } catch (reason) { setNotice({ variant: 'danger', text: errorMessage(reason) }); }
        finally { setBusy(false); }
    };

    const unlink = async () => {
        if (busy) return;
        if (!password) { setNotice({ variant: 'danger', text: 'Enter your current password.' }); return; }
        setBusy(true); setNotice(null);
        try {
            const result = await patientGoogleRequest<{ data: { linked: boolean; signInAgain: boolean } }>('google/unlink', { currentPassword: password });
            setPassword('');
            if (result.data?.linked !== false || typeof result.data.signInAgain !== 'boolean') throw new Error('The Google account unlink could not be confirmed.');
            setStatus(previous => previous ? { ...previous, linked: false } : previous);
            if (result.data.signInAgain) {
                setNotice({ variant: 'success', text: 'Google was unlinked. Sign in again with your password.' });
                await handleLogout(undefined, '/patient-access/login');
            } else {
                setNotice({ variant: 'success', text: 'Google is not linked to this account.' });
            }
        } catch (reason) { setNotice({ variant: 'danger', text: errorMessage(reason) }); }
        finally { setBusy(false); }
    };

    return <section className={styles.card}>
        <h2 className={styles.cardTitle}><RiGoogleFill size={18} />Google sign-in</h2>
        {notice && <Alert variant={notice.variant} role={notice.variant === 'danger' ? 'alert' : 'status'}>{notice.text}</Alert>}
        {loading ? <p role="status">Loading Google sign-in settings…</p> : !status
            ? <Button variant="outline-secondary" onClick={() => { setNotice(null); setLoading(true); setRevision(value => value + 1); }}>Retry</Button>
            : !status.enabled ? <p className="text-muted mb-0">Google sign-in is not enabled for this portal.</p>
            : <>
                <p className="text-muted">{status.linked
                    ? 'A Google account is linked to your patient portal account.'
                    : 'Link a Google account to sign in without your portal password. Your existing password will still work.'}</p>
                <p className="text-muted small">Changing or resetting your portal password removes the Google link. You can link it again afterward.</p>
                {!flow && <Form.Group className="mb-3">
                    <Form.Label htmlFor="google-current-password">Current portal password</Form.Label>
                    <Form.Control id="google-current-password" type="password" autoComplete="current-password" maxLength={128}
                        value={password} onChange={event => setPassword(event.target.value)} disabled={busy} />
                </Form.Group>}
                {flow && status.googleClientId ? <>
                    <GoogleIdentityButton clientId={status.googleClientId} nonce={flow.nonce}
                        onCredential={credential => void complete(credential)}
                        onError={message => { setFlow(null); setNotice({ variant: 'danger', text: message }); }} />
                    <Button className="mt-2" variant="link" onClick={() => setFlow(null)}>Cancel</Button>
                </> : <Button type="button" variant={status.linked ? 'outline-danger' : 'outline-primary'} disabled={busy}
                    onClick={() => void (status.linked ? unlink() : start())}>
                    {busy && <Spinner size="sm" animation="border" className="me-2" />}
                    {busy ? 'Please wait…' : status.linked ? 'Unlink Google' : 'Link Google account'}
                </Button>}
            </>}
    </section>;
}
