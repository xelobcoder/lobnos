"use client"
import React from 'react';
import PrimeTable from '../accessories/Datatables/PrimeTable';
import { useApplicationSettings } from '../Auth/useApplicationContext';
import { handleLoginHistoryServerProcessing } from '../serverActions/ActionFiltering';
import { customFetchMutation } from '../Auth/customFetch';
import { roleAllowed } from '../Auth/roles';
import { RiLoginBoxLine, RiLogoutBoxRLine, RiTimeLine } from '@remixicon/react';

interface LoginHistory { keyid: number; username: string; isActive: boolean; loginTime: string; actualLogout: string | number | null; logoutTime: string; forcedLogoutByName?: string; forcedLogoutBy?: number; forcedLogoutAt?: string; forcedLogoutReason?: string; browserInformation?: { userAgent?: string; ip?: string | null; location?: { city: string | null; region: string | null; country: string | null; accuracyRadiusKm: number | null } | null } }
export default function ApplicationUserLoginHx({ history, employeeid, onChanged }: { history: LoginHistory[]; employeeid: string | number; onChanged?: () => void }) {
    const { applicationsettings } = useApplicationSettings();
    const { role } = applicationsettings.user;
    const formatDate = (value: string) => {
        return `${new Date(value).toLocaleDateString()} ${new Date(value).toLocaleTimeString()}`;
    };
    const formatDuration = (loginTime: string, actualLogout: LoginHistory['actualLogout'], isActive: boolean) => {
        const start = new Date(loginTime).getTime();
        const hasLoggedOut = actualLogout !== 0 && actualLogout !== null && actualLogout !== '';
        const end = hasLoggedOut ? new Date(String(actualLogout)).getTime() : isActive ? Date.now() : NaN;
        if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return '-';

        const totalMinutes = Math.floor((end - start) / 60000);
        const days = Math.floor(totalMinutes / 1440);
        const hours = Math.floor((totalMinutes % 1440) / 60);
        const minutes = totalMinutes % 60;
        return [
            days ? `${days}d` : '',
            hours ? `${hours}h` : '',
            minutes || (!days && !hours) ? `${minutes}m` : '',
        ].filter(Boolean).join(' ');
    };

    const handleSessionLogout = async (sessionKey: number, username: string) => {
        if (!window.confirm(`Sign out ${username} from this session? They will be signed out on their next request.`)) return;
        const reason = window.prompt("Reason for signing this user out (optional):") ?? "";
        try {
            const response = await customFetchMutation(`security/sessions/${sessionKey}/force-logout`, "POST", { reason, employeeid: applicationsettings.user.employeeid });
            if (response?.status === "success") {
                alert("User has been signed out successfully.");
                onChanged?.();
            } else {
                alert(response?.message || "Failed to sign out the user. Please try again.");
            }
        } catch {
            alert("Failed to sign out the user. Please try again.");
        }
    };

    const columns = [
        {
            Header: "employee", accessor: 'username', Cell: ({ row }: { row: { original: LoginHistory } }) => (
                <div style={{ position: 'sticky', left: 0, zIndex: 1, backgroundColor: 'var(--bs-body-bg)', minWidth: 170 }}>
                    <strong className="text-truncate d-inline-block" style={{ maxWidth: 170 }} title={row.original.username}>{row.original.username}</strong>
                    <div className="small text-muted text-nowrap">
                        <RiLoginBoxLine size={14} className="me-1" aria-hidden="true" />
                        <time dateTime={row.original.loginTime}>{formatDate(row.original.loginTime)}</time>
                    </div>
                </div>
            )
        },
        {
            Header: "session", accessor: "actualLogout", Cell: ({ row }: { row: { original: LoginHistory } }) => {
                const { actualLogout, isActive, loginTime } = row.original;
                const hasLoggedOut = actualLogout !== 0 && actualLogout !== null && actualLogout !== '';
                return (
                    <div className="text-nowrap">
                        <div className="small">
                            <RiLogoutBoxRLine size={14} className="me-1" aria-hidden="true" />
                            {hasLoggedOut ? formatDate(String(actualLogout)) : isActive ? 'Still active' : 'Not recorded'}
                        </div>
                        <div className="small text-muted">
                            <RiTimeLine size={14} className="me-1" aria-hidden="true" />
                            Duration: {formatDuration(loginTime, actualLogout, isActive)}
                        </div>
                    </div>
                );
            }
        },
        { Header: "system timeout", accessor: 'logoutTime', Cell: ({ value }: { value: string }) => formatDate(value) },
        {
            Header: 'Browser / device', accessor: "", Cell: ({ row }: { row: { original: LoginHistory } }) => {
                const userAgent = row.original.browserInformation?.userAgent || '';
                return <span className="d-inline-block text-truncate align-middle" style={{ maxWidth: 240 }} title={userAgent}>{userAgent || '-'}</span>;
            }
        },
        {
            Header: 'IP address / location', accessor: "", Cell: ({ row }: { row: { original: LoginHistory } }) => {
                const location = row.original.browserInformation?.location;
                const label = [location?.city, location?.region, location?.country].filter(Boolean).join(', ');
                return (
                    <div className="small">
                        <div>IP: {row.original.browserInformation?.ip || '-'}</div>
                        <div className="text-muted" title={location?.accuracyRadiusKm ? `Approximate radius: ${location.accuracyRadiusKm} km` : undefined}>
                            Location: {label || '-'}
                        </div>
                    </div>
                );
            }
        },
        {
            Header: 'action', accessor: '', Cell: ({ row }: { row: { original: LoginHistory } }) => {
                const { keyid, username, isActive } = row.original;
                return <button disabled={!isActive || !roleAllowed(role, ["admin", "manager"])} onClick={() => handleSessionLogout(keyid, username)} className="btn btn-danger btn-sm">sign out user</button>;
            }
        }
    ];



    return (
        <div>
            <div className="d-flex flex-wrap gap-3 small mb-2" aria-label="Session status colors">
                <span><span className="d-inline-block rounded-circle me-1" style={{ width: 10, height: 10, backgroundColor: 'color-mix(in srgb, var(--bs-success) 20%, var(--bs-body-bg))' }} />Logged in</span>
                <span><span className="d-inline-block rounded-circle me-1" style={{ width: 10, height: 10, backgroundColor: 'color-mix(in srgb, var(--bs-warning) 25%, var(--bs-body-bg))' }} />Signed out by admin</span>
                <span><span className="d-inline-block rounded-circle me-1" style={{ width: 10, height: 10, backgroundColor: 'color-mix(in srgb, var(--bs-danger) 16%, var(--bs-body-bg))' }} />Logged out</span>
            </div>
            <PrimeTable column={columns} data={history}
                serverSideFiltering={true}
                urlparams={{ employeeid }}
                handleSeverSideProcessing={handleLoginHistoryServerProcessing}
                filtering={false}
                rowStyling={{
                    type: "custom",
                    getRowStyle: (session: LoginHistory) => ({
                        backgroundColor: session.isActive
                            ? 'color-mix(in srgb, var(--bs-success) 20%, var(--bs-body-bg))'
                            : session.forcedLogoutAt
                                ? 'color-mix(in srgb, var(--bs-warning) 25%, var(--bs-body-bg))'
                                : 'color-mix(in srgb, var(--bs-danger) 16%, var(--bs-body-bg))',
                    }),
                }} />
        </div>
    );
}