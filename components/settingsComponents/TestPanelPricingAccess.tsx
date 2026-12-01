'use client';

import { useEffect, useState } from 'react';
import { customFetch, customPost } from '../Auth/customFetch';
import s from '../accessories/DirectoryWorkspace.module.css';

interface PricingStaff {
     employeeid: number;
     username: string;
     role: string;
     branch: number | null;
     branchName: string | null;
     active: boolean;
     managePricing: boolean;
}

export default function TestPanelPricingAccess() {
     const [staff, setStaff] = useState<PricingStaff[]>([]);
     const [loading, setLoading] = useState(true);
     const [savingEmployee, setSavingEmployee] = useState<number | null>(null);
     const [error, setError] = useState('');
     const [notice, setNotice] = useState('');

     useEffect(() => {
          let active = true;
          customFetch('testpanel/pricing-access')
               .then(response => {
                    if (response?.status !== 'success' || !Array.isArray(response.result)) {
                         throw new Error(response?.message || 'Unable to load staff pricing access.');
                    }
                    if (active) setStaff(response.result);
               })
               .catch(failure => {
                    if (active) setError(failure instanceof Error ? failure.message : 'Unable to load staff pricing access.');
               })
               .finally(() => { if (active) setLoading(false); });
          return () => { active = false; };
     }, []);

     const save = async (person: PricingStaff) => {
          setSavingEmployee(person.employeeid);
          setError('');
          setNotice('');
          try {
               const response = await customPost('testpanel/pricing-access', 'PUT', {
                    employeeid: person.employeeid,
                    managePricing: person.managePricing,
               });
               if (response?.status !== 'success') {
                    throw new Error(response?.message || 'Unable to update pricing access.');
               }
               setNotice(`Pricing access updated for ${person.username}.`);
          } catch (failure) {
               setError(failure instanceof Error ? failure.message : 'Unable to update pricing access.');
          } finally {
               setSavingEmployee(null);
          }
     };

     return (
          <section className={`${s.panel} mb-4`} aria-labelledby="test-panel-pricing-access-title">
               <div className={s.toolbar}>
                    <div>
                         <h2 id="test-panel-pricing-access-title">Staff price access</h2>
                         <p className={s.help}>Choose which staff accounts can edit test-panel prices.</p>
                    </div>
               </div>
               {error && <div className={s.error} role="alert">{error}</div>}
               {notice && <div className={s.success} role="status">{notice}</div>}
               {loading ? <div className={s.empty} role="status">Loading staff access…</div> : !staff.length ? (
                    <div className={s.empty}>No staff accounts are available for price delegation.</div>
               ) : (
                    <div className={s.tableWrap} role="region" aria-label="Staff test price access" tabIndex={0}>
                         <table className={s.table} style={{ minWidth: 620 }}>
                              <thead>
                                   <tr><th>Staff member</th><th>Role</th><th>Location</th><th>Account</th><th>Change prices</th><th>Save</th></tr>
                              </thead>
                              <tbody>
                                   {staff.map(person => (
                                        <tr key={person.employeeid}>
                                             <th scope="row">{person.username} <small>#{person.employeeid}</small></th>
                                             <td>{person.role}</td>
                                             <td>{person.branchName || (person.branch == null ? 'Unassigned' : `Location ${person.branch}`)}</td>
                                             <td>{person.active ? 'Active' : 'Inactive'}</td>
                                             <td>
                                                  <input
                                                       type="checkbox"
                                                       checked={person.managePricing}
                                                       disabled={savingEmployee !== null}
                                                       aria-label={`Allow ${person.username} to change test prices`}
                                                       onChange={event => {
                                                            setStaff(current => current.map(item => item.employeeid === person.employeeid
                                                                 ? { ...item, managePricing: event.target.checked }
                                                                 : item));
                                                            setNotice('');
                                                       }}
                                                  />
                                             </td>
                                             <td>
                                                  <button
                                                       type="button"
                                                       className={s.secondary}
                                                       disabled={savingEmployee !== null}
                                                       onClick={() => void save(person)}
                                                  >
                                                       {savingEmployee === person.employeeid ? 'Saving…' : 'Save'}
                                                  </button>
                                             </td>
                                        </tr>
                                   ))}
                              </tbody>
                         </table>
                    </div>
               )}
          </section>
     );
}
