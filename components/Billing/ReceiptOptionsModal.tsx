import React, { useState } from 'react';
import { Modal, Button, Row, Col, Card, Spinner } from 'react-bootstrap';
import { customFetch, customFetchMutation } from '../Auth/customFetch';
import { toast } from 'react-toastify';
import { useRouter } from 'next/navigation';
import PatientSmsRecipientPicker from '../communications/sms/PatientSmsRecipientPicker';
import { usePatientSmsRecipientOptions } from '../communications/sms/usePatientSmsRecipientOptions';

interface ReceiptModalProps {
    open: boolean;
    close: () => void;
    patientid: number;
    billingid: number;
    navigateAfterSms?: boolean;
}

export default function ReceiptOptionsModal({ open, close, billingid, patientid, navigateAfterSms = true }: ReceiptModalProps) {
    const [isEmailLoading, setIsEmailLoading] = useState(false); 
    const [isEmailSent, setIsEmailSent] = useState(false);
    const router = useRouter();
    const {
        primaryPhone, contacts, selectedPosition, setSelectedPosition, loading: contactsLoading, error: contactsError,
    } = usePatientSmsRecipientOptions(billingid > 0 ? { billingId: billingid } : null);
    const cardStyle = {
        width: '75px',
        height: '50px',
        transition: 'transform 0.2s, box-shadow 0.2s',
        cursor: 'pointer',
        backgroundColor: '#f8f9fa',
    };

    const handlePrintClick = (ispos: boolean = false) => {
        if (!billingid) return;
        window.open(`/billing/cash-collection/pos-receipt-test?billingid=${billingid}&&is_pos=${ispos}`);
       
    };

    const handleEmailClick = async () => {
        if (!billingid) return;

        setIsEmailLoading(true); // Start loading
        setIsEmailSent(false); // Reset success state

        try {
            const response = await customFetch(`billing/send/receipt/email/${patientid}/${billingid}`);
            const { status } = response;

            if (status && status === true) {
                toast.success('Receipt delivered via email successfully');
                setIsEmailSent(true); 
                setTimeout(() => {
                    close();
                    // Navigate back to multi billing page
                    router.push(`/billing/patientid/${patientid}/multi/1`);
                }, 2000);
            } else {
                toast.error('Receipt via email failed');
            }
        } catch (error) {
            toast.error('An error occurred while sending the email');
        } finally {
            setIsEmailLoading(false);
        }
    };

    const [smsAction, setSmsAction] = useState<'payment' | 'billing' | null>(null);
    const [smsQueued, setSmsQueued] = useState(false);
    const handleSMSClick = async (action: 'payment' | 'billing') => {
        if (!billingid) return;
        if (!primaryPhone && selectedPosition === null) return;
        setSmsAction(action);
        try {
            const query = `billingid=${billingid}${selectedPosition !== null ? `&recipientPosition=${selectedPosition}` : ''}`;
            const response = action === 'payment'
                ? await customFetch(`sms/events/trigger/payment-made?${query}`)
                : await customFetchMutation(`sms/events/trigger/billing?${query}`, 'POST', {
                    ...(selectedPosition !== null ? { recipientPosition: selectedPosition } : {}),
                });
            if (!response?.success) throw new Error(response?.error || 'SMS was not queued');
            if (response?.success) {
                setSmsQueued(true);
                toast.success(action === 'payment' ? 'Payment confirmation SMS queued' : 'Billing SMS queued');
                setTimeout(() => {
                    close();
                    if (navigateAfterSms) router.push(`/billing/patientid/${patientid}/multi/1`);
                }, 2000);
            }
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'SMS could not be queued');
        } finally {
            setSmsAction(null);
        }
    };

    return (
        <>
            <Modal backdrop="static" show={open} onHide={close} size={"md" as any}>
                <Modal.Header closeButton>
                    <Modal.Title className="fs-5">Send Receipt via</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <Row className="g-3">
                        {/* <Col md={3}>
                            <Card
                                className="h-100 text-center pls-color"
                                style={cardStyle}
                                onClick={handleEmailClick}
                                onMouseEnter={(e) => {
                                    e.currentTarget.style.transform = 'scale(1.05)';
                                    e.currentTarget.style.boxShadow = '0 4px 8px rgba(0, 0, 0, 0.1)';
                                }}
                                onMouseLeave={(e) => {
                                    e.currentTarget.style.transform = 'scale(1)';
                                    e.currentTarget.style.boxShadow = 'none';
                                }}
                            >
                                <Card.Body className="d-flex flex-column align-items-center justify-content-center p-1">
                                    {isEmailLoading ? (
                                        <Spinner animation="border" size="sm" />
                                    ) : isEmailSent ? (
                                        <svg
                                            xmlns="http://www.w3.org/2000/svg"
                                            width="16"
                                            height="16"
                                            viewBox="0 0 24 24"
                                            fill="none"
                                            stroke="green"
                                            strokeWidth="2"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                        >
                                            <path d="M20 6L9 17l-5-5" />
                                        </svg>
                                    ) : (
                                        <svg
                                            xmlns="http://www.w3.org/2000/svg"
                                            width="16"
                                            height="16"
                                            viewBox="0 0 24 24"
                                            fill="none"
                                            stroke="currentColor"
                                            strokeWidth="2"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                        >
                                            <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                                            <polyline points="22,6 12,13 2,6" />
                                        </svg>
                                    )}
                                    <div className="mb-0" style={{ fontSize: '0.7rem' }}>Email</div>
                                </Card.Body>
                            </Card>
                        </Col> */}
                        <Col md={3}>
                            <Card className="h-100 text-center pls-color" style={cardStyle}>
                                <Card.Body className="d-flex flex-column align-items-center justify-content-center p-1">
                                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
                                    </svg>
                                    <div className="mb-0" style={{ fontSize: '0.7rem' }}>SMS</div>
                                </Card.Body>
                            </Card>
                        </Col>
                        <Col md={3}>
                            <Card
                                className="h-100 text-center pls-color"
                                style={cardStyle}
                                onClick={() => handlePrintClick(true)}
                                onMouseEnter={(e) => {
                                    e.currentTarget.style.transform = 'scale(1.05)';
                                    e.currentTarget.style.boxShadow = '0 4px 8px rgba(0, 0, 0, 0.1)';
                                }}
                                onMouseLeave={(e) => {
                                    e.currentTarget.style.transform = 'scale(1)';
                                    e.currentTarget.style.boxShadow = 'none';
                                }}
                            >
                                <Card.Body className="d-flex flex-column align-items-center justify-content-center p-1">
                                    <svg
                                        xmlns="http://www.w3.org/2000/svg"
                                        width="16"
                                        height="16"
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="2"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    >
                                        <path d="M6 2v14a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V2H6z" />
                                        <path d="M4 2h16v16H4z" />
                                        <path d="M10 6h4" />
                                        <path d="M10 10h4" />
                                        <path d="M10 14h4" />
                                    </svg>
                                    <div className="mb-0" style={{ fontSize: '0.7rem' }}>Print Out Pos</div>
                                </Card.Body>
                            </Card>
                        </Col>
                        <Col md={3}>
                            <Card
                                className="h-100 text-center pls-color"
                                style={cardStyle}
                                onClick={() => handlePrintClick(false)}
                                onMouseEnter={(e) => {
                                    e.currentTarget.style.transform = 'scale(1.05)';
                                    e.currentTarget.style.boxShadow = '0 4px 8px rgba(0, 0, 0, 0.1)';
                                }}
                                onMouseLeave={(e) => {
                                    e.currentTarget.style.transform = 'scale(1)';
                                    e.currentTarget.style.boxShadow = 'none';
                                }}
                            >
                                <Card.Body className="d-flex flex-column align-items-center justify-content-center p-1">
                                    <svg
                                        xmlns="http://www.w3.org/2000/svg"
                                        width="16"
                                        height="16"
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="2"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    >
                                        <path d="M6 2v14a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V2H6z" />
                                        <path d="M4 2h16v16H4z" />
                                        <path d="M10 6h4" />
                                        <path d="M10 10h4" />
                                        <path d="M10 14h4" />
                                    </svg>
                                    <div className="mb-0" style={{ fontSize: '0.7rem' }}>Print Out A4</div>
                                </Card.Body>
                            </Card>
                        </Col>
                    </Row>
                    <PatientSmsRecipientPicker
                        primaryPhone={primaryPhone}
                        contacts={contacts}
                        selectedPosition={selectedPosition}
                        onChange={setSelectedPosition}
                        loading={contactsLoading}
                        error={contactsError}
                    />
                    <div className="d-flex flex-wrap gap-2">
                        <Button variant="primary" disabled={smsQueued || contactsLoading || !!contactsError || (!primaryPhone && selectedPosition === null) || smsAction !== null} onClick={() => void handleSMSClick('payment')}>
                            {smsAction === 'payment' ? <><Spinner animation="border" size="sm" className="me-2" />Queueing…</> : 'Send payment confirmation SMS'}
                        </Button>
                        {!primaryPhone && <Button variant="outline-primary" disabled={smsQueued || contactsLoading || !!contactsError || selectedPosition === null || smsAction !== null} onClick={() => void handleSMSClick('billing')}>
                            {smsAction === 'billing' ? <><Spinner animation="border" size="sm" className="me-2" />Queueing…</> : 'Send billing SMS'}
                        </Button>}
                    </div>
                </Modal.Body>
                <Modal.Footer>
                    <Button variant="secondary" className="btn-sm" onClick={close}>
                        Close
                    </Button>
                </Modal.Footer>
            </Modal>
        </>
    );
}