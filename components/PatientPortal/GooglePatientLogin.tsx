"use client";

import { useEffect, useState } from 'react';
import { Alert } from 'react-bootstrap';
import { catalogLoginDestination } from '../../lib/catalogAppointmentSelection';
import { errorMessage } from '../../lib/patientPortal';
import { establishPatientSession } from '../../lib/patientPortalSession';
import { googleChallenge, patientGoogleRequest, type GoogleChallenge } from '../../lib/patientGoogle';
import GoogleIdentityButton from './GoogleIdentityButton';
import { accessStyles as styles } from './PatientAccessShell';

type Flow = GoogleChallenge & { clientId: string; facility: string };

export default function GooglePatientLogin() {
    const [facility, setFacility] = useState('');
    const [flow, setFlow] = useState<Flow | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!flow) return;
        const timer = setTimeout(() => {
            setFlow(null);
            setError('Google sign-in expired. Start again.');
        }, flow.expiresIn * 1000);
        return () => clearTimeout(timer);
    }, [flow]);

    const start = async () => {
        if (busy) return;
        const selectedFacility = facility.trim();
        if (!selectedFacility) { setError('Enter your facility code.'); return; }
        setBusy(true); setError(''); setFlow(null);
        try {
            const result = await patientGoogleRequest<{ data: { googleClientId?: string } }>('public/google/start', { facility: selectedFacility });
            if (!result.data?.googleClientId) throw new Error('Google sign-in is not available for this facility.');
            setFlow({ ...googleChallenge(result.data), facility: selectedFacility, clientId: result.data.googleClientId });
        } catch (reason) { setError(errorMessage(reason)); }
        finally { setBusy(false); }
    };

    const complete = async (credential: string) => {
        if (!flow || busy) return;
        const current = flow;
        setFlow(null); setBusy(true); setError('');
        try {
            const result = await patientGoogleRequest<Record<string, unknown>>('public/google/complete', {
                facility: current.facility, challenge: current.challenge, credential,
            });
            const context = await establishPatientSession(result);
            try { localStorage.setItem('applicationsettings', JSON.stringify(context)); } catch { /* Session remains available from the server. */ }
            let destination = '/patientportal';
            try { destination = catalogLoginDestination(sessionStorage); } catch { /* Continue to the portal. */ }
            window.location.assign(destination);
        } catch (reason) { setError(errorMessage(reason)); }
        finally { setBusy(false); }
    };

    return <details className="mt-3">
        <summary>Sign in with Google</summary>
        <p className="small text-muted mt-2">First link Google in your patient account. Then enter your facility code to sign in.</p>
        {error && <Alert variant="danger" role="alert">{error}</Alert>}
        <div className={styles.formGroup}>
            <label htmlFor="google-facility" className={styles.formLabel}>Facility code</label>
            <input id="google-facility" className={styles.formInput} value={facility} maxLength={80}
                onChange={event => { setFacility(event.target.value); setFlow(null); setError(''); }} disabled={busy} />
        </div>
        {flow ? <GoogleIdentityButton clientId={flow.clientId} nonce={flow.nonce}
            onCredential={credential => void complete(credential)} onError={message => { setFlow(null); setError(message); }} />
            : <button type="button" className="btn btn-outline-secondary" onClick={() => void start()} disabled={busy}>
                {busy ? 'Please wait…' : 'Continue with Google'}
            </button>}
    </details>;
}
