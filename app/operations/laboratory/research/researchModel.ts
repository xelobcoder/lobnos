export type Id = string | number;
export type Test = { id: Id; name: string };
export type Draft = {
    testId: string; startDate: string; endDate: string; gender: string;
    minAge: string; maxAge: string; includePatientId: boolean;
};
export type Filters = {
    testId: Id; startDate: string; endDate: string; gender?: string;
    minAge?: number; maxAge?: number; includePatientId: boolean;
};
export type Report = {
    test: Test; columns: { id: Id; name: string; units: string | null }[];
    rows: { clientId: string | null; gender: string | null; age: number | null; ageUnit: 'years' | 'months' | 'days' | null; ageSource: 'birth_date' | 'recorded' | null; values: Record<string, string | null>; rangeAssessments?: Record<string, { status: 'low' | 'within' | 'high'; lower: number; upper: number }> }[];
    total: number;
    nextCursor: string | null;
};
export type Job = { id: Id; status: string; processedRows: number; error?: string | { message?: string } | null };

export const initialDraft: Draft = { testId: '', startDate: '', endDate: '', gender: '', minAge: '', maxAge: '', includePatientId: false };
export const pageSize = 50;

export function filtersFromDraft(draft: Draft, tests: Test[], canIncludePatientId: boolean): Filters {
    const test = tests.find(item => String(item.id) === draft.testId);
    if (!test) throw new Error('Select a test.');
    if (!draft.startDate || !draft.endDate || draft.startDate > draft.endDate) throw new Error('Select a valid start and end date.');
    const age = (value: string) => {
        if (!value) return undefined;
        const n = Number(value);
        if (!Number.isInteger(n) || n < 0 || n > 150) throw new Error('Age must be a whole number between 0 and 150.');
        return n;
    };
    const minAge = age(draft.minAge), maxAge = age(draft.maxAge);
    if (minAge !== undefined && maxAge !== undefined && minAge > maxAge) throw new Error('Minimum age cannot exceed maximum age.');
    if (draft.includePatientId && !canIncludePatientId) throw new Error('Identifiable access requires an administrator.');
    return {
        testId: test.id, startDate: draft.startDate, endDate: draft.endDate,
        ...(draft.gender ? { gender: draft.gender } : {}),
        ...(minAge !== undefined ? { minAge } : {}), ...(maxAge !== undefined ? { maxAge } : {}),
        includePatientId: draft.includePatientId,
    };
}

export async function researchRequest<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
    const response = await fetch(`/api/v1/operations/research/${path}`, {
        method, cache: 'no-store', ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || result?.status !== 'success' || !result.data) {
        const message = typeof result?.message === 'string' ? result.message : typeof result?.error === 'string' ? result.error : result?.error?.message;
        throw new Error(message || `Research request failed (${response.status}).`);
    }
    return result.data as T;
}

export async function cancelResearchExport(id: Id): Promise<void> {
    const response = await fetch(`/api/v1/operations/research/exports/${encodeURIComponent(String(id))}`, { method: 'DELETE', cache: 'no-store' });
    if (response.status === 204) return;
    const result = await response.json().catch(() => null);
    if (!response.ok || result?.status !== 'success') {
        const message = typeof result?.message === 'string' ? result.message : typeof result?.error === 'string' ? result.error : result?.error?.message;
        throw new Error(message || `Export cancellation failed (${response.status}).`);
    }
}

export function validJob(job: Job): Job {
    if (!job || !['string', 'number'].includes(typeof job.id) || typeof job.status !== 'string' || typeof job.processedRows !== 'number') throw new Error('Invalid export status response.');
    return job;
}

export function terminalJob(status: string) {
    return ['completed', 'complete', 'succeeded', 'failed', 'cancelled', 'canceled'].includes(status.toLowerCase());
}
export function completedJob(status: string) {
    return ['completed', 'complete', 'succeeded'].includes(status.toLowerCase());
}
