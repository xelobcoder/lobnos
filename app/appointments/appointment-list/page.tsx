'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { customFetch } from '../../../components/Auth/customFetch';
import dayjs from 'dayjs';
import { Badge, Modal } from 'react-bootstrap';
import { fetchServerSideAppointments } from '../../../components/serverActions/ActionFiltering';
import { useApplication } from '../../../components/Auth/useApplicationContext';
import Loader from '../../../components/isLoading';
import PrimeTable from '../../../components/accessories/Datatables/PrimeTable';
import AppointmentModal from '../../../components/appointments/AppointmentModal';
import SmsReminderModal from '../../../components/appointments/SmsReminderModal';
// import EmailReminderModal from '../../../components/appointments/EmailReminderModal';
import { RiCalendarEventLine, RiMessage2Fill, RiMailFill, RiPhoneFill } from '@remixicon/react';
import styles from './appointment-list.module.css';


type Appointment = {
    refid: number;
    patientid: number;
    lead_id?: number | null;
    duration: number;
    status: string;
    appointment_time: string;
    appointment_date: string;
    inviteMethod: string;
    purpose: string;
    title: string;
    preference: string;
    practioner: number;
    location: string;
    notes: string | null;
    fullpatientid: string;
    designation: string;
    firstname: string;
    email: string;
    dob: string;
    age: number;
    gender: string;
    marital_status: string;
    mobile_number: string;
    appointment_sms_phone?: string | null;
    appointment_sms_shared?: boolean;
    agetype: string;
    occupation: string;
    date: string;
    activation_status: string;
    lastname: string;
    middlename: string;
    organization: string;
    contactpointer: string;
    whatAppcontact: string;
    practioner_name: string;
};

