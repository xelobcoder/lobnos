import { useEffect, useState } from "react";
import { customFetch } from "../Auth/customFetch";

export default function ResultEntryDrugsForm({ setModifiedDrugs, ascensionid, testid }) {
	const [data, setData] = useState([]);
	const [isLoading, setLoading] = useState(true);
	const [selectedDrugId, setSelectedDrugId] = useState("");
	const [pendingSensitivity, setPendingSensitivity] = useState("");

	const loadDrugsIfHasDrugs = async () => {
		const result = await customFetch(`result/entry/customtest/drugs?ascensionid=${ascensionid}&&testid=${testid}`);
		return result;
	};

	useEffect(() => {
		const fetchData = async () => {
			try {
				setLoading(true);
				const drugs = await loadDrugsIfHasDrugs();
				if (drugs && Array.isArray(drugs)) {
					drugs.forEach((item) => {
						item.selected = ['Resistant', 'Sensitive'].includes(item.sensitivity);
					});
					setData(drugs);
				} else {
					setData([]);
				}
				setSelectedDrugId("");
				setPendingSensitivity("");
			} catch (error) {
				console.error("Error fetching drugs:", error);
			} finally {
				setLoading(false);
			}
		};
		fetchData();
	}, [ascensionid, testid]);

	const handleSensitivityChange = (id, value) => {
		setData((prevData) =>
			prevData.map((item) =>
				item.id === id ? { ...item, sensitivity: value, selected: ['Resistant', 'Sensitive'].includes(value) } : item
			)
		);
	};


	useEffect(() => {
		setModifiedDrugs(data);
	}, [data, setModifiedDrugs]);

	if (isLoading) {
		return <div className="text-center p-3">Loading Data...</div>;
	}

	const selectedDrugs = data.filter((item) => item.selected);
	const availableDrugs = data.filter((item) => !item.selected);

	const addSelectedDrug = () => {
		const drugId = Number(selectedDrugId);
		if (!drugId || !pendingSensitivity) return;
		setData((current) => current.map((item) => Number(item.id) === drugId
			? { ...item, sensitivity: pendingSensitivity, selected: true }
			: item));
		setSelectedDrugId("");
		setPendingSensitivity("");
	};

	const removeSelectedDrug = (id) => {
		setData((current) => current.map((item) => Number(item.id) === Number(id)
			? { ...item, sensitivity: "", selected: false }
			: item));
	};

	return (
		<div className="mt-3">
			<div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
				<div>
					<h6 className="mb-1" style={{ color: 'var(--bs-body-color)' }}>Antibiotic sensitivity results</h6>
					<p className="small text-body-secondary mb-0">Select one antibiotic and record its result, then add another if needed.</p>
				</div>
				<span className="badge text-bg-secondary">{selectedDrugs.length} added</span>
			</div>
			<div className="row g-2 align-items-end">
				<div className="col-12 col-md-6">
					<label className="form-label small fw-semibold" htmlFor={`amr-drug-${ascensionid}`}>Antibiotic</label>
					<select
						id={`amr-drug-${ascensionid}`}
						className="form-select"
						style={{ backgroundColor: 'var(--bs-body-bg)', color: 'var(--bs-body-color)', borderColor: 'var(--bs-border-color)' }}
						value={selectedDrugId}
						onChange={(event) => {
							setSelectedDrugId(event.target.value);
							setPendingSensitivity("");
						}}
						disabled={!availableDrugs.length}
					>
						<option value="">Select an antibiotic</option>
						{availableDrugs.map((item) => <option key={item.id} value={item.id}>{item.drug}</option>)}
					</select>
				</div>
				<div className="col-12 col-md-4">
					<label className="form-label small fw-semibold" htmlFor={`amr-sensitivity-${ascensionid}`}>Sensitivity</label>
					<select
						id={`amr-sensitivity-${ascensionid}`}
						className="form-select"
						style={{ backgroundColor: 'var(--bs-body-bg)', color: 'var(--bs-body-color)', borderColor: 'var(--bs-border-color)' }}
						value={pendingSensitivity}
						onChange={(event) => setPendingSensitivity(event.target.value)}
						disabled={!selectedDrugId}
					>
						<option value="">Select result</option>
						<option value="Resistant">Resistant</option>
						<option value="Sensitive">Sensitive</option>
					</select>
				</div>
				<div className="col-12 col-md-2">
					<button type="button" className="btn btn-primary w-100" onClick={addSelectedDrug} disabled={!selectedDrugId || !pendingSensitivity}>
						Add result
					</button>
				</div>
			</div>
			{!availableDrugs.length && data.length > 0 && (
				<p className="small text-body-secondary mt-2 mb-0">All antibiotics in this list have been added.</p>
			)}
			{selectedDrugs.length > 0 && (
				<details className="mt-3">
					<summary className="small fw-semibold">Review or remove added results ({selectedDrugs.length})</summary>
					<div className="table-responsive mt-2">
						<table className="table table-sm align-middle mb-0" style={{ color: 'var(--bs-body-color)' }}>
							<thead>
								<tr><th>Antibiotic</th><th>Sensitivity</th><th aria-label="Actions" /></tr>
							</thead>
							<tbody>
								{selectedDrugs.map((item) => (
									<tr key={item.id}>
										<td>{item.drug}</td>
										<td>
											<select
												className="form-select form-select-sm"
												style={{ backgroundColor: 'var(--bs-body-bg)', color: 'var(--bs-body-color)', borderColor: 'var(--bs-border-color)' }}
												value={item.sensitivity || ""}
												onChange={(event) => handleSensitivityChange(item.id, event.target.value)}
												aria-label={`Sensitivity for ${item.drug}`}
											>
												<option value="Resistant">Resistant</option>
												<option value="Sensitive">Sensitive</option>
											</select>
										</td>
										<td className="text-end">
											<button type="button" className="btn btn-sm btn-outline-danger" onClick={() => removeSelectedDrug(item.id)} aria-label={`Remove ${item.drug}`}>
												Remove
											</button>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</details>
			)}
			{!data.length && <p className="text-body-secondary small mt-2 mb-0">No antibiotics are configured for this test.</p>}
		</div>
	);
}
