'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { RiTeamLine, RiUserAddLine } from '@remixicon/react';
import UserList from '../Auth/Roles/userList';
import { activateInstitutionUser, customPost } from '../Auth/customFetch';
import { buildLoginQueryServerSide } from '../serverActions/ActionFiltering';

const EMPTY_FILTERS = { name: '', role: '', email: '', contact: '' };
const PAGE_SIZE = 10;

export default function ApplicationUsersPage({ users }) {
     const [currentUsers, setCurrentUsers] = useState(users || []);
     const [draftFilters, setDraftFilters] = useState(EMPTY_FILTERS);
     const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);
     const [tableKey, setTableKey] = useState(0);
     const [loading, setLoading] = useState(false);
     const [error, setError] = useState('');
     const router = useRouter();

     const loadUsers = async (filters) => {
          setLoading(true);
          setError('');
          try {
               const response = await buildLoginQueryServerSide({
                    count: PAGE_SIZE,
                    page: 1,
                    sortby: 'DESC',
                    ...filters,
               });
               if (response.error) throw new Error('Unable to load users with these filters. Please try again.');
               setAppliedFilters(filters);
               setCurrentUsers(response.result);
               setTableKey(value => value + 1);
          } catch (failure) {
               setError(failure instanceof Error ? failure.message : 'Unable to load users.');
          } finally {
               setLoading(false);
          }
     };

     const handleDelete = async (id) => {
          if (!window.confirm('Are you sure you want to delete this user?')) return;
          try {
               const response = await customPost('logins', 'DELETE', { id });
               if (response?.statusCode !== 200) {
                    throw new Error(response?.message || 'Unable to delete this user.');
               }
               await loadUsers(appliedFilters);
          } catch (failure) {
               setError(failure instanceof Error ? failure.message : 'Unable to delete this user.');
          }
     };

     const refreshUsers = () => loadUsers(appliedFilters);

     return (
          <div className="container-fluid">
               <div className="d-flex justify-content-between align-items-center mb-4 p-3 bg-white rounded-3">
                    <div className="d-flex align-items-center gap-3">
                         <RiTeamLine className="text-primary" size={24} />
                         <h2 className="h4 mb-0 text-primary">Employee Management</h2>
                    </div>
                    <button
                         className="btn btn-primary btn-sm d-flex align-items-center gap-2"
                         onClick={() => router.push('/authentication/register')}
                    >
                         <RiUserAddLine size={18} />
                         Add New Employee
                    </button>
               </div>

               {error && <div className="alert alert-danger" role="alert">{error}</div>}

               <form aria-label="Filter users" className="card card-body mb-4" onSubmit={event => {
                    event.preventDefault();
                    void loadUsers(Object.fromEntries(
                         Object.entries(draftFilters).map(([key, value]) => [key, value.trim()])
                    ));
               }}>
                    <div className="row g-3 align-items-end">
                         <div className="col-12 col-sm-6 col-lg-2">
                              <label className="form-label" htmlFor="users-filter-name">Name</label>
                              <input id="users-filter-name" className="form-control" value={draftFilters.name}
                                   onChange={event => setDraftFilters(filters => ({ ...filters, name: event.target.value }))} />
                         </div>
                         <div className="col-12 col-sm-6 col-lg-2">
                              <label className="form-label" htmlFor="users-filter-email">Email</label>
                              <input id="users-filter-email" type="text" inputMode="email" className="form-control" value={draftFilters.email}
                                   onChange={event => setDraftFilters(filters => ({ ...filters, email: event.target.value }))} />
                         </div>
                         <div className="col-12 col-sm-6 col-lg-2">
                              <label className="form-label" htmlFor="users-filter-role">Role</label>
                              <input id="users-filter-role" className="form-control" value={draftFilters.role}
                                   onChange={event => setDraftFilters(filters => ({ ...filters, role: event.target.value }))} />
                         </div>
                         <div className="col-12 col-sm-6 col-lg-2">
                              <label className="form-label" htmlFor="users-filter-contact">Contact number</label>
                              <input id="users-filter-contact" type="tel" className="form-control" value={draftFilters.contact}
                                   onChange={event => setDraftFilters(filters => ({ ...filters, contact: event.target.value }))} />
                         </div>
                         <div className="col-12 col-sm-6 col-lg-4 d-flex align-items-end gap-2">
                              <button className="btn btn-primary" type="submit" disabled={loading}>
                                   {loading ? 'Filtering...' : 'Apply filters'}
                              </button>
                              <button className="btn btn-outline-secondary" type="button" disabled={loading}
                                   onClick={() => {
                                        setDraftFilters(EMPTY_FILTERS);
                                        void loadUsers(EMPTY_FILTERS);
                                   }}>
                                   Clear filters
                              </button>
                         </div>
                    </div>
               </form>

               <UserList
                    key={tableKey}
                    users={currentUsers}
                    handleDelete={handleDelete}
                    activateUser={activateInstitutionUser}
                    setCurrentUsers={setCurrentUsers}
                    updateRefresh={refreshUsers}
                    filters={appliedFilters}
               />
          </div>
     );
}
