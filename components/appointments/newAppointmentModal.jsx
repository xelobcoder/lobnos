import PatientFiltering from "../../components/accessories/SectorFileringComponents/CustomerFiltering";
import { useEffect, useState } from "react";
import DatePicker from "react-datepicker";
import Autocomplete from "react-select";

import {
	inviteMethod,
	preferenceOptions,
	APPOINTMENT_DEFAULT_DATA,
	morningSlot,
	afternoonSlot,
	eveningSlot,
	patientData,
	durationOptions,
	handleSubmitForm,
	loadOptions,
	onChangePractioner,
	isWorkflowAppointmentType,
	loadAppointmentServices,
} from "../../lib/appointment";
import { customFetch, getInstitutionUsers, reactSelectCustomStyles } from "../Auth/customFetch";
import SpinningLoading from "../accessories/UIAccessories/spinningLoading";
import { useSearchParams } from "next/navigation";
import AppointmentSlots from "./DisplayAppointmentSlot";
import { toast } from "react-toastify";
import { useApplication } from "../Auth/useApplicationContext";
import styles from "./booking.module.css";

export default function NewAppointment() {
	const [appointment, setAppointment] = useState(APPOINTMENT_DEFAULT_DATA);
	const [patient, setPatient] = useState(patientData);
	const [evening_slots, setEvening] = useState(eveningSlot);
	const [morning, setMorning] = useState(morningSlot);
	const [afternoon, setAfternoon] = useState(afternoonSlot);
	const [employees, setEmployees] = useState([]);
	const [leads, setLeads] = useState([]);
	const [contactType, setContactType] = useState("patient");
	const [isloadingEmployees, setLoadingEmployes] = useState(true);
	const searchParams = useSearchParams();
	const searchedPatientid = searchParams.get("patientid");
	const searchedLeadId = searchParams.get("lead_id");
	const appointmentDate = searchParams.get("appointment_date");
	const appointmentType = searchParams.get("appointment_type");
	const [disableFilter, setDisableFilter] = useState(false);
	const employeeid = useApplication()?.user?.employeeid;
	const [services, setServices] = useState([]);
	const [loadingServices, setLoadingServices] = useState(false);
	const [submitting, setSubmitting] = useState(false);
	const workflowType = isWorkflowAppointmentType(appointment.appointment_type) ? appointment.appointment_type : null;
	const selectedServices = services.filter((service) => (appointment.service_ids || []).includes(service.id));
	const selectedTotal = selectedServices.reduce((sum, service) => sum + (Number(service.price) || 0), 0);
	const selectedLead = leads.find((lead) => String(lead.id) === String(appointment.lead_id));
	const selectedContact = contactType === "patient"
		? [patient.firstname, patient.middlename, patient.lastname].filter(Boolean).join(" ").trim() || (patient.patientid ? `Patient #${patient.patientid}` : "No patient selected")
		: selectedLead
			? [selectedLead.firstname, selectedLead.lastname].filter(Boolean).join(" ").trim() || selectedLead.company_name || selectedLead.contact_person || `Lead #${selectedLead.id}`
			: "No lead selected";
	const appointmentTypeLabel = {
		consultation: "Consultation",
		laboratory: "Laboratory",
		ultrasound: "Ultrasound",
		follow_up: "CRM follow-up"
	}[appointment.appointment_type] || "Consultation";
	const appointmentDateLabel = appointment.appointment_date instanceof Date && !Number.isNaN(appointment.appointment_date.getTime())
		? appointment.appointment_date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" })
		: "Choose a date";
	const appointmentDurationLabel = typeof appointment.duration === "object" && appointment.duration
		? appointment.duration.label
		: `${appointment.duration} minutes`;
	const preferenceLabel = typeof appointment.preference === "object" && appointment.preference
		? appointment.preference.label
		: appointment.preference;

	useEffect(() => {
		if (!workflowType) {
			setServices([]);
			return;
		}
		let active = true;
		setLoadingServices(true);
		loadAppointmentServices(workflowType)
			.then((items) => { if (active) setServices(items); })
			.catch(() => { if (active) toast.error("Services could not be loaded for this appointment type."); })
			.finally(() => { if (active) setLoadingServices(false); });
		return () => { active = false; };
	}, [workflowType]);

	const getSelectedPatient = (value) => {
		if (typeof value == "object" && "patientid" in value) {
			setPatient(value);
		}
	};

	const handleFormSubmit = async (e) => {
		e.preventDefault();
		if (submitting) return;
		if (!employeeid) return toast.error("Employee ID is required to schedule an appointment", { position: "top-center" });
		setSubmitting(true);
		try {
			await handleSubmitForm({
				...appointment,
				patientid: contactType === "patient" ? patient.patientid : null,
				lead_id: contactType === "lead" ? Number(appointment.lead_id) : null,
				service_ids: workflowType ? appointment.service_ids || [] : [],
				employeeid
			}, toast);
		} finally {
			setSubmitting(false);
		}
	};

	useEffect(() => {
		getInstitutionUsers(setEmployees, "logins", setLoadingEmployes);
	}, []);

	useEffect(() => {
		if (searchedPatientid) {
			loadOptions(searchedPatientid, "patientid")
				.then((user) => {
					setPatient(user[0]);
				})
				.catch((err) => {
					console.log(err, "err");
				})
				.finally(() => {
					setDisableFilter(true);
				});
		}
	}, [searchedPatientid]);

	useEffect(() => {
		if (appointmentDate) {
			const [year, month, day] = appointmentDate.split("-").map(Number);
			if (year && month && day) {
				setAppointment((current) => ({ ...current, appointment_date: new Date(year, month - 1, day) }));
			}
		}
		if (appointmentType && ["consultation", "laboratory", "ultrasound", "follow_up"].includes(appointmentType)) {
			setAppointment((current) => ({ ...current, appointment_type: appointmentType }));
		}
		if (searchedLeadId) {
			setContactType("lead");
			setAppointment((current) => ({ ...current, lead_id: Number(searchedLeadId) }));
		}
	}, [appointmentDate, appointmentType, searchedLeadId]);

	useEffect(() => {
		if (contactType !== "lead" || !employeeid) return;
		customFetch(`leads?employeeid=${employeeid}&page=1&count=100&sortby=DESC`)
			.then((response) => {
				const items = response?.data?.data;
				if (response?.success && Array.isArray(items)) setLeads(items);
				else setLeads([]);
			})
			.catch((error) => {
				console.error("Unable to load CRM leads for appointment booking:", error);
				toast.error("CRM leads could not be loaded.");
			});
	}, [contactType, employeeid]);

	const handleSlotClick = (value) => {
		setAppointment({ ...appointment, appointment_time: value });
	};

	return (
		<section className={styles.booking}>
			<div className={styles.layout}>
				<div className={styles.sections}>
					<section className={styles.panel}>
						<div className={styles.sectionHeading}>
							<span className={styles.step}>01</span>
							<div>
								<h2>Appointment setup</h2>
								<p>Choose the workflow and who this booking is for.</p>
							</div>
						</div>
						<div className={styles.fields}>
							<div className={styles.field}>
								<label htmlFor="appointment-type">Appointment workflow</label>
								<select
									id="appointment-type"
									className="form-select"
									value={appointment.appointment_type || "consultation"}
									onChange={(event) => setAppointment({
										...appointment,
										appointment_type: event.target.value,
										billingid: null,
										service_ids: []
									})}>
									<option value="consultation">Consultation</option>
									<option value="laboratory">Laboratory</option>
									<option value="ultrasound">Ultrasound</option>
									<option value="follow_up">CRM follow-up</option>
								</select>
							</div>
							<div className={styles.field}>
								<label htmlFor="appointment-contact-type">Link appointment to</label>
								<select
									id="appointment-contact-type"
									className="form-select"
									value={contactType}
									onChange={(event) => {
										setContactType(event.target.value);
										setPatient(patientData);
										setAppointment((current) => ({
											...current,
											patientid: null,
											lead_id: null,
											billingid: null
										}));
									}}>
									<option value="patient">Patient</option>
									<option value="lead">CRM lead</option>
								</select>
							</div>
							<div className={`${styles.field} ${styles.spanAll}`}>
								{contactType === "patient" ? (
									<>
										<span className={styles.fieldLabel}>Select a patient</span>
										<PatientFiltering getSelectedPatient={getSelectedPatient} isDisabled={disableFilter} />
									</>
								) : (
									<>
										<label htmlFor="appointment-lead">Select a CRM lead</label>
										<select
											id="appointment-lead"
											className="form-select"
											value={appointment.lead_id || ""}
											onChange={(event) => setAppointment({ ...appointment, lead_id: event.target.value ? Number(event.target.value) : null })}>
											<option value="">Select a lead</option>
											{leads.map((lead) => (
												<option key={lead.id} value={lead.id}>
													{[lead.firstname, lead.lastname].filter(Boolean).join(" ") || lead.company_name || lead.contact_person || `Lead #${lead.id}`}
												</option>
											))}
										</select>
										{leads.length === 0 && <small className={styles.help}>No CRM leads were found for your account.</small>}
									</>
								)}
							</div>
							{workflowType && (
								<div className={`${styles.field} ${styles.spanAll}`}>
									<label htmlFor="appointment-services">
										{workflowType === "ultrasound" ? "Ultrasound scans" : "Laboratory tests"} to perform
									</label>
									<Autocomplete
										inputId="appointment-services"
										isMulti
										isLoading={loadingServices}
										styles={reactSelectCustomStyles}
										options={services}
										value={selectedServices}
										getOptionLabel={(option) => `${option.name} — ${Number(option.price || 0).toFixed(2)}`}
										getOptionValue={(option) => String(option.id)}
										onChange={(values) => setAppointment({
											...appointment,
											service_ids: (values || []).map((value) => value.id)
										})}
										placeholder={loadingServices ? "Loading services…" : "Select services"} />
									<small className={styles.help}>
										{selectedServices.length
											? `${selectedServices.length} selected · estimated ${selectedTotal.toFixed(2)} (final price is set at billing)`
											: "Selected services will prefill the bill when this appointment is opened in the workflow."}
									</small>
								</div>
							)}
							{contactType === "patient" && (appointment.appointment_type === "laboratory" || appointment.appointment_type === "ultrasound") && (
								<div className={`${styles.field} ${styles.spanAll}`}>
									<label htmlFor="appointment-billing">Billing ID <span className={styles.optional}>Optional</span></label>
									<input
										id="appointment-billing"
										type="number"
										min="1"
										className="form-control"
										value={appointment.billingid || ""}
										onChange={(event) => setAppointment({
											...appointment,
											billingid: event.target.value ? Number(event.target.value) : null
										})} />
									<small className={styles.help}>Link this booking to an existing patient billing record.</small>
								</div>
							)}
						</div>
					</section>

					<section className={styles.panel}>
						<div className={styles.sectionHeading}>
							<span className={styles.step}>02</span>
							<div>
								<h2>Appointment details</h2>
								<p>Add the practitioner, date and details for the visit.</p>
							</div>
						</div>
						<div className={styles.fields}>
							<div className={styles.field}>
								<label htmlFor="appointment-date">Date of appointment</label>
								<DatePicker
									id="appointment-date"
									className="custom-input"
									selected={appointment.appointment_date}
									onChange={(date) => setAppointment({ ...appointment, appointment_date: date })} />
							</div>
							<div className={styles.field}>
								<label htmlFor="appointment-practitioner">Healthcare practitioner</label>
								<Autocomplete
									inputId="appointment-practitioner"
									styles={reactSelectCustomStyles}
									value={appointment.practioner}
									onChange={(value) => {
										onChangePractioner(value, setAppointment, appointment, setMorning, setAfternoon, setEvening);
									}}
									options={employees || []}
									getOptionLabel={(option) => <span className="text-uppercase">{option.username}</span>}
									getOptionValue={(option) => String(option.employeeid)} />
								{isloadingEmployees && <SpinningLoading color="text-dark" />}
							</div>
							<div className={styles.field}>
								<label htmlFor="appointment-title">Title of appointment</label>
								<input
									id="appointment-title"
									value={appointment.title}
									onChange={(event) => setAppointment({ ...appointment, title: event.target.value })}
									type="text"
									className="form-control" />
							</div>
							<div className={styles.field}>
								<label htmlFor="appointment-duration">Duration</label>
								<Autocomplete
									inputId="appointment-duration"
									styles={reactSelectCustomStyles}
									getOptionLabel={(option) => option.label}
									value={appointment.duration}
									onChange={(value) => setAppointment({ ...appointment, duration: value })}
									options={durationOptions} />
							</div>
							<div className={`${styles.field} ${styles.spanAll}`}>
								<label htmlFor="appointment-purpose">Brief description / purpose</label>
								<textarea
									id="appointment-purpose"
									rows={3}
									className="form-control"
									value={appointment.purpose}
									onChange={(event) => setAppointment({ ...appointment, purpose: event.target.value })} />
							</div>
							<div className={styles.field}>
								<label htmlFor="appointment-preference">Preference</label>
								<Autocomplete
									inputId="appointment-preference"
									value={appointment.preference}
									styles={reactSelectCustomStyles}
									getOptionLabel={(option) => option.label}
									onChange={(value) => setAppointment({ ...appointment, preference: value })}
									options={preferenceOptions} />
							</div>
							<div className={styles.field}>
								<label htmlFor="appointment-invite-method">Invite method</label>
								<Autocomplete
									inputId="appointment-invite-method"
									styles={reactSelectCustomStyles}
									value={appointment.inviteMethod}
									getOptionLabel={(option) => option.label}
									onChange={(value) => setAppointment({ ...appointment, inviteMethod: value })}
									options={inviteMethod} />
							</div>
						</div>
					</section>

					<section className={`${styles.panel} ${styles.availability}`}>
						<div className={styles.sectionHeading}>
							<span className={styles.step}>03</span>
							<div>
								<h2>Choose an available time</h2>
								<p>Select one of the available slots for your chosen date.</p>
							</div>
						</div>
						<div className={styles.slots}>
							<AppointmentSlots handleClick={handleSlotClick} title="Morning" appointment={appointment} slot={morning} />
							<AppointmentSlots handleClick={handleSlotClick} title="Afternoon" appointment={appointment} slot={afternoon} />
							<AppointmentSlots handleClick={handleSlotClick} title="Evening" appointment={appointment} slot={evening_slots} />
						</div>
					</section>
				</div>

				<aside className={`${styles.panel} ${styles.summary}`} aria-label="Appointment summary">
					<div>
						<span className={styles.eyebrow}>Review before booking</span>
						<h2>Appointment summary</h2>
					</div>
					<div className={styles.summaryType}>{appointmentTypeLabel}</div>
					<dl className={styles.summaryList}>
						<div><dt>For</dt><dd>{selectedContact}</dd></div>
						<div><dt>Date</dt><dd>{appointmentDateLabel}</dd></div>
						<div><dt>Time</dt><dd>{appointment.appointment_time || "Choose a time"}</dd></div>
						<div><dt>Practitioner</dt><dd>{appointment.practioner?.username || appointment.practioner?.name || "Not selected"}</dd></div>
						<div><dt>Duration</dt><dd>{appointmentDurationLabel}</dd></div>
						{workflowType && <div><dt>Services</dt><dd>{selectedServices.length ? `${selectedServices.length} selected` : "None selected"}</dd></div>}
						<div><dt>Preference</dt><dd>{preferenceLabel || "Not set"}</dd></div>
					</dl>
					{workflowType && selectedServices.length > 0 && (
						<div className={styles.estimate}>
							<span>Estimated services total</span>
							<strong>{selectedTotal.toFixed(2)}</strong>
							<small>Final price is confirmed during billing.</small>
						</div>
					)}
					<button
						type="button"
						disabled={submitting || (morning.length === 0 && afternoon.length === 0 && evening_slots.length === 0)}
						onClick={handleFormSubmit}
						className={styles.primaryAction}>
						{submitting ? "Scheduling…" : "Schedule appointment"}
					</button>
					<p className={styles.summaryNote}>Review the details above and select a time slot before scheduling.</p>
				</aside>
			</div>
		</section>
	);
}
