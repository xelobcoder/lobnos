"use client"
import NewAppointment from '../../../components/appointments/newAppointmentModal'
import { Tab, Tabs } from 'react-bootstrap'
import PreviousAppointments from '../../../components/appointments/previousAppointments'
import { useSearchParams } from 'next/navigation'
import PrimeBreadcrumb from '../../../components/accessories/PrimeBreadCrumb'
import { RiCalendarEventLine } from '@remixicon/react'
import styles from '../../../components/appointments/booking.module.css'

export default function BookAppointment() {
    const patientid = useSearchParams().get('patientid');

    const breadcrumbLinks = [
        { href: '/appointments', label: 'Calendar' },
        { href: '/appointments/appointment-list', label: 'Appointment List' },
        { href: '/appointments/book', label: 'New Appointment' }
    ];

    return (
        <section className={styles.page}>
            <PrimeBreadcrumb links={breadcrumbLinks} />
            <header className={styles.header}>
                <div className={styles.heading}>
                    <span className={styles.icon}><RiCalendarEventLine size={24} /></span>
                    <div>
                        <span className={styles.eyebrow}>Appointments / Scheduling</span>
                        <h1>Book an appointment</h1>
                        <p>Choose who the appointment is for, set the details, and select an available time.</p>
                    </div>
                </div>
            </header>
            <Tabs defaultActiveKey="new" className={styles.tabs}>
                <Tab eventKey="new" title="New appointment">
                    <NewAppointment />
                </Tab>
                <Tab disabled={!patientid} eventKey="previous" title="Previous appointments">
                    <PreviousAppointments />
                </Tab>
            </Tabs>
        </section>
    )
}
