'use client';
import { useState, useCallback, useEffect } from "react";
import Badge from 'react-bootstrap/Badge';
import { customFetch, customPost } from "../../../../components/Auth/customFetch";
import { toast } from 'react-toastify';
import PrimeTable from '../../../../components/accessories/Datatables/PrimeTable';
import Link from 'next/link';
import styles from './LaboratorySMSLifecycle.module.css';
import EditTemplateModal from './EditTemplateModal';

import { useApplication } from '../../../../components/Auth/useApplicationContext';
import { smsCapabilities } from '../../../../lib/sms';

interface Event {
    eventid: number;
    code: string;
    description: string;
    category: 'patient' | 'clinician' | 'organization';
    createdat: string;
    content: string;
    active: number;
    placeholders?: string[];
}

interface SmsTemplate {
    templateid: number;
    name: string;
    category: Event['category'];
    body: string;
}

interface EventTemplateAssignment {
    id: number;
    templateId: number;
}


export default function LaboratorySMSLifecycle() {
    const canConfigure = smsCapabilities(useApplication().user?.role).setup;
    const [events, setEvents] = useState<Event[]>([]);
    const [templates, setTemplates] = useState<SmsTemplate[]>([]);
    const [templateAssignments, setTemplateAssignments] = useState<Record<number, EventTemplateAssignment | null>>({});
    const [savingTemplateFor, setSavingTemplateFor] = useState<number | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);
    const [editingEvent, setEditingEvent] = useState<(Event & { placeholders?: string[] }) | null>(null);
    const [showEditModal, setShowEditModal] = useState<boolean>(false);
    const [placeholders, setPlaceholders] = useState<{ [key: string]: string[] }>({});
    const [selectedPlaceholder, setSelectedPlaceholder] = useState('');
    const [usedPlaceholders, setUsedPlaceholders] = useState<string[]>([]);
    const [placeholdersLoading, setPlaceholdersLoading] = useState<boolean>(false);

    const extractPlaceholdersFromEvents = useCallback((events: Event[]) => {
        const placeholdersByCategory: { [key: string]: string[] } = {
            patient: [],
            clinician: [],
            organization: []
        };

        events.forEach(event => {
            const placeholderPattern = /\{\{([^}]+)\}\}/g;
            const matches = event.placeholders?.length
                ? event.placeholders
                : (event.content.match(placeholderPattern) || []).map(match => match.slice(2, -2).trim());

            matches.forEach(placeholder => {
                if (!placeholdersByCategory[event.category].includes(placeholder)) {
                    placeholdersByCategory[event.category].push(placeholder);
                }
            });
        });

        // Sort placeholders alphabetically for each category
        Object.keys(placeholdersByCategory).forEach(category => {
            placeholdersByCategory[category].sort();
        });

        setPlaceholders(placeholdersByCategory);
    }, []);

    const fetchTemplates = useCallback(async () => {
        try {
            const response = await customFetch(`sms/events`);
            if (!response?.success || !Array.isArray(response.data)) throw new Error("Failed to load SMS events");
            const [templateRows, ...eventTemplateRows] = await Promise.all([
                customFetch('prime/sms-templates'),
                ...response.data.map((event: Event) => customFetch(`prime/sms-event-templates/by-event/${event.eventid}`)),
            ]);
            if (!Array.isArray(templateRows)) throw new Error("Failed to load SMS templates");
            const assignments: Record<number, EventTemplateAssignment | null> = {};
            response.data.forEach((event: Event, index: number) => {
                const linked = eventTemplateRows[index];
                if (!Array.isArray(linked)) throw new Error(`Failed to load templates for ${event.code}`);
                const active = linked.filter((item: any) => item.isactive === true || Number(item.isactive) === 1);
                if (active.length > 1) throw new Error(`${event.code} has multiple active templates. Select one template to correct the assignment.`);
                assignments[event.eventid] = active.length
                    ? { id: Number(active[0].id), templateId: Number(active[0].templateid) }
                    : null;
            });
            setEvents(response.data);
            setTemplates(templateRows.map((template: any) => ({
                templateid: Number(template.templateid ?? template.id),
                name: template.name || 'Untitled template',
                category: template.category,
                body: typeof template.body === 'string' ? template.body : '',
            })).filter((template: SmsTemplate) => Number.isSafeInteger(template.templateid) && template.templateid > 0));
            setTemplateAssignments(assignments);
            extractPlaceholdersFromEvents(response.data);
        } catch (err) {
            console.error("Error fetching events:", err);
            setError(err instanceof Error ? err.message : "An unknown error occurred");
        } finally {
            setIsLoading(false);
        }
    }, [extractPlaceholdersFromEvents]);

    const toggleEventStatus = useCallback(async (eventId: number, currentStatus: number) => {
        try {
            const newStatus = currentStatus === 1 ? false : true;
            const response = await customFetch(`sms/events/${eventId}/toggle?toggle=${newStatus}`);

            if (response && response.success) {
                setEvents(prevEvents =>
                    prevEvents.map(event =>
                        event.eventid === eventId
                            ? { ...event, active: newStatus ? 1 : 0 }
                            : event
                    )
                );
                toast.success(`Event ${newStatus ? 'activated' : 'deactivated'} successfully`);
            } else {
                toast.error('Failed to update event status');
            }
        } catch (err) {
            console.error("Error toggling event status:", err);
            toast.error('Failed to update event status');
        }
    }, []);

    const updateEventTemplate = useCallback(async (eventCode: string, newContent: string) => {
        try {
            const response = await customPost(`sms/events/${eventCode}/template`, 'PUT', { content: newContent });

            if (response && response.success) {
                setEvents(prevEvents =>
                    prevEvents.map(event =>
                        event.code === eventCode
                            ? { ...event, content: newContent }
                            : event
                    )
                );
                toast.success('Event template updated successfully');
                setEditingEvent(null);
                setShowEditModal(false);
            } else {
                toast.error('Failed to update event template');
            }
        } catch (err) {
            console.error("Error updating event template:", err);
            toast.error('Failed to update event template');
        }
    }, []);

    const assignEventTemplate = useCallback(async (event: Event, value: string) => {
        if (!canConfigure || savingTemplateFor === event.eventid) return;
        const current = templateAssignments[event.eventid];
        const templateId = value ? Number(value) : null;
        if (templateId !== null && (!Number.isSafeInteger(templateId)
            || !templates.some(template => template.templateid === templateId && template.category === event.category))) {
            toast.error('Choose a template for this event’s recipient category.');
            return;
        }
        if (templateId === current?.templateId) return;
        setSavingTemplateFor(event.eventid);
        try {
            if (templateId === null) {
                if (current) {
                    const response = await customPost(`prime/sms-event-templates/${current.id}`, 'PUT', { isActive: false });
                    if (Number(response?.updated) < 1) throw new Error('Unable to clear the active template.');
                }
                setTemplateAssignments(previous => ({ ...previous, [event.eventid]: null }));
                toast.success('Event is using its saved fallback message.');
            } else if (current) {
                const response = await customPost(`prime/sms-event-templates/${current.id}`, 'PUT', {
                    templateId,
                    isActive: true,
                });
                if (Number(response?.updated) < 1) throw new Error('Unable to assign this SMS template.');
                setTemplateAssignments(previous => ({ ...previous, [event.eventid]: { id: current.id, templateId } }));
                toast.success('SMS template assigned to event.');
            } else {
                const response = await customPost('prime/sms-event-templates', 'POST', {
                    eventId: event.eventid,
                    templateId,
                    isActive: true,
                });
                const id = Number(response?.id);
                if (!Number.isSafeInteger(id) || id < 1) throw new Error('Unable to assign this SMS template.');
                setTemplateAssignments(previous => ({ ...previous, [event.eventid]: { id, templateId } }));
                toast.success('SMS template assigned to event.');
            }
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Unable to update the event template.');
        } finally {
            setSavingTemplateFor(null);
        }
    }, [canConfigure, savingTemplateFor, templateAssignments, templates]);

    const handleEditTemplate = (eventId: number) => {
        const event = events.find(e => e.eventid === eventId);
        if (!event) return;
        setEditingEvent({
            ...event,
            placeholders: event.placeholders?.length
                ? event.placeholders
                : (event.content.match(/\{\{[^}]+\}\}/g) || []).map(match => match.slice(2, -2).trim()),
        });
        setSelectedPlaceholder('');
        setShowEditModal(true);

        // Extract placeholders already in the content
        const placeholderPattern = /\{\{[^}]+\}\}/g;
        const currentPlaceholders = (event.content.match(placeholderPattern) || []).map(match => match.slice(2, -2).trim());
        const uniquePlaceholders = Array.from(new Set(currentPlaceholders));
        setUsedPlaceholders(uniquePlaceholders);
    };

    const handleSaveTemplate = () => {
        if (editingEvent) {
            updateEventTemplate(editingEvent.code, editingEvent.content);
        }
    };

    const handleCancelEdit = () => {
        setEditingEvent(null);
        setShowEditModal(false);
        setUsedPlaceholders([]);
        setSelectedPlaceholder('');
    };

    const handlePlaceholderClick = (placeholder: string) => {
        if (placeholder && editingEvent) {
            const wrapped = `{{${placeholder}}}`;
            const newContent = editingEvent.content + (editingEvent.content && !editingEvent.content.endsWith(' ') ? ' ' : '') + wrapped;
            setEditingEvent((prev) => prev ? ({
                ...prev,
                content: newContent
            }) : null);
            // Re-scan content for all placeholders
            const placeholderPattern = /\{\{[^}]+\}\}/g;
            const allPlaceholders = newContent.match(placeholderPattern) || [];
            const uniquePlaceholders = Array.from(new Set(allPlaceholders));
            setUsedPlaceholders(uniquePlaceholders);
        }
    };

    const handleRemovePlaceholder = (placeholderToRemove: string) => {
        if (placeholderToRemove && editingEvent) {
            const updatedContent = editingEvent.content.replace(placeholderToRemove, '').replace(/\s+/g, ' ').trim();

            setEditingEvent((prev) => prev ? ({
                ...prev,
                content: updatedContent
            }) : null);

            // Re-scan content for remaining placeholders
            const placeholderPattern = /\{\{[^}]+\}\}/g;
            const remainingPlaceholders = updatedContent.match(placeholderPattern) || [];
            const uniqueRemaining = Array.from(new Set(remainingPlaceholders));
            setUsedPlaceholders(uniqueRemaining);
        }
    };

    const handleContentChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        const newContent = e.target.value;
        setEditingEvent({
            ...editingEvent!,
            content: newContent
        });

        // Re-scan content for placeholders when user types
        const placeholderPattern = /\{\{[^}]+\}\}/g;
        const foundPlaceholders = newContent.match(placeholderPattern) || [];
        const uniquePlaceholders = Array.from(new Set(foundPlaceholders));
        setUsedPlaceholders(uniquePlaceholders);
    };

    const handlePlaceholderSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
        const ph = e.target.value;
        setSelectedPlaceholder(ph);
        if (ph) {
            handlePlaceholderClick(ph);
            setSelectedPlaceholder('');
        }
    };

    useEffect(() => {
        void Promise.resolve().then(fetchTemplates);
    }, [fetchTemplates]);

    const retryFetchTemplates = () => {
        setIsLoading(true);
        setError(null);
        void fetchTemplates();
    };

    const formatDate = (dateStr: string) => {
        return new Date(dateStr).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    };

    const getCategoryBadgeClass = (category: string) => {
        switch (category) {
            case 'patient':
                return 'badge bg-primary';
            case 'clinician':
                return 'badge bg-success';
            case 'organization':
                return 'badge bg-warning';
            default:
                return 'badge bg-secondary';
        }
    };

    const columns = [
        {
            Header: 'Event',
            accessor: 'code',
            Cell: ({ row }: {row: {original: Event}}) => {
                const event = row.original;
                return (
                    <div className="d-flex flex-column align-items-start">
                        <code className="text-primary fw-semibold">{event.code}</code>
                        <span>{event.description}</span>
                        <span className={getCategoryBadgeClass(event.category)}>{event.category}</span>
                    </div>
                );
            }
        },
        {
            Header: 'Linked message template / Preview',
            accessor: 'linkedTemplate',
            Cell: ({ row }: {row: {original: Event}}) => {
                const event = row.original;
                const assignment = templateAssignments[event.eventid];
                const options = templates.filter(template => template.category === event.category);
                const linkedTemplate = assignment
                    ? templates.find(template => template.templateid === assignment.templateId)
                    : undefined;
                const preview = assignment ? linkedTemplate?.body : event.content;
                return (
                    <div className="d-flex flex-column gap-1">
                        <select
                            className="form-select form-select-sm"
                            aria-label={`Message template for ${event.code}`}
                            value={assignment ? String(assignment.templateId) : ''}
                            disabled={!canConfigure || savingTemplateFor === event.eventid || isLoading}
                            onChange={change => void assignEventTemplate(event, change.target.value)}
                        >
                            <option value="">Use saved fallback message</option>
                            {options.map(template => (
                                <option key={template.templateid} value={template.templateid}>{template.name}</option>
                            ))}
                        </select>
                        {event.code === 'PATIENT_RESULT_READY' && (
                            <small className="text-muted">Used by result-ready SMS previews and sends.</small>
                        )}
                        <div>
                            <small className="text-muted">{assignment ? 'Linked template preview' : 'Fallback message preview'}</small>
                            <div
                                className="text-truncate"
                                style={{ maxWidth: '250px' }}
                                title={preview || 'Preview unavailable'}
                            >
                                {preview || (assignment ? 'Linked template preview unavailable' : 'No fallback content available')}
                            </div>
                        </div>
                    </div>
                );
            },
            disableSortBy: true
        },
        {
            Header: 'Created / Status',
            accessor: 'createdat',
            Cell: ({ row }: {row: {original: Event}}) => {
                const event = row.original;
                return (
                    <div className="d-flex flex-column align-items-start gap-1">
                        <span className="text-muted small">{formatDate(event.createdat)}</span>
                        <span className={`badge ${event.active === 1 ? 'bg-success' : 'bg-secondary'}`}>
                            {event.active === 1 ? 'Active' : 'Inactive'}
                        </span>
                    </div>
                );
            }
        },
        {
            Header: 'Actions',
            accessor: 'actions',
            Cell: ({ row }: {row: {original: Event}}) => {
                const event = row.original;
                return (
                    <div className="d-flex gap-2">
                        <button
                            className={`btn btn-sm ${event.active === 1 ? 'btn-outline-danger' : 'btn-outline-success'}`}
                            disabled={!canConfigure} onClick={() => toggleEventStatus(event.eventid, event.active)}
                        >
                            {event.active === 1 ? 'Deactivate' : 'Activate'}
                        </button>
                        {editingEvent?.eventid !== event.eventid && (
                            <button
                                className="btn btn-sm btn-outline-primary"
                                disabled={!canConfigure} onClick={() => handleEditTemplate(event.eventid)}
                            >
                                Edit fallback message
                            </button>
                        )}
                    </div>
                );
            },
            disableSortBy: true
        }
    ];

    if (isLoading) {
        return (
            <div className={styles.pageContainer}>
                <div className="d-flex justify-content-center align-items-center" style={{ minHeight: '200px' }}>
                    <div className="spinner-border text-primary" role="status">
                        <span className="visually-hidden">Loading...</span>
                    </div>
                    <span className="ms-3">Loading SMS events...</span>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className={styles.pageContainer}>
                <div className="alert alert-danger">
                    <h4 className="alert-heading">Error</h4>
                    <p>{error}</p>
                    <button className="btn btn-outline-danger" onClick={retryFetchTemplates}>
                        Try Again
                    </button>
                </div>
            </div>
        );
    }

    if (events.length === 0 && !isLoading) {
        return (
            <div className="text-center py-4 bg-white" >
                <p className="text-muted">No SMS events configured</p>
            </div>
        )
    }

    return (
        <div className={styles.pageContainer}>
            <div className="card">
                <div className="card-header">
                    <h6 className="card-title mb-0">Laboratory SMS Lifecycle Events</h6>
                    <small className="text-muted mb-0">Manage SMS notifications for various laboratory events</small>
                    <div className="d-flex flex-wrap gap-2 mt-2">
                        <Link className="btn btn-sm btn-outline-primary" href="/communications/sms/templates">Create or manage SMS templates</Link>
                        <small className="text-muted align-self-center">Choose an active template for an event below. Result-ready SMS uses the PATIENT_RESULT_READY assignment.</small>
                    </div>
                    <small className="text-muted d-block mt-2">
                        Result-ready placeholders: {'{{firstname}}'}, {'{{middlename}}'}, {'{{lastname}}'}, {'{{patient_name}}'}, {'{{patientid}}'}, {'{{fullpatientid}}'}, {'{{organization}}'} (facility name, same as {'{{companyname}}'}), {'{{billingid}}'}, {'{{companyname}}'} (facility), {'{{companyphonenumber}}'}, {'{{test_names}}'}, {'{{test_count}}'}, {'{{pending_count}}'}, {'{{pending_message}}'}, {'{{instructions}}'}.
                    </small>
                </div>
                <div className="card-body">
                    <PrimeTable
                        data={events}
                        column={canConfigure ? columns : columns.filter(column => column.accessor !== 'actions')}
                        serverSideFiltering={false}
                        handleSeverSideProcessing={null}
                    />
                </div>
            </div>

            {/* Edit Template Modal */}
            <EditTemplateModal
                showEditModal={showEditModal}
                handleCancelEdit={handleCancelEdit}
                handleSaveTemplate={handleSaveTemplate}
                editingEvent={editingEvent}
                selectedPlaceholder={selectedPlaceholder}
                handlePlaceholderSelect={handlePlaceholderSelect}
                placeholdersLoading={placeholdersLoading}
                usedPlaceholders={usedPlaceholders}
                handlePlaceholderClick={handlePlaceholderClick}
                handleRemovePlaceholder={handleRemovePlaceholder}
                handleContentChange={handleContentChange}
                placeholders={editingEvent?.placeholders || []}
                hasLinkedTemplate={Boolean(editingEvent && templateAssignments[editingEvent.eventid])}
            />
        </div>
    );
}


