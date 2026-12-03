'use client';

import { useState } from 'react';
import { Form } from 'react-bootstrap';

export interface ApprovalTest {
    id: number;
    name: string;
}

interface Props {
    tests: ApprovalTest[];
    selected: number[];
    onChange: (selected: number[]) => void;
    disabled?: boolean;
}

export default function ManagerApprovalTests({ tests, selected, onChange, disabled = false }: Props) {
    const [query, setQuery] = useState('');
    const selectedIds = new Set(selected);
    const testsById = new Map(tests.map(test => [test.id, test]));
    const matches = tests.filter(test => `${test.name} ${test.id}`.toLowerCase().includes(query.trim().toLowerCase()));

    function toggle(id: number, checked: boolean) {
        onChange(checked ? [...selected, id] : selected.filter(item => item !== id));
    }

    return <section className="border rounded p-3 mb-4" aria-labelledby="manager-approval-tests-heading">
        <h3 id="manager-approval-tests-heading" className="h6">Tests requiring manager approval</h3>
        <p className="text-muted small">
            Select tests that need manager approval after scientist validation and before their results can be issued.
            Other tests follow the normal result workflow. The selection applies in addition to the facility&apos;s all-tests approval setting.
        </p>
        <p className="alert alert-info small">If all-tests approval is enabled in Result Entry Settings, every test requires approval regardless of this selection.</p>
        <Form.Group controlId="manager-approval-test-search" className="mb-2">
            <Form.Label>Find a test</Form.Label>
            <Form.Control type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search by test name or ID" />
        </Form.Group>
        <p className="small text-muted" role="status">{selected.length} selected · {matches.length} matching tests</p>
        <div className="border rounded p-2" role="group" aria-label="Tests requiring manager approval" style={{ maxHeight: 300, overflowY: 'auto' }}>
            {matches.length ? matches.map(test => <Form.Check
                key={test.id}
                id={`manager-approval-test-${test.id}`}
                type="checkbox"
                label={`${test.name} (#${test.id})`}
                checked={selectedIds.has(test.id)}
                disabled={disabled}
                onChange={event => toggle(test.id, event.target.checked)}
            />) : <p className="text-muted small mb-0">No matching tests.</p>}
        </div>
        <section className="mt-4" aria-labelledby="selected-approval-tests-heading">
            <h4 id="selected-approval-tests-heading" className="h6">Selected tests ({selected.length})</h4>
            <p className="text-muted small">Changes to this list take effect only after you save.</p>
            {selected.length ? <ul className="list-group">
                {selected.map(id => {
                    const test = testsById.get(id);
                    return <li key={id} className="list-group-item d-flex justify-content-between align-items-center gap-2">
                        <span>{test ? test.name : 'Unavailable test'} <small className="text-muted">#{id}</small></span>
                        <button type="button" className="btn btn-outline-danger btn-sm" disabled={disabled}
                            aria-label={`Remove ${test ? test.name : `unavailable test ${id}`} from manager approval`}
                            onClick={() => toggle(id, false)}>Remove</button>
                    </li>;
                })}
            </ul> : <p className="text-muted small">No tests selected.</p>}
        </section>
    </section>;
}