export default function AppointmentList() {
    const router = useRouter();

    const resetReminderModal = () => {
        setShowReminderModal(false);
        setReminderTarget(null);
        setReminderMode('');
        setSendType('now');
        setScheduleDate('');
    };
    const [appointments, setAppointments] = useState<Appointment[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [showModal, setShowModal] = useState(false);
    const [modalMode, setModalMode] = useState<'view' | 'edit'>('view');
    const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null);
    const [showReminderModal, setShowReminderModal] = useState(false);
    const [showSmsModal, setShowSmsModal] = useState(false);
    const [purposeTarget, setPurposeTarget] = useState<Appointment | null>(null);
    // const [showEmailModal, setShowEmailModal] = useState(false);
    const [reminderMode, setReminderMode] = useState<'sms' | 'email' | 'phone' | ''>('');
    const [reminderTarget, setReminderTarget] = useState<Appointment | null>(null);
    const [sendType, setSendType] = useState<'now' | 'schedule'>('now');
    const [scheduleDate, setScheduleDate] = useState('');
    const employeeid = useApplication()?.user?.employeeid;

    useEffect(() => {
        const fetchAppointments = async () => {
            try {
                const response = await customFetch('appointments?page=1&count=10&&employeeid=' + employeeid);
                if (Array.isArray(response)) {
                    setAppointments(response);
                } else {
                    setAppointments([]);
                }
            } catch (error) {
                setAppointments([]);
            } finally {
                setIsLoading(false);
            }
        };
        fetchAppointments();
    }, [employeeid]);

    const getStatusColor = (status: string) => {
        switch (status?.toLowerCase()) {
            case 'confirmed': return 'success';
            case 'pending': return 'warning';
            case 'cancelled': return 'danger';
            default: return 'secondary';
        }
    };

    const statusBodyTemplate = (rowData: Appointment) => (
        <Badge bg={getStatusColor(rowData.status)}>{rowData.status}</Badge>
    );

    const patientBodyTemplate = (rowData: Appointment) => (
        `${rowData.designation || ''} ${rowData.firstname || ''} ${rowData.lastname || ''}`.trim()
    );

    const appointmentPersonTemplate = (rowData: Appointment) => (
        patientBodyTemplate(rowData) ||
        (rowData.patientid ? `Patient #${rowData.patientid}` : rowData.lead_id ? `Lead #${rowData.lead_id}` : 'Patient details unavailable')
    );

    const contactBodyTemplate = (rowData: Appointment) => (
        rowData.inviteMethod?.toLowerCase() === 'sms'
            ? rowData.appointment_sms_phone ?? '-'
            : rowData.appointment_sms_phone || rowData.mobile_number || rowData.whatAppcontact || '-'
    );

    if (isLoading) return <Loader />;

    const columns = [
        { Header: 'Ref ID', accessor: 'refid' },
        {
            Header: 'Patient & contact',
            accessor: 'patient',
            Cell: ({ row }: any) => (
                <div className={styles.patientContact}>
                <strong className={styles.patientName}>{appointmentPersonTemplate(row.original)}</strong>
                    <span className={styles.patientPhone}>{contactBodyTemplate(row.original)}</span>
                </div>
            ),
        },
        { Header: 'Status', accessor: 'status', Cell: ({ row }: any) => statusBodyTemplate(row.original) },
        {
            Header: 'Appointment date & duration',
            accessor: 'appointment_date',
            Cell: ({ row }: any) => (
                <div className={styles.scheduleDetails}>
                    <strong>{dayjs(row.original.appointment_date).format('DD MMM YYYY')}</strong>
                    <span>{row.original.duration ? `${row.original.duration} mins` : 'Duration not set'}</span>
                </div>
            ),
        },
        { Header: 'Time', accessor: 'appointment_time' },
        {
            Header: 'Title & purpose',
            accessor: 'purpose',
            Cell: ({ row }: any) => {
                const title = String(row.original.title || '').trim();
                const purpose = String(row.original.purpose || '').trim();
                return (
                    <div className={styles.appointmentSummary}>
                        <span className={styles.appointmentTitle}>{title || 'Untitled appointment'}</span>
                        <button
                            type="button"
                            className={styles.purposePreview}
                            onClick={() => purpose && setPurposeTarget(row.original)}
                            disabled={!purpose}
                            aria-label={`Read full purpose for appointment ${row.original.refid}`}
                            title={purpose ? 'Open the full appointment purpose' : undefined}>
                            <span className={styles.purposeText}>{purpose || 'No purpose provided'}</span>
                            {purpose && <span className={styles.readMore}>Read more</span>}
                        </button>
                    </div>
                );
            },
        },
        {
            Header: 'Invite & preference',
            accessor: 'inviteMethod',
            Cell: ({ row }: any) => (
                <div className={styles.invitationDetails}>
                    <div>
                        <span className={styles.detailLabel}>Invite</span>
                        <strong className={styles.inviteValue}>{row.original.inviteMethod || 'Not set'}</strong>
                    </div>
                    <div>
                        <span className={styles.detailLabel}>Preference</span>
                        <strong className={styles.preferenceValue}>{row.original.preference || 'Not set'}</strong>
                    </div>
                </div>
            ),
        },
        {
            Header: 'Actions',
            accessor: 'actions',
            disableSortBy: true,
            Cell: ({ row }: any) => {
                const inviteMethod = row.original.inviteMethod?.toLowerCase();
                return (
                    <div className="d-flex gap-2">
                        <button className="btn btn-outline-info btn-sm" onClick={() => handleView(row.original)}>
                            View
                        </button>
                        <button className="btn btn-outline-primary btn-sm" onClick={() => handleEdit(row.original)}>
                            Edit
                        </button>
                        {inviteMethod === 'sms' && (
                            <button className="btn btn-outline-warning btn-sm" onClick={() => handleSendSmsReminder(row.original)}>
                                <RiMessage2Fill /> Send SMS
                            </button>
                        )}
                        {inviteMethod === 'email' && (
                            <button className="btn btn-outline-warning btn-sm" onClick={() => handleSendEmailReminder(row.original)}>
                                <RiMailFill /> Send Email
                            </button>
                        )}
                        {inviteMethod === 'phonecall' && (
                            <button className="btn btn-outline-warning btn-sm" onClick={() => handleLogPhoneCall(row.original)}>
                                <RiPhoneFill /> Phone Call
                            </button>
                        )}
                    </div>
                );
            },
        },
    ];

    const handleView = (appointment: Appointment) => {
        setSelectedAppointment(appointment);
        setModalMode('view');
        setShowModal(true);
    };


    const handleEdit = (appointment: Appointment) => {
        setSelectedAppointment(appointment);
        setModalMode('edit');
        setShowModal(true);
    };


    const handleSendSmsReminder = (appointment: Appointment) => {
        setReminderTarget(appointment);
        setSendType('now');
        setScheduleDate('');
        setShowSmsModal(true);
    };

    const handleSendEmailReminder = (appointment: Appointment) => {
        setReminderTarget(appointment);
        // setShowEmailModal(true);
        alert('Email modal not implemented yet');
    };

    const handleLogPhoneCall = (appointment: Appointment) => {
        const patientName = `${appointment.designation || ''} ${appointment.firstname || ''} ${appointment.lastname || ''}`.trim();
        const queryParams = new URLSearchParams({
            patientid: appointment.patientid.toString(),
            refid: appointment.refid.toString(),
            patientName: patientName,
            appointmentDate: appointment.appointment_date,
            appointmentTime: appointment.appointment_time,
            appointmentPurpose: appointment.purpose || ''
        });

        router.push(`/appointments/phone-call-log?${queryParams.toString()}`);
    };

    const handleSendReminder = (appointment: Appointment) => {
        setReminderTarget(appointment);
        setReminderMode('');
        setSendType('now');
        setScheduleDate('');
        setShowReminderModal(true);
    }; const handleConfirmSendReminder = () => {
        if (reminderTarget) {
            if (sendType === 'now') {
                alert(`Reminder (${reminderMode}) sent now to ${reminderTarget.firstname} ${reminderTarget.lastname}`);
            } else {
                alert(`Reminder (${reminderMode}) scheduled for ${scheduleDate} to ${reminderTarget.firstname} ${reminderTarget.lastname}`);
            }
        }
        resetReminderModal();
    };



    return (
        <main className={styles.page}>
            <header className={styles.header}>
                <div className={styles.heading}>
                    <span className={styles.headerIcon}><RiCalendarEventLine size={24} aria-hidden="true" /></span>
                    <div>
                        <span className={styles.eyebrow}>Appointments / Records</span>
                        <h1>Appointment list</h1>
                        <p>Review scheduled visits, update details, and follow up with patients.</p>
                    </div>
                </div>
                <span className={styles.recordCount}>{appointments.length} on this page</span>
            </header>
            <section className={styles.tablePanel} aria-label="Scheduled appointments">
                <div className={styles.tableHeader}>
                    <div>
                        <h2>Scheduled appointments</h2>
                        <p>Long purposes are shortened in the table. Select one to read it in full.</p>
                    </div>
                </div>
                <PrimeTable column={columns} data={appointments} filtering={true} handleSeverSideProcessing={fetchServerSideAppointments} serverSideFiltering={true} />
            </section>
            <AppointmentModal
                show={showModal}
                onHide={() => setShowModal(false)}
                selectedDate={selectedAppointment ? selectedAppointment.appointment_date : null}
                selectedAppointments={selectedAppointment ? [selectedAppointment] : []}
                editedAppointments={selectedAppointment ? [selectedAppointment] : []}
                modalMode={modalMode}
                setModalMode={setModalMode}
                handleEditChange={() => { }}
                handleSaveChanges={() => { }}
                handleCancelEdit={() => setShowModal(false)}
                formatTime={(t: string) => t}
                getStatusColor={getStatusColor}
            />

            <SmsReminderModal
                show={showSmsModal}
                onHide={() => setShowSmsModal(false)}
                appointment={reminderTarget}
                sendType={sendType}
                setSendType={setSendType}
                scheduleDate={scheduleDate}
                setScheduleDate={setScheduleDate}
                onSend={() => setShowSmsModal(false)}
                disableSend={sendType === 'schedule' && !scheduleDate}
            />
            <Modal show={!!purposeTarget} onHide={() => setPurposeTarget(null)} centered size="lg" aria-labelledby="appointment-purpose-title">
                <Modal.Header closeButton className={styles.modalHeader}>
                    <div>
                        <span className={styles.modalEyebrow}>Appointment #{purposeTarget?.refid}</span>
                        <Modal.Title id="appointment-purpose-title">Appointment details</Modal.Title>
                    </div>
                </Modal.Header>
                <Modal.Body className={styles.modalBody}>
                    <div className={styles.purposeDetails}>
                        <div>
                            <span>Patient</span>
                            <strong>{purposeTarget ? appointmentPersonTemplate(purposeTarget) : ''}</strong>
                        </div>
                        <div>
                            <span>Date and time</span>
                            <strong>{purposeTarget ? `${dayjs(purposeTarget.appointment_date).format('DD MMM YYYY')} · ${purposeTarget.appointment_time || 'Time not set'}` : ''}</strong>
                        </div>
                        <div>
                            <span>Title</span>
                            <strong>{purposeTarget?.title || 'Untitled appointment'}</strong>
                        </div>
                    </div>
                    <p className={styles.fullPurpose}>{purposeTarget?.purpose || 'No purpose provided'}</p>
                </Modal.Body>
                <Modal.Footer>
                    <button type="button" className={styles.closeButton} onClick={() => setPurposeTarget(null)}>Close</button>
                </Modal.Footer>
            </Modal>
        </main>
    );
}
