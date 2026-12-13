import React, { useCallback, useEffect, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Button from 'react-bootstrap/Button';
import Form from 'react-bootstrap/Form';
import ui from '../../../../components/Billing/billing-strategy/StrategyWorkspace.module.css';
import styles from './templates.module.css';
import { RiMailSendLine, RiLoader4Line } from '@remixicon/react';
import { toast } from 'react-toastify';
import { customPost, customFetch } from '../../../../components/Auth/customFetch';
import { useApplication } from '../../../../components/Auth/useApplicationContext';

interface TemplateFormProps {
	visible: boolean;
	onCancel: () => void;
	onSubmit: (success: boolean) => Promise<void>;
	initialValues?: Partial<any>;
	loading: boolean;
}

type PlaceholderMap = Record<string, string[]>;

function isPlaceholderMap(value: unknown): value is PlaceholderMap {
	if (!value || typeof value !== 'object') return false;
	const data = value as Record<string, unknown>;
	return ['patient', 'clinician', 'organization'].every(category =>
		Array.isArray(data[category]) && data[category].every(item => typeof item === 'string')
	);
}

function extractPlaceholders(body: string): string[] {
	return [...new Set(body.match(/\{\{?\s*\w+\s*\}?\}/g) || [])];
}

const TemplateFormModal: React.FC<TemplateFormProps> = ({ visible, onCancel, onSubmit, initialValues, loading }) => {
	const [form, setForm] = useState(() => ({
		name: initialValues?.name || '',
		body: initialValues?.body || '',
		category: initialValues?.category || '',
	}));
	const [placeholders, setPlaceholders] = useState<PlaceholderMap>({});
	const [selectedPlaceholder, setSelectedPlaceholder] = useState('');
	const [placeholderSearch, setPlaceholderSearch] = useState('');
	const [placeholdersLoading, setPlaceholdersLoading] = useState(false);
	const [placeholderError, setPlaceholderError] = useState('');
	const [usedPlaceholders, setUsedPlaceholders] = useState<string[]>(() => extractPlaceholders(initialValues?.body || ''));
	const [saving, setSaving] = useState(false);
	const [saveError, setSaveError] = useState('');
	const employeeid = useApplication().user?.employeeid

	const loadPlaceholders = useCallback(async () => {
		setPlaceholdersLoading(true);
		setPlaceholderError('');
		try {
			const data: unknown = await customFetch('prime/sms-category-mappings-with-placeholders');
			if (!isPlaceholderMap(data)) throw new Error('The server returned an invalid placeholder list.');
			setPlaceholders(data);
		} catch (error) {
			setPlaceholders({});
			setPlaceholderError(error instanceof Error ? error.message : 'Unable to load placeholders.');
		} finally {
			setPlaceholdersLoading(false);
		}
	}, []);

	useEffect(() => {
		if (visible) void Promise.resolve().then(loadPlaceholders);
	}, [visible, loadPlaceholders]);

	const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
		setForm({ ...form, [e.target.name]: e.target.value });
	};

	const handlePlaceholderClick = (placeholder: string) => {
		if (placeholder && canEditBody) {
			setForm((prev) => ({
				...prev,
				body: prev.body + (prev.body && !prev.body.endsWith(' ') ? ' ' : '') + placeholder
			}));
			setUsedPlaceholders((prev) => prev.includes(placeholder) ? prev : [...prev, placeholder]);
		}
	};

	const handleRemovePlaceholder = (placeholderToRemove: string) => {
		if (placeholderToRemove && canEditBody) {
			setForm((prev) => ({
				...prev,
				body: prev.body.replace(placeholderToRemove, '').replace(/\s+/g, ' ').trim()
			}));

			setUsedPlaceholders((prev) => {
				const updatedBody = form.body.replace(placeholderToRemove, '').replace(/\s+/g, ' ').trim();
				const stillExists = updatedBody.includes(placeholderToRemove);
				return stillExists ? prev : prev.filter(ph => ph !== placeholderToRemove);
			});
		}
	};

	const handlePlaceholderSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
		const ph = e.target.value;
		setSelectedPlaceholder(ph);
		if (ph) {
			handlePlaceholderClick(ph);
			setSelectedPlaceholder('');
		}
	};

	const handleCategoryChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
		setForm({ ...form, category: e.target.value, body: '' });
		setUsedPlaceholders([]);
		setSelectedPlaceholder('');
		setPlaceholderSearch('');
	};

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		if (saving || loading) return;
		if (!employeeid || !form.name || !form.body || !form.category) {
			console.error('Missing required fields');
			toast.error('Please fill in all required fields');
			return;
		}
		setSaving(true);
		setSaveError('');
		const payload = {
			name: form.name,
			body: form.body,
			category: form.category,
			createdBy: employeeid,
		};
		try {
			const id = initialValues?.id ?? initialValues?.templateid;
			const response = await customPost(id ? `prime/sms-templates/${id}` : 'prime/sms-templates', id ? 'PUT' : 'POST', payload);
			if (response && (id ? Number(response.updated) > 0 : Number(response.id) > 0)) {
				toast.success('SMS template saved successfully!');
				await onSubmit(true);
			} else {
				setSaveError(typeof response?.error === 'string' ? response.error : 'Unable to save this template. Your changes have been kept.');
				toast.error('Unable to save SMS template');
				await onSubmit(false);
			}
		} catch (err) {
			console.error('Failed to create template', err);
			setSaveError('Unable to save this template. Your changes have been kept. Please retry.');
			toast.error('Unable to save SMS template');
			await onSubmit(false);
		} finally {
			setSaving(false);
		}
	};

	const currentPlaceholders = placeholders[form.category] || [];
	const filteredPlaceholders = currentPlaceholders.filter(placeholder =>
		placeholder.toLowerCase().includes(placeholderSearch.trim().toLowerCase())
	);
	const canEditBody = !!form.category;


	const exampleValues: { [key: string]: string } = {
		'{firstname}': 'John', '{lastname}': 'Doe', '{email}': 'john@example.com', '{name}': 'Acme Clinic', '{id}': '123', '{patientid}': 'P001', '{mobile_number}': '1234567890', '{organization}': 'Acme Org', '{dob}': '1990-01-01', '{date}': '2025-06-28', '{gender}': 'Male', '{occupation}': 'Doctor', '{address}': '123 Main St', '{region}': 'Greater Accra', '{website}': 'www.example.com', '{type}': 'Hospital', '{middlename}': 'Smith', '{designation}': 'Mr.', '{location}': 'Accra', '{contactpointer}': 'Jane', '{whatAppcontact}': '1234567890', '{agetype}': 'years', '{marital_status}': 'Single', '{activation_status}': 'Active', '{fullpatientid}': 'P001-2025', '{gpsmapping}': '5.6037, -0.1870', '{created_on}': '2025-06-28', '{updated_on}': '2025-06-28', '{phone}': '1234567890', '{identifier}': 'ID123',
	};
	let preview = form.body;
	Object.entries(exampleValues).forEach(([ph, val]) => {
		preview = preview.split(ph).join(val);
	});

	return (
		<>
			<Modal show={visible} onHide={() => { if (!saving) onCancel(); }} contentClassName={`${ui.workspace} ${styles.editor}`} size="xl" fullscreen scrollable backdrop="static" keyboard={false}>
				<Form className={styles.editorForm} onSubmit={handleSubmit}>
					<Modal.Header closeButton={!saving} className="border-bottom">
						<Modal.Title className="fw-semibold">
							<RiMailSendLine size={20} className="me-2" style={{ verticalAlign: 'middle' }} />
							{(initialValues?.id ?? initialValues?.templateid) ? 'Edit SMS Template' : 'Create New SMS Template'}
						</Modal.Title>
					</Modal.Header>
					<Modal.Body className="p-3">
                        {saveError && <div role="alert" className="alert alert-danger">{saveError}</div>}
						<div className={styles.editorIntro}>
							<strong>Build your message in three steps</strong>
							<span>Choose the recipient category, write your message, then search or select placeholders to personalize it.</span>
						</div>
						<div className="row">
							<div className="col-lg-6 border-end pe-4">
								<h6 className="fw-semibold mb-3 text-primary">Template Details</h6>
								<Form.Group className="mb-3">
									<Form.Label className="fw-semibold">Template Name <span className="text-danger">*</span></Form.Label>
									<Form.Control
										name="name"
										value={form.name}
										onChange={handleChange}
										required
										disabled={loading || saving}
										placeholder="e.g., Appointment Reminder"
										className="form-control-sm"
									/>
									<small className="text-muted">Give your template a descriptive name</small>
								</Form.Group>
								<Form.Group className="mb-4">
									<Form.Label className="fw-semibold">1. Choose recipient category <span className="text-danger">*</span></Form.Label>
									<Form.Select
										name="category"
										value={form.category}
										onChange={handleCategoryChange}
										required
										disabled={loading || saving}
										className="form-select-sm"
									>
										<option value="">Select a category</option>
										<option value="patient">Patient</option>
										<option value="clinician">Practitioner</option>
										<option value="organization">Organization</option>
									</Form.Select>
									<small className="text-muted">Select who will receive this message</small>
								</Form.Group>

								<Form.Group className="mb-3">
									<Form.Label className="fw-semibold">Message Body <span className="text-danger">*</span></Form.Label>
									<Form.Control
										as="textarea"
										name="body"
										value={form.body}
										onChange={handleChange}
										rows={6}
										required
										disabled={!canEditBody || loading || saving}
										placeholder={canEditBody ? 'Enter your message here. Click placeholders on the right to add them.' : 'Select a category first'}
										className="form-control-sm"
										style={{ fontSize: '0.9rem', minHeight: '120px' }}
									/>
									<small className="text-muted">
										{!canEditBody ? 'Select a category to enable message editing' : `${form.body.length} characters before personalization. SMS segments depend on the final text and encoding.`}
									</small>
								</Form.Group>
							</div>
							<div className="col-lg-6 ps-4">
								<h6 className="fw-semibold mb-3 text-primary">Placeholders & Preview</h6>
								<div className={styles.placeholderPanel}>
								<Form.Group className="mb-3">
									<Form.Label className="fw-semibold">2. Search or choose a placeholder</Form.Label>
									<Form.Control
										type="search"
										value={placeholderSearch}
										onChange={event => setPlaceholderSearch(event.target.value)}
										disabled={!canEditBody || placeholdersLoading || saving}
										placeholder="Search by name, e.g. firstname or phone"
										aria-label="Search available placeholders"
									/>
								</Form.Group>
								<Form.Group className="mb-3">
									<Form.Label className="fw-semibold">Quick insert</Form.Label>
									<Form.Select
										value={selectedPlaceholder}
										onChange={handlePlaceholderSelect}
										disabled={loading || saving || placeholdersLoading || !canEditBody || filteredPlaceholders.length === 0}
										className="form-select-lg"
										aria-label="Insert placeholder into message"
									>
										<option value="">{!form.category ? 'Choose a category first' : placeholdersLoading ? 'Loading placeholders…' : placeholderError ? 'Placeholder list unavailable' : 'Select a placeholder to insert'}</option>
										{filteredPlaceholders.map((ph) => (
											<option key={ph} value={ph}>{ph}</option>
										))}
									</Form.Select>
									<small className="text-muted">Selecting an item inserts it into the message. You can also click a placeholder below.</small>
								</Form.Group>

								<Form.Group className="mb-3">
									<div className="d-flex justify-content-between align-items-center mb-2">
										<Form.Label className="fw-semibold mb-0">3. Click to insert</Form.Label>
										{form.category && !placeholdersLoading && !placeholderError && (
											<small className="text-muted">{filteredPlaceholders.length} of {currentPlaceholders.length}</small>
										)}
									</div>
									<div className={styles.placeholderList} aria-live="polite">
										{!form.category ? (
											<span className="text-muted small">Choose a recipient category to see its placeholders.</span>
										) : placeholdersLoading ? (
											<span className="text-muted small">Loading placeholders for this facility…</span>
										) : placeholderError ? (
											<div role="alert" className="d-flex justify-content-between align-items-center gap-2">
												<span className="text-danger small">{placeholderError}</span>
												<Button type="button" variant="outline-primary" size="sm" onClick={() => void loadPlaceholders()}>Retry</Button>
											</div>
										) : filteredPlaceholders.length > 0 ? (
											<div className="d-flex flex-wrap gap-2">
												{filteredPlaceholders.map((ph) => (
													<button type="button" disabled={loading || saving || !canEditBody}
														key={ph}
														className={styles.placeholder}
														style={{ cursor: 'pointer', fontSize: '0.8rem' }}
														onClick={() => handlePlaceholderClick(ph)}
														aria-label={`Insert ${ph}`}
														title={`Click to insert ${ph} into your message`}
													>
														{ph}
													</button>
												))}
											</div>
										) : (
											<span className="text-muted small">{currentPlaceholders.length ? 'No placeholders match your search.' : 'No placeholders are available for this category.'}</span>
										)}
									</div>
								</Form.Group>
								</div>

								<div className="mb-3">
									<Form.Label className="fw-semibold">Message Preview</Form.Label><p className="small text-muted">Sample values for preview only.</p>
									<div className="border rounded p-3 bg-light" style={{ minHeight: '80px', fontSize: '0.9rem', lineHeight: '1.5', color: 'var(--bs-body-color)'  }}>
										{form.body ? preview : <span className="text-muted">Your message preview will appear here</span>}
									</div>
								</div>

								{usedPlaceholders.length > 0 && (
									<div className="mb-3">
										<Form.Label className="fw-semibold">Used Placeholders</Form.Label>
										<div>
											{usedPlaceholders.map((ph) => (
												<button type="button" disabled={loading || saving || !canEditBody}

													key={ph}
													className={styles.placeholder}
													style={{ cursor: 'pointer', fontSize: '0.8rem' }}
													onClick={() => handleRemovePlaceholder(ph)}
													title={`Click to remove ${ph}`}
												>
													{ph} ×
												</button>
											))}
										</div>
									</div>
								)}
							</div>
						</div>
					</Modal.Body>
					<Modal.Footer className="border-top">
						<Button type="button" variant="secondary" onClick={onCancel} disabled={loading || saving} className="btn-sm">
							Cancel
						</Button>
						<Button variant="primary" type="submit" disabled={loading || !canEditBody || saving} className="btn-sm">
							{saving ? (
								<>
									<RiLoader4Line size={16} className="me-2 animate-spin" style={{ display: 'inline-block', verticalAlign: 'middle' }} />
									Saving...
								</>
							) : (loading ? 'Saving...' : '✓ Save Template')}
						</Button>
					</Modal.Footer>
				</Form>
			</Modal>
		</>
	);
};

export default TemplateFormModal;
