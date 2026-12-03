"use client";

import { useRef, useState } from "react";
import { customPost } from "../../Auth/customFetch";
import { roleAllowed } from "../../Auth/roles";
import { notifyAmrSettingChanged, useAmrSetting } from "../../Auth/useAmrSetting";

export default function AmrSettings({ role, tenantId }: { role: unknown; tenantId: unknown }) {
    const { status, refresh } = useAmrSetting(tenantId);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const lock = useRef(false);
    const authorized = roleAllowed(role, ["admin"]);

    async function change(enabled: boolean) {
        if (lock.current) return;
        lock.current = true;
        setSaving(true); setError(""); setMessage("");
        try {
            const response = await customPost("applicationsettings/amr", "PUT", { enabled });
            if (response?.success !== true) throw new Error(response?.message || "Unable to save AMR setting.");
            const confirmed = await refresh();
            notifyAmrSettingChanged();
            if (confirmed !== (enabled ? "enabled" : "disabled")) throw new Error("Saved, but the AMR setting could not be confirmed. Retry.");
            setMessage(`AMR ${enabled ? "enabled" : "disabled"}.`);
        } catch (e) {
            setError(e instanceof Error ? e.message : "Unable to save AMR setting.");
        } finally {
            lock.current = false; setSaving(false);
        }
    }

    return <section className="card p-3 mb-4" aria-labelledby="amr-settings-heading">
        <h2 id="amr-settings-heading" className="h5">AMR surveillance and result entry</h2>
        <p className="small">Disabling AMR preserves existing isolate data. Legacy drug results remain available. Unsaved AMR drafts must be saved after re-enabling.</p>
        {status === "error" && <div role="alert" className="alert alert-danger">Unable to load AMR setting. <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => void refresh()}>Retry</button></div>}
        {error && <div role="alert" className="alert alert-danger">{error}</div>}
        {message && <div role="status" className="alert alert-success">{message}</div>}
        <label className="form-check form-switch">
            <input className="form-check-input" type="checkbox" checked={status === "enabled"} disabled={!authorized || saving || status === "loading" || status === "error"} onChange={event => void change(event.target.checked)} />
            <span className="form-check-label">{status === "loading" ? "Loading AMR setting…" : status === "error" ? "AMR setting unavailable" : status === "enabled" ? "AMR enabled" : "AMR disabled"}</span>
        </label>
        {!authorized && <small>Only an administrator can change this setting.</small>}
    </section>;
}
