import { useEffect, useState } from 'react';
import { customFetch } from '../../Auth/customFetch';
import type { PatientSmsContact } from './PatientSmsRecipientPicker';

export type SmsRecipientReference =
    | { billingId: number }
    | { ascensionId: number }
    | { patientId: number };

type Options = {
    primaryPhone: string | null;
    contacts: PatientSmsContact[];
};

const emptyOptions: Options = { primaryPhone: null, contacts: [] };

export function usePatientSmsRecipientOptions(reference: SmsRecipientReference | null) {
    const [result, setResult] = useState<{
        query: string;
        options: Options;
        selectedPosition: number | null;
        error: string | null;
    }>({ query: '', options: emptyOptions, selectedPosition: null, error: null });
    const query = (() => {
        if (!reference) return '';
        if ('billingId' in reference) return `billingid=${encodeURIComponent(String(reference.billingId))}`;
        if ('ascensionId' in reference) return `ascensionid=${encodeURIComponent(String(reference.ascensionId))}`;
        return `patientid=${encodeURIComponent(String(reference.patientId))}`;
    })();

    useEffect(() => {
        if (!query) return;
        let active = true;
        customFetch(`sms/events/recipient-options?${query}`)
            .then((response) => {
                if (!response?.success) throw new Error(response?.error || 'Unable to load saved SMS contacts');
                if (!active) return;
                const nextOptions: Options = {
                    primaryPhone: response.data?.primaryPhone || null,
                    contacts: Array.isArray(response.data?.contacts) ? response.data.contacts : [],
                };
                setResult({
                    query,
                    options: nextOptions,
                    selectedPosition: !nextOptions.primaryPhone && nextOptions.contacts.length === 1
                        ? nextOptions.contacts[0].position : null,
                    error: null,
                });
            })
            .catch((reason: unknown) => {
                if (active) setResult({
                    query,
                    options: emptyOptions,
                    selectedPosition: null,
                    error: reason instanceof Error ? reason.message : 'Unable to load saved SMS contacts',
                });
            });
        return () => { active = false; };
    }, [query]);

    const current = result.query === query ? result : {
        query,
        options: emptyOptions,
        selectedPosition: null,
        error: null,
    };
    const setSelectedPosition = (position: number) => {
        setResult(previous => previous.query === query ? { ...previous, selectedPosition: position } : previous);
    };

    return {
        ...current.options,
        selectedPosition: current.selectedPosition,
        setSelectedPosition,
        loading: Boolean(query) && result.query !== query,
        error: current.error,
    };
}
