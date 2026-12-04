"use client";

import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';

declare global {
    interface Window {
        google?: {
            accounts: {
                id: {
                    initialize: (config: {
                        client_id: string;
                        nonce: string;
                        auto_select: boolean;
                        callback: (response: { credential?: string }) => void;
                    }) => void;
                    renderButton: (element: HTMLElement, options: { theme: string; size: string; text: string }) => void;
                };
            };
        };
    }
}

export default function GoogleIdentityButton({ clientId, nonce, onCredential, onError }: {
    clientId: string;
    nonce: string;
    onCredential: (credential: string) => void;
    onError: (message: string) => void;
}) {
    const [ready, setReady] = useState(false);
    const element = useRef<HTMLDivElement>(null);
    const callbacks = useRef({ onCredential, onError });
    useEffect(() => { callbacks.current = { onCredential, onError }; }, [onCredential, onError]);

    useEffect(() => {
        if (!ready || !element.current) return;
        const google = window.google?.accounts.id;
        if (!google) {
            callbacks.current.onError('Google sign-in could not be loaded. Please try again.');
            return;
        }
        let active = true;
        let used = false;
        try {
            google.initialize({
                client_id: clientId, nonce, auto_select: false,
                callback: response => {
                    if (!active || used) return;
                    used = true;
                    if (typeof response.credential !== 'string' || !response.credential) {
                        callbacks.current.onError('Google did not return a sign-in credential. Please try again.');
                        return;
                    }
                    callbacks.current.onCredential(response.credential);
                },
            });
            element.current.replaceChildren();
            google.renderButton(element.current, { theme: 'outline', size: 'large', text: 'continue_with' });
        } catch {
            callbacks.current.onError('Google sign-in could not be started. Please try again.');
        }
        return () => { active = false; };
    }, [clientId, nonce, ready]);

    return <>
        <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive"
            onReady={() => setReady(true)} onError={() => callbacks.current.onError('Google sign-in could not be loaded. Check your connection and try again.')} />
        <div ref={element} aria-label="Continue with Google" />
        {!ready && <p role="status">Loading Google sign-in…</p>}
    </>;
}
