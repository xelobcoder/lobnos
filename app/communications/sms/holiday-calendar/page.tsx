"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { RiCalendarEventLine, RiRefreshLine, RiArrowRightLine } from "@remixicon/react";
import PatientFiltered from "../../../../components/accessories/SectorFileringComponents/CustomerFiltering";
import { customFetch, customPost } from "../../../../components/Auth/customFetch";
import { useApplication } from "../../../../components/Auth/useApplicationContext";
import { smsCapabilities, smsError, smsStatusLabels } from "../../../../lib/sms";
import ui from "../../../../components/Billing/billing-strategy/StrategyWorkspace.module.css";
import styles from "../jobs/compose.module.css";

type Patient = { id: number; name: string };
type HolidayEntry = {
  id: number;
  name: string;
  holidayDate: string;
  localSendTime: string;
  timezone: string;
  audienceMode: "all" | "selected";
  mode: "automatic" | "manual";
  status: string;
  templateId: number | null;
  hasCustomMessage: boolean;
  delivery: null | {
    jobId: number;
    jobStatus: string;
    dispatchState: string;
    scheduledAt: string | null;
  };
};
type HolidayDetail = HolidayEntry & { selectedPatientIds: number[]; customBody?: string | null };
type HolidayReview = {
  holidayId: number;
  action: "schedule" | "send";
  reviewFingerprint: string;
  recipientCount: number;
  excluded: number;
  duplicates: number;
  segmentCount: number | null;
  sandbox: boolean;
};

const pageSize = 100;
const localDate = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const localTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Accra";
async function fetchHolidayEntries(): Promise<HolidayEntry[]> {
  const all: HolidayEntry[] = [];
  let page = 1;
  let total = 0;
  do {
    const result = await customFetch(`prime/sms-holidays?page=${page}&count=${pageSize}`);
    if (!result || !Array.isArray(result.entries) || !Number.isFinite(Number(result.total))) {
      throw new Error(smsError(result, "Unable to load the holiday calendar"));
    }
    all.push(...result.entries);
    total = Number(result.total);
    page += 1;
  } while (all.length < total);
  return all;
}
async function fetchHolidayTemplates(): Promise<any[]> {
  const result = await customFetch("prime/sms-templates");
  if (!Array.isArray(result)) throw new Error(smsError(result, "Unable to load SMS templates"));
  return result.filter((row) => row.category === "patient");
}

