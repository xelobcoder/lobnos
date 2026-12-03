'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Select, { InputActionMeta, SingleValue, StylesConfig } from 'react-select';
import { customFetch, smallSelectStyles } from '../Auth/customFetch';
import styles from './ExpenseLookupSelect.module.css';

export interface ExpenseLookupOption {
    value: string;
    label: string;
}

interface Props {
    kind: 'category' | 'merchant';
    employeeId: number;
    branchId: number;
    initialOptions: ExpenseLookupOption[];
    value: string;
    onChange: (value: string) => void;
    disabled: boolean;
    error?: string;
}

const MERCHANT_PAGE_SIZE = 100;
const lookupStyles: StylesConfig<ExpenseLookupOption, false> = {
    ...smallSelectStyles,
    control: (base, state) => ({
        ...base,
        minHeight: 42,
        backgroundColor: 'var(--bs-body-bg)',
        borderColor: state.isFocused ? 'var(--pls-primary, #2e7d32)' : 'var(--bs-border-color)',
        boxShadow: state.isFocused ? '0 0 0 3px color-mix(in srgb, var(--pls-primary, #2e7d32) 25%, transparent)' : 'none',
    }),
    valueContainer: base => ({ ...base, padding: '2px 10px' }),
    input: base => ({ ...base, color: 'var(--bs-body-color)' }),
    indicatorsContainer: base => ({ ...base, minHeight: 40 }),
    menuList: base => ({ ...base, maxHeight: 240, overflowY: 'auto', overscrollBehavior: 'contain' }),
};

