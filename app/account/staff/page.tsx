'use client';

import { useState } from 'react';
import Link from 'next/link';
import NewPasswordInput from '../../../components/Auth/NewPasswordInput';
import { customFetchMutation } from '../../../components/Auth/customFetch';
import StaffPractitionerSetup from './StaffPractitionerSetup';
import { styles, Message, Empty, usePharmacyAccess, usePharmacyResource } from '../../pharmacy/components/PharmacyWorkspace';
import { designation as designationOptions } from '../../../components/registration/fields/Util';

const normalizeRole = (role: unknown) => String(role || '').toLowerCase().replace(/[\s_-]/g, '');
const label = (role: string) => String(role).replaceAll('_', ' ');
const fullNameFromForm = (form: HTMLFormElement | null) => {
     if (!form) return '';
     const values = new FormData(form);
     return ['designation', 'firstname', 'middlename', 'lastname']
          .map(field => String(values.get(field) || '').trim())
          .filter(Boolean)
          .join(' ');
};

export default function StaffAccessPage() {
     const access = usePharmacyAccess();
     const resource = usePharmacyResource('prime/staff-access');
     const [search, setSearch] = useState('');
     const [selected, setSelected] = useState<number | null>(null);
     const [busy, setBusy] = useState(false);
     const [error, setError] = useState('');
     const [notice, setNotice] = useState('');
     const [creating, setCreating] = useState(false);
     const [clinical, setClinical] = useState(false);
     const [createNamePreview, setCreateNamePreview] = useState('');
     const [editNamePreview, setEditNamePreview] = useState('');

     const data = resource.data;
     const actorRole = normalizeRole(access.app?.user?.role);
     const isAdmin = actorRole === 'admin' || actorRole === 'superadmin';
     const isManager = actorRole === 'manager';
     const canOpenPage = isAdmin || actorRole === 'pharmacymanager' || isManager;
     const employee = data?.people.find((person: any) => Number(person.employeeid) === selected);
     const branchName = (id: any) => data?.branches.find((branch: any) => Number(branch.branchid) === Number(id))?.name || `Location ${id}`;
     const employeeRoles = employee?.assignments.map((assignment: any) => normalizeRole(assignment.role)) || [];
     const targetIsAdmin = employeeRoles.includes('admin');
     const targetIsSuperAdmin = employeeRoles.includes('superadmin');
     const canManageSelected = (!targetIsSuperAdmin || actorRole === 'superadmin')
          && (!targetIsAdmin || isAdmin);
     const canManageAssignments = Boolean(access.manager && canManageSelected);
     const canEditProfile = Boolean(data?.canEditStaff && canManageSelected && (isAdmin || isManager));

     const act = async (url: string, body: any, method = 'POST') => {
          if (busy) return false;
          setBusy(true);
          setError('');
          setNotice('');
          try {
               const result = await customFetchMutation(url, method, body);
               if (!result?.success) {
                    throw Error(result?.error?.message || 'Unable to confirm this change. Refresh the staff list before trying again.');
               }
               setNotice(result.data?.loginUsername
                    ? `Account created. Login username: ${result.data.loginUsername}. Give the staff member their initial password securely.`
                    : result.data?.passwordUpdated || result.data?.pinUpdated
                         ? `Staff information updated.${result.data.passwordUpdated ? ' The login password was changed.' : ''}${result.data.pinUpdated ? ' The financial PIN was changed.' : ''}`
                         : result.data?.updated
                              ? 'Staff information updated.'
                    : 'Staff access updated.');
               await resource.refresh();
               return true;
          } catch (e) {
               setError(e instanceof Error ? e.message : 'Unable to save staff access');
               return false;
          } finally {
               setBusy(false);
          }
     };

     if (!canOpenPage) {
          return <main className={styles.page}><h1>Staff access</h1><Empty>An administrator or authorized manager role is required.</Empty></main>;
     }

     const filteredPeople = data?.people.filter((person: any) => (
          `${person.username} ${person.email || ''} ${person.login_username || ''}`
               .toLowerCase()
               .includes(search.toLowerCase())
     )) || [];

     return (
          <main className={styles.page} style={{ fontFamily: 'var(--theme-font-family,var(--bs-body-font-family,inherit))' }}>
               <header className={styles.header}>
                    <div>
                         <h1>Staff &amp; role access</h1>
                         <p>One company account per person. Assign roles to locations without creating duplicate identities.</p>
                    </div>
                    <div className={styles.actions}>
                         <Link className="btn btn-outline-secondary" href="/account/roles">My roles</Link>
                         {isAdmin && <Link className="btn btn-outline-secondary" href="/settings/branches">Manage locations</Link>}
                         <button className="btn btn-outline-secondary" disabled={busy || resource.loading} onClick={resource.refresh}>Refresh staff</button>
                         <button className="btn btn-primary" disabled={busy || !data?.canCreateStaff} onClick={() => {
                              setCreating(value => !value);
                              if (creating) setCreateNamePreview('');
                         }}>
                              {creating ? 'Cancel new account' : 'Create staff account'}
                         </button>
                    </div>
               </header>

               <Message error={error || resource.error} notice={notice} />
               {resource.loading && !data ? <Empty>Loading staff access...</Empty> : data && <>
                    {isAdmin && (
                         <section className={styles.card}>
                              <h2>Delegated staff permissions</h2>
                              <p>Managers can only create or edit eligible staff accounts in their own location. They cannot create or edit manager, administrator, or super-administrator accounts.</p>
                              <label className="form-check">
                                   <input
                                        className="form-check-input"
                                        type="checkbox"
                                        checked={Boolean(data.managerCreateEnabled)}
                                        disabled={busy}
                                        onChange={event => act('prime/staff-access/settings', { managerCreateEnabled: event.target.checked }, 'PUT')}
                                   />
                                   <span className="form-check-label">Allow managers to create staff accounts</span>
                              </label>
                              <label className="form-check mt-2">
                                   <input
                                        className="form-check-input"
                                        type="checkbox"
                                        checked={Boolean(data.managerEditEnabled)}
                                        disabled={busy}
                                        onChange={event => act('prime/staff-access/settings', { managerEditEnabled: event.target.checked }, 'PUT')}
                                   />
                                   <span className="form-check-label">Allow managers to edit staff information and credentials</span>
                              </label>
                         </section>
                    )}

                    {creating && data.canCreateStaff && (
                         <section className={styles.card}>
                              <h2>Create staff account</h2>
                              <p>{isManager
                                        ? 'Managers can create eligible staff accounts for their own location. Manager, administrator, and super-administrator accounts are not available.'
                                   : 'Choose the staff member’s initial role and location. Administrative and laboratory role access is restricted to administrators.'}</p>
                              <form onSubmit={async event => {
                                   event.preventDefault();
                                   const form = event.currentTarget;
                                   const values = new FormData(form);
                                   const password = String(values.get('password') || '');
                                   if (password !== String(values.get('cpassword') || '')) {
                                        setError('Passwords do not match.');
                                        return;
                                   }
                                   if (await act('prime/staff-access', {
                                        designation: values.get('designation'),
                                        firstname: values.get('firstname'),
                                        middlename: values.get('middlename'),
                                        lastname: values.get('lastname'),
                                        email: values.get('email'),
                                        mobile: values.get('mobile'),
                                        altMobile: values.get('altMobile'),
                                        dob: values.get('dob'),
                                        password,
                                        cpassword: values.get('cpassword'),
                                        pin: values.get('pin'),
                                        role: values.get('role'),
                                        branchid: Number(values.get('branchid')),
                                   })) {
                                        form.reset();
                                        setCreating(false);
                                        setCreateNamePreview('');
                                   }
                              }}>
                                   <fieldset disabled={busy || resource.loading} className="border-0 p-0">
                                        <div className={styles.grid}>
                                             <label className="form-label">Designation
                                                  <select name="designation" className="form-select" required defaultValue="" onChange={event => setCreateNamePreview(fullNameFromForm(event.currentTarget.form))}>
                                                       <option value="">Select designation</option>
                                                       {designationOptions.map((item: string) => <option value={item} key={item}>{item}</option>)}
                                                  </select>
                                             </label>
                                             <label className="form-label">Firstname<input name="firstname" className="form-control" required maxLength={100} placeholder="Enter firstname" onChange={event => setCreateNamePreview(fullNameFromForm(event.currentTarget.form))} /></label>
                                             <label className="form-label">Middlename<input name="middlename" className="form-control" maxLength={100} placeholder="Enter middlename" onChange={event => setCreateNamePreview(fullNameFromForm(event.currentTarget.form))} /></label>
                                             <label className="form-label">Lastname<input name="lastname" className="form-control" required maxLength={100} placeholder="Enter lastname" onChange={event => setCreateNamePreview(fullNameFromForm(event.currentTarget.form))} /></label>
                                             <label className="form-label">Full name<input className="form-control" value={createNamePreview} readOnly aria-label="Full name generated from designation and names" /></label>
                                             <label className="form-label">Email<input name="email" type="email" className="form-control" required maxLength={200} /></label>
                                             <label className="form-label">Mobile number<input name="mobile" type="tel" className="form-control" required inputMode="numeric" pattern="[0-9]{10}" minLength={10} maxLength={10} /></label>
                                             <label className="form-label">Alternative contact<input name="altMobile" type="tel" className="form-control" inputMode="numeric" pattern="[0-9]{10}" minLength={10} maxLength={10} /></label>
                                             <label className="form-label">Date of birth<input name="dob" type="date" className="form-control" required /></label>
                                             <label className="form-label">Initial role
                                                  <select aria-label="Initial role" name="role" className="form-select" required>
                                                       <option value="">Choose role</option>
                                                       {data.roles.map((role: string) => <option key={role} value={role}>{label(role)}</option>)}
                                                  </select>
                                             </label>
                                             <label className="form-label">Location
                                                  <select aria-label="Location" name="branchid" className="form-select" required>
                                                       <option value="">Choose location</option>
                                                       {data.branches.map((branch: any) => <option key={branch.branchid} value={branch.branchid}>{branch.name}</option>)}
                                                  </select>
                                             </label>
                                             <label className="form-label">Initial password
                                                  <NewPasswordInput name="password" type="password" autoComplete="new-password" className="form-control" required minLength={12} maxLength={72} />
                                                  <small>At least 12 characters. Share securely with the staff member.</small>
                                             </label>
                                             <label className="form-label">Confirm password<input name="cpassword" type="password" autoComplete="new-password" className="form-control" required minLength={12} maxLength={72} /></label>
                                             <label className="form-label">Financial PIN
                                                  <input name="pin" type="tel" inputMode="numeric" autoComplete="off" pattern="[0-9]{4}" minLength={4} maxLength={4} className="form-control" required />
                                                  <small>Four digits, stored securely.</small>
                                             </label>
                                        </div>
                                        <button className="btn btn-primary" disabled={busy}>{busy ? 'Creating...' : 'Create account'}</button>
                                   </fieldset>
                              </form>
                         </section>
                    )}

                    <section className={styles.card}>
                         <h2>Staff directory</h2>
                         <label className="form-label d-block">Search staff
                              <input className="form-control" type="search" value={search} onChange={event => {
                                   setSearch(event.target.value);
                                   setSelected(null);
                              }} placeholder="Name, email or login username" />
                         </label>
                         <div className="table-responsive">
                              <table className="table table-hover align-middle">
                                   <caption className="visually-hidden">Staff accounts available in your assigned locations</caption>
                                   <thead>
                                        <tr>
                                             <th scope="col">Name</th>
                                             <th scope="col">Login username</th>
                                             <th scope="col">Email</th>
                                             <th scope="col">Mobile</th>
                                             <th scope="col">Role</th>
                                             <th scope="col">Location</th>
                                             <th scope="col">Status</th>
                                             <th scope="col"><span className="visually-hidden">Actions</span></th>
                                        </tr>
                                   </thead>
                                   <tbody>
                                        {filteredPeople.map((person: any) => (
                                             <tr key={person.employeeid}>
                                                  <th scope="row">{person.username}</th>
                                                  <td>{person.login_username || '-'}</td>
                                                  <td>{person.email || '-'}</td>
                                                  <td>{person.mobile || '-'}</td>
                                                  <td>{label(person.role)}</td>
                                                  <td>{branchName(person.branch)}</td>
                                                  <td>{Number(person.activation) === 1 ? 'Active' : 'Inactive'}</td>
                                                  <td>
                                                       <button
                                                            type="button"
                                                            className="btn btn-sm btn-outline-primary"
                                                            aria-pressed={selected === Number(person.employeeid)}
                                                            onClick={() => {
                                                                 setSelected(Number(person.employeeid));
                                                                 setClinical(false);
                                                                 setEditNamePreview([person.staff_designation, person.firstname, person.middlename, person.lastname].filter(Boolean).join(' '));
                                                                 setError('');
                                                            }}
                                                       >
                                                            {selected === Number(person.employeeid) ? 'Selected' : 'View'}
                                                       </button>
                                                  </td>
                                             </tr>
                                        ))}
                                   </tbody>
                              </table>
                         </div>
                         {!filteredPeople.length && (
                         <Empty>{isManager && !data.managerCreateEnabled && !data.managerEditEnabled
                              ? 'Staff directory access is disabled. Ask an administrator to delegate staff creation or staff editing.'
                                   : 'No staff accounts found for this location.'}</Empty>
                         )}
                    </section>

                    {employee && (
                         <section className={styles.card}>
                         {canEditProfile && (
                              <>
                                   <h2>Staff information: {employee.username}</h2>
                                   <p>Update personal details and, when needed, set new login credentials. Leave credential fields blank to keep them unchanged.</p>
                                   <form onSubmit={async event => {
                                        event.preventDefault();
                                        const form = event.currentTarget;
                                        const values = new FormData(form);
                                        const password = String(values.get('password') || '');
                                        const confirmation = String(values.get('cpassword') || '');
                                        const pin = String(values.get('pin') || '');
                                        if (password !== confirmation) {
                                             setError('Passwords do not match.');
                                             return;
                                        }
                                        const updated = await act(`prime/staff-access/${employee.employeeid}/profile`, {
                                             designation: values.get('designation'),
                                             firstname: values.get('firstname'),
                                             middlename: values.get('middlename'),
                                             lastname: values.get('lastname'),
                                             email: values.get('email'),
                                             mobile: values.get('mobile'),
                                             altMobile: values.get('altMobile'),
                                             dob: values.get('dob'),
                                             ...(password ? { password } : {}),
                                             ...(confirmation ? { cpassword: confirmation } : {}),
                                             ...(pin ? { pin } : {}),
                                        }, 'PUT');
                                        if (updated) form.reset();
                                   }}>
                                        <fieldset disabled={busy || resource.loading} className="border-0 p-0">
                                             <div className={styles.grid}>
                                                  <label className="form-label">Designation
                                                       <select name="designation" className="form-select" required defaultValue={employee.staff_designation || ''} onChange={event => setEditNamePreview(fullNameFromForm(event.currentTarget.form))}>
                                                            <option value="">Select designation</option>
                                                            {designationOptions.map((item: string) => <option value={item} key={item}>{item}</option>)}
                                                       </select>
                                                  </label>
                                                  <label className="form-label">Firstname<input name="firstname" className="form-control" defaultValue={employee.firstname || ''} required maxLength={100} onChange={event => setEditNamePreview(fullNameFromForm(event.currentTarget.form))} /></label>
                                                  <label className="form-label">Middlename<input name="middlename" className="form-control" defaultValue={employee.middlename || ''} maxLength={100} onChange={event => setEditNamePreview(fullNameFromForm(event.currentTarget.form))} /></label>
                                                  <label className="form-label">Lastname<input name="lastname" className="form-control" defaultValue={employee.lastname || ''} required maxLength={100} onChange={event => setEditNamePreview(fullNameFromForm(event.currentTarget.form))} /></label>
                                                  <label className="form-label">Full name<input className="form-control" value={editNamePreview} readOnly aria-label="Full name generated from designation and names" /></label>
                                                  <label className="form-label">Email<input name="email" type="email" className="form-control" defaultValue={employee.email || ''} required maxLength={200} /></label>
                                                  <label className="form-label">Mobile number<input name="mobile" type="tel" className="form-control" defaultValue={employee.mobile || ''} required inputMode="numeric" pattern="[0-9]{10}" minLength={10} maxLength={10} /></label>
                                                  <label className="form-label">Alternative contact<input name="altMobile" type="tel" className="form-control" defaultValue={employee.alternativeMobile || ''} inputMode="numeric" pattern="[0-9]{10}" minLength={10} maxLength={10} /></label>
                                                  <label className="form-label">Date of birth<input name="dob" type="date" className="form-control" defaultValue={employee.dob ? String(employee.dob).slice(0, 10) : ''} /></label>
                                                  <label className="form-label">New login password (optional)
                                                       <NewPasswordInput name="password" type="password" autoComplete="new-password" className="form-control" minLength={12} maxLength={72} />
                                                  </label>
                                                  <label className="form-label">Confirm new password<input name="cpassword" type="password" autoComplete="new-password" className="form-control" minLength={12} maxLength={72} /></label>
                                                  <label className="form-label">New financial PIN (optional)
                                                       <input name="pin" type="tel" inputMode="numeric" autoComplete="off" pattern="[0-9]{4}" minLength={4} maxLength={4} className="form-control" />
                                                  </label>
                                             </div>
                                             <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving...' : 'Save staff information'}</button>
                                        </fieldset>
                                   </form>
                              </>
                         )}
                              <div className={styles.toolbar}>
                              <h2>{canManageAssignments ? 'Role assignments' : 'Staff account'}: {employee.username}</h2>
                                   {canManageAssignments && Number(employee.employeeid) !== Number(access.app?.user?.employeeid) && (
                                        <button type="button" className="btn btn-outline-warning" disabled={busy} onClick={() => {
                                             const active = Number(employee.activation) !== 1;
                                             if (window.confirm(`${active ? 'Activate' : 'Deactivate'} ${employee.username}'s account? They will need to sign in again.`)) {
                                                  act(`prime/staff-access/${employee.employeeid}/activation`, { active });
                                             }
                                        }}>
                                             {Number(employee.activation) === 1 ? 'Deactivate account' : 'Activate account'}
                                        </button>
                                   )}
                              </div>
                              {!canManageSelected && <p className="alert alert-warning">You cannot modify this account because its role has higher privileges than yours.</p>}
                              {canManageAssignments && isAdmin && employeeRoles.some((role: string) => ['admin', 'manager', 'doctor', 'medicalofficer', 'consultant', 'pharmacydoctor'].includes(role)) && <>
                                   <button className="btn btn-outline-primary mb-3" onClick={() => setClinical(value => !value)}>
                                        {clinical ? 'Hide practitioner setup' : 'Configure practitioner access'}
                                   </button>
                                   {clinical && <StaffPractitionerSetup key={employee.employeeid} employeeid={Number(employee.employeeid)} />}
                              </>}
                              <p>Permissions come from the selected role and location, rather than combining every assigned role. Switch away from an assignment before removing it.</p>
                              <div className="list-group mb-3">
                                   {employee.assignments.map((assignment: any) => (
                                        <div className="list-group-item d-flex flex-wrap gap-2 justify-content-between align-items-center" key={assignment.id}>
                                             <div>
                                                  <strong>{label(assignment.role)}</strong>
                                                  <span className="d-block">{branchName(assignment.branchid)}</span>
                                                  {!!assignment.is_default && <small>Original assignment</small>}
                                                  {employee.role === assignment.role && Number(employee.branch) === Number(assignment.branchid) && <span className="badge text-bg-success ms-2">In use</span>}
                                             </div>
                                             {canManageAssignments && <button
                                                  type="button"
                                                  className="btn btn-outline-danger"
                                                  disabled={busy || (employee.role === assignment.role && Number(employee.branch) === Number(assignment.branchid))}
                                                  onClick={() => {
                                                       if (window.confirm(`Remove ${label(assignment.role)} access at ${branchName(assignment.branchid)}?`)) {
                                                            act(`prime/staff-access/${employee.employeeid}/roles/${assignment.id}`, {}, 'DELETE');
                                                       }
                                                  }}
                                             >Remove role</button>}
                                        </div>
                                   ))}
                              </div>
                              {canManageAssignments && <form key={employee.employeeid} onSubmit={async event => {
                                   event.preventDefault();
                                   const values = new FormData(event.currentTarget);
                                   await act(`prime/staff-access/${employee.employeeid}/roles`, { role: values.get('role'), branchid: Number(values.get('branchid')) });
                              }}>
                                   <fieldset disabled={busy || resource.loading} className="border-0 p-0">
                                        <div className={styles.grid}>
                                             <label className="form-label">Additional role
                                                  <select aria-label="Additional role" className="form-select" name="role" required>
                                                       <option value="">Choose role</option>
                                                       {data.roles.map((role: string) => <option key={role} value={role}>{label(role)}</option>)}
                                                  </select>
                                             </label>
                                             <label className="form-label">Assigned location
                                                  <select aria-label="Assigned location" className="form-select" name="branchid" required>
                                                       <option value="">Choose location</option>
                                                       {data.branches.map((branch: any) => <option key={branch.branchid} value={branch.branchid}>{branch.name}</option>)}
                                                  </select>
                                             </label>
                                        </div>
                                        <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving...' : 'Assign role to location'}</button>
                                   </fieldset>
                              </form>}
                         </section>
                    )}
               </>}
          </main>
     );
}