export default function SmsHolidayCalendarPage() {
  const { user } = useApplication();
  const allowed = smsCapabilities(user?.role);
  const [entries, setEntries] = useState<HolidayEntry[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [templateError, setTemplateError] = useState("");
  const [notice, setNotice] = useState("");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [name, setName] = useState("");
  const [holidayDate, setHolidayDate] = useState(localDate());
  const [localSendTime, setLocalSendTime] = useState("09:00");
  const [timezone, setTimezone] = useState(localTimezone());
  const [audienceMode, setAudienceMode] = useState<"all" | "selected">("all");
  const [patients, setPatients] = useState<Patient[]>([]);
  const [mode, setMode] = useState<"automatic" | "manual">("automatic");
  const [messageSource, setMessageSource] = useState<"custom" | "template">("custom");
  const [templateId, setTemplateId] = useState("");
  const [customBody, setCustomBody] = useState("");
  const [review, setReview] = useState<HolidayReview | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [showAllPatients, setShowAllPatients] = useState(false);
  const [patientPickerKey, setPatientPickerKey] = useState(0);
  const [draftId, setDraftId] = useState<number | null>(null);
  const active = useRef(false);
  const reviewRef = useRef<HTMLElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  async function loadEntries() {
    try {
      setEntries(await fetchHolidayEntries());
    } catch (e) {
      setError(smsError(e, "Unable to load the holiday calendar."));
    } finally {
      setLoading(false);
    }
  }

  async function loadTemplates() {
    setTemplateError("");
    setTemplates(await fetchHolidayTemplates());
  }

  useEffect(() => {
    if (!allowed.send) return;
    let active = true;
    void fetchHolidayEntries().then((rows) => {
      if (active) setEntries(rows);
    }).catch((e) => {
      if (active) setError(smsError(e, "Unable to load the holiday calendar."));
    }).finally(() => {
      if (active) setLoading(false);
    });
    void fetchHolidayTemplates().then((rows) => {
      if (active) setTemplates(rows);
    }).catch((e) => {
      if (active) setTemplateError(smsError(e, "Unable to load SMS templates."));
    });
    return () => { active = false; };
  }, [allowed.send]);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  useEffect(() => {
    if (review) reviewRef.current?.focus();
  }, [review]);

  const years = useMemo(() => {
    const values = new Set([String(new Date().getFullYear()), ...entries.map((entry) => entry.holidayDate.slice(0, 4))]);
    return [...values].filter(Boolean).sort((a, b) => Number(b) - Number(a));
  }, [entries]);
  const visibleEntries = useMemo(
    () => entries.filter((entry) => entry.holidayDate.slice(0, 4) === year).sort((a, b) => a.holidayDate.localeCompare(b.holidayDate)),
    [entries, year],
  );
  const selectedTemplate = templates.find((row) => String(row.templateid ?? row.id) === templateId);

  function selectPatients(value: any) {
    const rows = Array.isArray(value) ? value : value?.patient ? [value.patient] : value ? [value] : [];
    const selected = rows
      .map((row) => ({
        id: Number(row.patientid ?? row.id),
        name: row.name || row.fullname || [row.firstname, row.middlename, row.lastname].filter(Boolean).join(" "),
      }))
      .filter((row) => Number.isSafeInteger(row.id) && row.id > 0);
    setPatients((previous) => [...new Map([...previous, ...selected].map((row) => [row.id, row])).values()]);
    if (selected.length) setPatientPickerKey((key) => key + 1);
  }

  function clearDraft() {
    setDraftId(null);
    setName("");
    setHolidayDate(localDate());
    setLocalSendTime("09:00");
    setTimezone(localTimezone());
    setAudienceMode("all");
    setPatients([]);
    setMode("automatic");
    setMessageSource("custom");
    setTemplateId("");
    setCustomBody("");
    setShowAllPatients(false);
    setPatientPickerKey((key) => key + 1);
  }

  async function previewHoliday(holidayId: number, action: "schedule" | "send"): Promise<boolean> {
    setBusy(`preview-${holidayId}`);
    setError("");
    setNotice("");
    setAcknowledged(false);
    try {
      const result = await customPost(`prime/sms-holidays/${holidayId}/preview`, "POST", { action });
      if (!result?.reviewFingerprint || Number(result.holidayId) !== holidayId) {
        throw new Error(smsError(result, "Unable to prepare the holiday SMS review"));
      }
      setReview(result);
      return true;
    } catch (e) {
      setError(smsError(e, "Unable to prepare the holiday SMS review."));
      return false;
    } finally {
      setBusy("");
    }
  }

  async function editDraft(entry: HolidayEntry) {
    if (active.current || entry.status !== "draft") return;
    active.current = true;
    setBusy(`edit-${entry.id}`);
    setError("");
    setNotice("");
    try {
      const result = await customFetch(`prime/sms-holidays/${entry.id}`);
      if (!result || Number(result.id) !== entry.id || !Array.isArray(result.selectedPatientIds)) {
        throw new Error(smsError(result, "Unable to load this holiday draft"));
      }
      const detail = result as HolidayDetail;
      setDraftId(detail.id);
      setName(detail.name);
      setHolidayDate(detail.holidayDate);
      setLocalSendTime(detail.localSendTime);
      setTimezone(detail.timezone);
      setAudienceMode(detail.audienceMode);
      setPatients(detail.selectedPatientIds.map((id) => ({ id: Number(id), name: `Patient #${id}` })));
      setPatientPickerKey((key) => key + 1);
      setMode(detail.mode);
      if (detail.templateId) {
        setMessageSource("template");
        setTemplateId(String(detail.templateId));
        setCustomBody("");
      } else {
        setMessageSource("custom");
        setTemplateId("");
        setCustomBody(detail.customBody || "");
      }
      setReview(null);
      document.getElementById("create-holiday-title")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (e) {
      setError(smsError(e, "Unable to load this holiday draft."));
    } finally {
      active.current = false;
      setBusy("");
    }
  }

  async function createHoliday(event: React.FormEvent) {
    event.preventDefault();
    if (active.current) return;
    active.current = true;
    setBusy("create");
    setError("");
    setNotice("");
    try {
      if (audienceMode === "selected" && !patients.length) throw new Error("Select at least one patient.");
      if (messageSource === "template" && !templateId) throw new Error("Choose a patient SMS template.");
      if (messageSource === "custom" && !customBody.trim()) throw new Error("Write a holiday SMS message.");
      const payload = {
        name: name.trim(),
        holidayDate,
        localSendTime,
        timezone: timezone.trim(),
        audienceMode,
        ...(audienceMode === "selected" ? { selectedPatientIds: patients.map((patient) => patient.id) } : {}),
        mode,
        ...(messageSource === "template" ? { templateId: Number(templateId) } : { customBody: customBody.trim() }),
      };
      let id = draftId;
      if (draftId) {
        const result = await customPost(`prime/sms-holidays/${draftId}`, "PUT", payload);
        if (Number(result?.updated) < 1) throw new Error(smsError(result, "The holiday draft update could not be confirmed."));
      } else {
        const result = await customPost("prime/sms-holidays", "POST", payload);
        id = Number(result?.id);
        if (!Number.isSafeInteger(id) || id <= 0 || result?.status !== "draft") {
          throw new Error(smsError(result, "The holiday draft could not be confirmed."));
        }
        setDraftId(id);
      }
      setYear(holidayDate.slice(0, 4));
      await loadEntries();
      if (await previewHoliday(id!, mode === "automatic" ? "schedule" : "send")) clearDraft();
    } catch (e) {
      setError(smsError(e, "Unable to create the holiday SMS."));
    } finally {
      active.current = false;
      setBusy("");
    }
  }

  async function confirmQueue() {
    if (!review || !acknowledged || active.current) return;
    active.current = true;
    setBusy("queue");
    setError("");
    try {
      const endpoint = review.action === "schedule" ? "schedule" : "send";
      const result = await customPost(`prime/sms-holidays/${review.holidayId}/${endpoint}`, "POST", {
        reviewFingerprint: review.reviewFingerprint,
      });
      if (!Number.isSafeInteger(Number(result?.jobId)) || Number(result.jobId) <= 0) {
        throw new Error(smsError(result, "The holiday SMS queue status could not be confirmed."));
      }
      setNotice(
        review.action === "schedule"
          ? `Holiday SMS scheduled. Job #${result.jobId}; scheduling does not confirm delivery.`
          : `Holiday SMS queued. Job #${result.jobId}; queueing does not confirm delivery.`,
      );
      setReview(null);
      setAcknowledged(false);
      await loadEntries();
    } catch (e) {
      setError(smsError(e, "Unable to queue the holiday SMS."));
    } finally {
      active.current = false;
      setBusy("");
    }
  }

  async function cancelHoliday(entry: HolidayEntry) {
    if (active.current || !window.confirm(`Cancel the holiday SMS for "${entry.name}"?`)) return;
    active.current = true;
    setBusy(`cancel-${entry.id}`);
    setError("");
    setNotice("");
    try {
      const result = await customPost(`prime/sms-holidays/${entry.id}/cancel`, "POST", {});
      if (result?.cancelled !== true) throw new Error(smsError(result, "The holiday SMS cancellation could not be confirmed."));
      setNotice(`"${entry.name}" was cancelled.`);
      await loadEntries();
    } catch (e) {
      setError(smsError(e, "Unable to cancel the holiday SMS."));
    } finally {
      active.current = false;
      setBusy("");
    }
  }

  if (!allowed.send) return <div role="alert" className="alert alert-info">You do not have permission to manage holiday SMS.</div>;
  const displayedPatients = showAllPatients ? patients : patients.slice(0, 8);

  return (
    <div className={`${ui.workspace} ${styles.workspace}`}>
      <header className={ui.header}>
        <div className={ui.heading}>
          <span className={ui.icon}><RiCalendarEventLine size={24} aria-hidden="true" /></span>
          <div>
            <span className={ui.eyebrow}>Communications / SMS</span>
            <h1>Holiday SMS Calendar</h1>
            <p>Create a holiday greeting, choose its audience and either schedule it or send it manually.</p>
          </div>
        </div>
        <div className={ui.actions}>
          <Link className={ui.secondary} href="/communications/sms/jobs/list">SMS jobs</Link>
          <button type="button" className={ui.secondary} disabled={loading || !!busy} onClick={() => { setLoading(true); setError(""); void loadEntries(); }}>
            <RiRefreshLine size={17} aria-hidden="true" /> Refresh
          </button>
        </div>
      </header>

      {error && <div ref={errorRef} tabIndex={-1} role="alert" className={ui.error}>{error}</div>}
      {notice && <div role="status" className={ui.success}>{notice}</div>}

      {review && (
        <section ref={reviewRef} tabIndex={-1} className={ui.panel} aria-label="Holiday SMS review">
          <div className={ui.sectionTitle}>
            <div><h2>Review holiday SMS</h2><p className={ui.help}>Review the audience count and confirm. No message is sent before confirmation.</p></div>
            <button type="button" className={ui.secondary} disabled={!!busy} onClick={() => { setReview(null); setAcknowledged(false); }}>Close review</button>
          </div>
          {review.sandbox && <p role="status" className="alert alert-info">Sandbox mode is active; recipients will not receive mobile messages.</p>}
          <dl className={styles.reviewNumbers}>
            <div><dt>Eligible recipients</dt><dd>{review.recipientCount}</dd></div>
            <div><dt>SMS segments</dt><dd>{review.segmentCount ?? "Previously queued"}</dd></div>
            <div><dt>Contacts excluded</dt><dd>{review.excluded}</dd></div>
            <div><dt>Duplicate contacts excluded</dt><dd>{review.duplicates}</dd></div>
          </dl>
          <label className="d-flex gap-2 align-items-start my-3">
            <input className="form-check-input" type="checkbox" checked={acknowledged} disabled={!!busy} onChange={(event) => setAcknowledged(event.target.checked)} />
            <span>I reviewed the holiday, audience count and delivery action.</span>
          </label>
          <button type="button" className={ui.primary} disabled={!!busy || !acknowledged || review.recipientCount < 1} onClick={() => void confirmQueue()}>
            <RiArrowRightLine size={18} aria-hidden="true" />
            {busy === "queue" ? "Queueing…" : review.action === "schedule" ? "Confirm schedule" : "Confirm and send now"}
          </button>
        </section>
      )}

      <section className={ui.panel} aria-labelledby="create-holiday-title">
        <h2 id="create-holiday-title">Add a holiday</h2>
        <p className={ui.help}>Automatic holidays are queued for the local date and time you choose. Manual holidays are only queued after you explicitly confirm sending.</p>
        <form onSubmit={createHoliday}>
          <fieldset disabled={!!busy}>
            <div className={ui.fields}>
              <label className={ui.field}>Holiday name *
                <input required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Founders Day" />
              </label>
              <label className={ui.field}>Holiday date *
                <input required type="date" value={holidayDate} onChange={(event) => setHolidayDate(event.target.value)} />
              </label>
              <label className={ui.field}>Local send time *
                <input required type="time" value={localSendTime} onChange={(event) => setLocalSendTime(event.target.value)} />
              </label>
              <label className={ui.field}>Time zone *
                <input required maxLength={80} value={timezone} onChange={(event) => setTimezone(event.target.value)} placeholder="Africa/Accra" />
              </label>
              <label className={ui.field}>Audience *
                <select value={audienceMode} onChange={(event) => { setAudienceMode(event.target.value as "all" | "selected"); setPatients([]); }}>
                  <option value="all">All eligible patients with a usable contact</option>
                  <option value="selected">Selected patients</option>
                </select>
              </label>
              <label className={ui.field}>Delivery *
                <select value={mode} onChange={(event) => setMode(event.target.value as "automatic" | "manual")}>
                  <option value="automatic">Schedule automatically</option>
                  <option value="manual">Manual send only</option>
                </select>
              </label>
            </div>

            {audienceMode === "selected" && (
              <div className="mt-3">
                <label className={ui.field}>Select patients *</label>
                <PatientFiltered key={`holiday-patients-${patientPickerKey}`} getSelectedPatient={selectPatients} isDisabled={!!busy} />
                {!!patients.length && (
                  <div className="mt-3">
                    <div className="d-flex justify-content-between align-items-center gap-2">
                      <strong>{patients.length} selected</strong>
                      <button type="button" className="btn btn-sm btn-link text-danger" onClick={() => { setPatients([]); setPatientPickerKey((key) => key + 1); }}>Clear selection</button>
                    </div>
                    <ul className={styles.recipientList}>
                      {displayedPatients.map((patient) => (
                        <li key={patient.id}>
                          <span><strong>{patient.name || `Patient #${patient.id}`}</strong><small>Contact details are validated from the patient record.</small></span>
                          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => { setPatients((current) => current.filter((row) => row.id !== patient.id)); setPatientPickerKey((key) => key + 1); }}>Remove</button>
                        </li>
                      ))}
                    </ul>
                    {patients.length > 8 && <button type="button" className="btn btn-sm btn-link" onClick={() => setShowAllPatients((shown) => !shown)}>{showAllPatients ? "Show fewer" : `Show all ${patients.length}`}</button>}
                  </div>
                )}
              </div>
            )}

            <div className="mt-3">
              <label className={ui.field}>Message source *
                <select value={messageSource} onChange={(event) => setMessageSource(event.target.value as "custom" | "template")}>
                  <option value="custom">Write a custom message</option>
                  <option value="template">Use a patient SMS template</option>
                </select>
              </label>
            </div>
            {messageSource === "template" ? (
              <div className="mt-3">
                {templateError && <div role="alert" className="alert alert-warning">{templateError} <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => void loadTemplates().catch((e) => setTemplateError(smsError(e, "Unable to load SMS templates.")))}>Retry templates</button></div>}
                <label className={ui.field}>Patient SMS template *
                  <select required value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
                    <option value="">Choose a template</option>
                    {templates.map((template) => {
                      const id = String(template.templateid ?? template.id);
                      return <option key={id} value={id}>{template.name}</option>;
                    })}
                  </select>
                </label>
              </div>
            ) : (
              <label className={`${ui.field} mt-3`}>Message *
                <textarea required rows={5} maxLength={5000} value={customBody} onChange={(event) => setCustomBody(event.target.value)} placeholder="Write the holiday greeting to send." />
                <small className={ui.help}>{customBody.length.toLocaleString()} / 5,000 characters. Custom messages are sent literally; use a saved template for patient placeholders.</small>
              </label>
            )}
            {messageSource === "template" && selectedTemplate?.body && (
              <div className={`${styles.messagePreview} mt-3`}><small>Template preview</small><p>{selectedTemplate.body}</p></div>
            )}
            <footer className={`${ui.saveBar} mt-3`}>
              <span className={ui.help}>Creating the draft does not send SMS. You will review and confirm the queue action next.</span>
              <button type="submit" className={ui.primary} disabled={!!busy}>
                <RiArrowRightLine size={18} aria-hidden="true" />{busy === "create" ? "Creating…" : "Create and review"}
              </button>
            </footer>
          </fieldset>
        </form>
      </section>

      <section className={ui.panel} aria-labelledby="holiday-list-title">
        <div className={ui.sectionTitle}>
          <div><h2 id="holiday-list-title">Calendar entries</h2><p className={ui.help}>A queued or scheduled job is not proof of delivery. Use SMS jobs to monitor provider status.</p></div>
          <label className={ui.field}>Calendar year
            <select aria-label="Calendar year" value={year} onChange={(event) => setYear(event.target.value)}>
              {years.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        </div>
        {loading ? <div role="status" className={ui.empty}>Loading holiday calendar…</div> : !visibleEntries.length ? (
          <div className={ui.empty}><RiCalendarEventLine size={34} aria-hidden="true" /><h3>No holidays for {year}</h3><p>Create a holiday above to schedule a greeting or keep it available for manual sending.</p></div>
        ) : (
          <div className={ui.tableWrap} role="region" aria-label="Holiday calendar entries" tabIndex={0}>
            <table className={ui.table}>
              <thead><tr><th>Holiday</th><th>Local schedule</th><th>Audience</th><th>Mode</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {visibleEntries.map((entry) => {
                  const dispatchState = entry.delivery?.dispatchState?.toLowerCase();
                  const canSendNow = entry.status === "scheduled" && dispatchState === "queued" && entry.mode === "automatic";
                  const canReviewDraft = entry.status === "draft";
                  const canCancel = ["draft", "scheduled", "queued"].includes(entry.status) || dispatchState === "queued";
                  return (
                    <tr key={entry.id}>
                      <td><strong>{entry.name}</strong><p>{entry.holidayDate}</p></td>
                      <td>{entry.localSendTime}<p>{entry.timezone}</p></td>
                      <td>{entry.audienceMode === "all" ? "All eligible patients" : "Selected patients"}</td>
                      <td>{entry.mode === "automatic" ? "Automatic" : "Manual"}</td>
                      <td><span className={ui.badge}>{smsStatusLabels[dispatchState || entry.status] || dispatchState || entry.status}</span>{entry.delivery?.jobId && <p>Job #{entry.delivery.jobId}</p>}</td>
                      <td>
                        <div className={ui.actions}>
                          {(canReviewDraft || canSendNow) && (
                            <button type="button" className={ui.secondary} disabled={!!busy} onClick={() => void previewHoliday(entry.id, canReviewDraft && entry.mode === "automatic" ? "schedule" : "send")}>
                              {busy === `preview-${entry.id}` ? "Reviewing…" : canSendNow ? "Send now" : entry.mode === "automatic" ? "Review schedule" : "Review send"}
                            </button>
                          )}
                          {canReviewDraft && <button type="button" className={ui.secondary} disabled={!!busy} onClick={() => void editDraft(entry)}>{busy === `edit-${entry.id}` ? "Opening…" : "Edit draft"}</button>}
                          {canCancel && <button type="button" className={ui.danger} disabled={!!busy} onClick={() => void cancelHoliday(entry)}>Cancel</button>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