export default function ExpenseLookupSelect({ kind, employeeId, branchId, initialOptions, value, onChange, disabled, error }: Props) {
    const [query, setQuery] = useState('');
    const [options, setOptions] = useState(initialOptions);
    const [selected, setSelected] = useState<ExpenseLookupOption | null>(null);
    const [page, setPage] = useState(1);
    const [hasMore, setHasMore] = useState(kind === 'merchant' && initialOptions.length === MERCHANT_PAGE_SIZE);
    const [searching, setSearching] = useState(false);
    const [searchError, setSearchError] = useState('');
    const [retry, setRetry] = useState(0);
    const requestId = useRef(0);
    const loadingMore = useRef(false);
    const label = kind === 'merchant' ? 'Merchant' : 'Category';

    useEffect(() => {
        const generation = requestId;
        return () => { generation.current++; };
    }, []);

    const fetchOptions = useCallback(async (search: string, pageNumber: number) => {
        const params = new URLSearchParams({ employeeid: String(employeeId), branchid: String(branchId) });
        if (kind === 'merchant') {
            params.set('count', String(MERCHANT_PAGE_SIZE));
            params.set('page', String(pageNumber));
        }
        if (search) params.set('search', search);
        const result = await customFetch(`${kind === 'merchant' ? 'expense/merchants' : 'expense/get/category'}?${params}`);
        if (!Array.isArray(result)) throw new Error(result?.message || `Unable to search ${label.toLowerCase()}s.`);
        return result.map((row: { id: unknown; name?: unknown; category?: unknown }) => {
            const id = Number(row.id);
            const name = kind === 'merchant' ? row.name : row.category;
            if (!Number.isSafeInteger(id) || id <= 0 || typeof name !== 'string' || !name.trim()) {
                throw new Error(`Invalid ${label.toLowerCase()} search response.`);
            }
            return { value: String(id), label: name };
        });
    }, [branchId, employeeId, kind, label]);

    useEffect(() => {
        const search = query.trim();
        if (!search || search.length > 100) return;
        const generation = requestId;
        const id = ++generation.current;
        const timeout = window.setTimeout(() => {
            fetchOptions(search, 1).then(rows => {
                if (id !== generation.current) return;
                setOptions(rows);
                setPage(1);
                setHasMore(kind === 'merchant' && rows.length === MERCHANT_PAGE_SIZE);
                setSearchError('');
            }).catch((failure: unknown) => {
                if (id === generation.current) {
                    setOptions([]);
                    setHasMore(false);
                    setSearchError(failure instanceof Error ? failure.message : `Unable to search ${label.toLowerCase()}s.`);
                }
            }).finally(() => { if (id === generation.current) setSearching(false); });
        }, 300);
        return () => { window.clearTimeout(timeout); generation.current++; };
    }, [query, kind, label, fetchOptions, retry]);

    function changeQuery(input: string) {
        requestId.current++;
        loadingMore.current = false;
        setQuery(input);
        setPage(1);
        setSearchError('');
        const search = input.trim();
        if (!search) {
            setOptions(initialOptions);
            setHasMore(kind === 'merchant' && initialOptions.length === MERCHANT_PAGE_SIZE);
            setSearching(false);
        } else {
            setOptions([]);
            setHasMore(false);
            setSearching(search.length <= 100);
            if (search.length > 100) setSearchError('Search must be 100 characters or fewer.');
        }
    }

    async function loadMore() {
        if (!hasMore || searching || loadingMore.current || disabled) return;
        const id = ++requestId.current;
        loadingMore.current = true;
        setSearching(true);
        setSearchError('');
        try {
            const rows = await fetchOptions(query.trim(), page + 1);
            if (id !== requestId.current) return;
            setOptions(previous => {
                const seen = new Set(previous.map(item => item.value));
                return [...previous, ...rows.filter(item => !seen.has(item.value))];
            });
            setPage(previous => previous + 1);
            setHasMore(rows.length === MERCHANT_PAGE_SIZE);
        } catch (failure) {
            if (id === requestId.current) setSearchError(failure instanceof Error ? failure.message : 'Unable to load more merchants.');
        } finally {
            if (id === requestId.current) {
                loadingMore.current = false;
                setSearching(false);
            }
        }
    }

    const current = options.find(option => option.value === value)
        || (selected?.value === value ? selected : null)
        || initialOptions.find(option => option.value === value)
        || (value ? { value, label: `Current ${kind} #${value}` } : null);

    return <div className={styles.lookup}>
        <label className="form-label" htmlFor={`expense-${kind}`}>{label} <span className="text-danger">*</span></label>
        <Select<ExpenseLookupOption>
            inputId={`expense-${kind}`}
            instanceId={`expense-${kind}`}
            options={options}
            value={current}
            inputValue={query}
            filterOption={null}
            classNamePrefix="expenseLookup"
            styles={lookupStyles}
            maxMenuHeight={240}
            menuShouldScrollIntoView={false}
            isClearable
            isDisabled={disabled}
            isLoading={searching}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `expense-${kind}-error` : undefined}
            placeholder={`Search ${label.toLowerCase()}s`}
            noOptionsMessage={() => searching ? 'Searching…' : searchError ? 'Search unavailable' : `No ${label.toLowerCase()}s found`}
            onInputChange={(input: string, action: InputActionMeta) => {
                if (action.action === 'input-change' && input !== query) changeQuery(input);
            }}
            onChange={(option: SingleValue<ExpenseLookupOption>) => {
                setSelected(option);
                changeQuery('');
                onChange(option?.value || '');
            }}
            onMenuScrollToBottom={() => { void loadMore(); }}
        />
        {error && <div id={`expense-${kind}-error`} className="invalid-feedback d-block">{error}</div>}
        {searchError && <p className="text-danger small mt-1" role="alert">{searchError} {query.trim().length <= 100 && <button type="button" className="btn btn-link btn-sm p-0" onClick={() => {
            if (!query.trim()) { void loadMore(); return; }
            setSearching(true); setSearchError(''); setRetry(previous => previous + 1);
        }}>Retry search</button>}</p>}
        {kind === 'merchant' && hasMore && <button type="button" className="btn btn-link btn-sm px-0" disabled={disabled || searching} onClick={() => void loadMore()}>Load more merchants</button>}
    </div>;
}
