export interface GoogleChallenge {
    challenge: string;
    nonce: string;
    expiresIn: number;
}

export async function patientGoogleRequest<T>(path: string, body?: unknown, request: typeof fetch = fetch): Promise<T> {
    let response: Response;
    try {
        response = await request(`/api/v1/patient-portal/${path}`, {
            method: body === undefined ? 'GET' : 'POST',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(30000),
        });
    } catch {
        throw new Error('Unable to reach the patient portal. Check your connection and try again.');
    }
    let result: unknown;
    try { result = await response.json(); }
    catch { throw new Error('The patient portal returned an invalid response. Please try again.'); }
    if (!result || typeof result !== 'object') throw new Error('The patient portal returned an invalid response. Please try again.');
    const data = result as Record<string, unknown>;
    if (!response.ok || data.status !== 'success') {
        throw new Error(typeof data.message === 'string' ? data.message : 'Google sign-in is unavailable. Please try again.');
    }
    return data as T;
}

export function googleChallenge(value: unknown): GoogleChallenge {
    if (!value || typeof value !== 'object') throw new Error('Invalid Google sign-in response. Please try again.');
    const data = value as Record<string, unknown>;
    if (typeof data.challenge !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(data.challenge) ||
        typeof data.nonce !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(data.nonce) ||
        typeof data.expiresIn !== 'number' || !Number.isFinite(data.expiresIn) || data.expiresIn <= 0 || data.expiresIn > 300) {
        throw new Error('Invalid Google sign-in response. Please try again.');
    }
    return { challenge: data.challenge, nonce: data.nonce, expiresIn: data.expiresIn };
}
