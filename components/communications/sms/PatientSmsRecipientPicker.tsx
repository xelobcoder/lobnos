import React, { useId } from 'react';

export type PatientSmsContact = {
    position: number;
    phone: string;
    relationship: string;
    contactName: string | null;
};

type Props = {
    primaryPhone: string | null;
    contacts: PatientSmsContact[];
    selectedPosition: number | null;
    onChange: (position: number) => void;
    loading?: boolean;
    error?: string | null;
    disabled?: boolean;
};

export default function PatientSmsRecipientPicker({
    primaryPhone,
    contacts,
    selectedPosition,
    onChange,
    loading = false,
    error = null,
    disabled = false,
}: Props) {
    const radioGroup = useId();
    if (loading) return <p role="status">Loading saved SMS contacts…</p>;
    if (error) return <div className="alert alert-danger" role="alert">{error}</div>;
    if (primaryPhone) {
        return <p className="small text-muted mb-2">SMS will be sent to the patient&apos;s primary number: {primaryPhone}.</p>;
    }
    if (!contacts.length) {
        return <div className="alert alert-warning" role="alert">No valid primary number or saved associated contact is available for SMS.</div>;
    }
    return (
        <fieldset disabled={disabled} className="border rounded p-3 mb-3">
            <legend className="float-none w-auto px-2 fs-6">Choose an SMS recipient</legend>
            <p className="small text-muted">The patient has no valid primary number. Choose one of their saved associated contacts.</p>
            {contacts.map((contact) => (
                <label key={contact.position} className="d-flex align-items-start gap-2 mb-2">
                    <input
                        type="radio"
                        name={radioGroup}
                        value={contact.position}
                        checked={selectedPosition === contact.position}
                        onChange={() => onChange(contact.position)}
                    />
                    <span>
                        <strong>{contact.contactName || contact.relationship}</strong>
                        <span className="d-block">{contact.phone}</span>
                        {contact.contactName && <small className="text-muted">{contact.relationship}</small>}
                    </span>
                </label>
            ))}
        </fieldset>
    );
}
