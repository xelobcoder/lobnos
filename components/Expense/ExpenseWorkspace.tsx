'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { Offcanvas } from 'react-bootstrap';
import { RiAddLine, RiBillLine, RiMoneyDollarCircleLine, RiRefreshLine, RiSearchLine, RiTimeLine } from '@remixicon/react';
import DateFilterReusable from '../operations/Laboratory/ResuableFilter/DateFilterReusable';
import { customFetch, customFetchMutation } from '../Auth/customFetch';
import { useApplicationSettings } from '../Auth/useApplicationContext';
import ExpenseReceipts from './ExpenseReceipts';
import styles from './ExpenseWorkspace.module.css';

const money=(value:any)=>`GHS ${Number(value||0).toFixed(2)}`;
type Expense={id:number;name:string;amount:number;approved:number;workflow_status?:string;merchant_name?:string;username?:string;date:string;employeeid:number;paid_amount:number;outstanding_amount:number;description?:string;rejectionmessage?:string;cancellation_reason?:string};
const approvalState=(expense:Expense)=>{
 if(expense.workflow_status==='cancelled')return{label:'Cancelled',className:styles.cancelled};
 if(expense.workflow_status==='draft')return{label:'Draft',className:styles.draft};
 if(Number(expense.approved)===1)return{label:'Approved',className:styles.active};
 if(Number(expense.approved)===2)return{label:'Rejected',className:styles.rejected};
 return{label:'Awaiting approval',className:styles.pending};
};
const paymentState=(expense:Expense)=>{
 if(Number(expense.approved)!==1)return{label:'Not payable',className:styles.unavailable};
 if(Number(expense.outstanding_amount)<=0)return{label:'Paid',className:styles.active};
 if(Number(expense.paid_amount)>0)return{label:'Partially paid',className:styles.partial};
 return{label:'Awaiting payment',className:styles.pending};
};
export default function ExpenseWorkspace({approvalOnly=false}:{approvalOnly?:boolean}){
 const params=useSearchParams(),router=useRouter(),settings=useApplicationSettings().applicationsettings;
 const employeeid=settings?.user?.employeeid,branchid=settings?.branchid;
 const [status,setStatus]=useState(approvalOnly?'requested':params?.get('status')||''),[from,setFrom]=useState(params?.get('from')||''),[to,setTo]=useState(params?.get('to')||''),[dateFilter,setDateFilter]=useState((params?.get('from')||params?.get('to'))?'Custom Range':''),[page,setPage]=useState(1),[rows,setRows]=useState<Expense[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false),[capabilities,setCapabilities]=useState<Record<number,any>>({}),[selected,setSelected]=useState<number[]>([]),[detail,setDetail]=useState<Expense|null>(null),[notice,setNotice]=useState(''),[search,setSearch]=useState('');
 const generation=useRef(0),lock=useRef(false);
 const load=async()=>{const token=++generation.current;setLoading(true);setError('');try{if(from&&to&&from>to)throw new Error('The end date must be on or after the start date.');const query=new URLSearchParams({page:String(page),count:'25',employeeid:String(employeeid),branchid:String(branchid),status:status==='mine'?'':status,scope:status==='mine'?'mine':'',from,to});const result=await customFetch(`expenses/records?${query}`);if(token!==generation.current)return;if(!Array.isArray(result))throw new Error(result?.message||'Unable to load expenses.');setRows(result);setSelected([]);setCapabilities({});const allowed=await Promise.all(result.map(async(row:Expense)=>{const response=await customFetch(`expenses/${row.id}/next-actions`);if(!response?.success)throw new Error(response?.message||`Unable to check actions for expense #${row.id}.`);return [row.id,response];}));if(token===generation.current)setCapabilities(Object.fromEntries(allowed));}catch(e:any){if(token===generation.current){setRows([]);setError(e.message);}}finally{if(token===generation.current)setLoading(false);}};
 useEffect(()=>{if(employeeid&&branchid)void load();return()=>{generation.current++;};},[employeeid,branchid,page,status,from,to]);
 const applyFilter=(key:'status'|'from'|'to',value:string)=>{setPage(1);setSelected([]);if(key==='status')setStatus(value);else if(key==='from')setFrom(value);else setTo(value);};
 const decide=async(ids:number[],decision:'approved'|'rejected')=>{if(lock.current||!ids.length)return;let reason='';if(decision==='rejected'){const answer=window.prompt('Why are these expenses being rejected?');if(answer===null)return;reason=answer.trim();if(reason.length<3){setError('Enter a rejection reason of at least 3 characters.');return;}}else if(!window.confirm(`Approve ${ids.length} expense${ids.length===1?'':'s'}? Payment is recorded separately.`))return;lock.current=true;setBusy(true);setError('');try{const response=await customFetchMutation('expense/pending/decision','POST',ids.map(id=>({expenseid:id,status:decision,information:reason})));if(!response?.success)throw new Error(response?.message||'Unable to process decisions.');setNotice(`${ids.length} expense${ids.length===1?'':'s'} ${decision}.${response.invoiceErrors?.length?' Approval succeeded; some invoices need attention. Open Invoices to continue.':''}`);setDetail(null);await load();}catch(e:any){setError(e.message);}finally{lock.current=false;setBusy(false);}};
 const submitDraft=async(id:number)=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');try{const response=await customFetchMutation(`expenses/${id}/submit`,'POST',{});if(!response?.success)throw new Error(response?.message||'Unable to submit draft.');setDetail(null);setNotice('Expense submitted for approval.');await load();}catch(e:any){setError(e.message);}finally{lock.current=false;setBusy(false);}};
 const cancelExpense=async(id:number)=>{if(lock.current)return;const answer=window.prompt('Why should this expense be cancelled?');if(answer===null)return;const reason=answer.trim();if(reason.length<3||reason.length>1000){setError('Enter a cancellation reason between 3 and 1000 characters.');return;}lock.current=true;setBusy(true);setError('');try{const response=await customFetchMutation(`expenses/${id}/cancel`,'POST',{reason});if(!response?.success)throw new Error(response?.message||'Unable to cancel expense.');setDetail(null);setNotice('Expense cancelled.');await load();}catch(e:any){setError(e.message);}finally{lock.current=false;setBusy(false);}};
 const canApprove=(expense:Expense)=>Number(expense.approved)===0&&capabilities[expense.id]?.canApprove===true;
 const canReject=(expense:Expense)=>Number(expense.approved)===0&&capabilities[expense.id]?.canReject===true;
 const canReview=(expense:Expense)=>canApprove(expense)||canReject(expense);
 const visible=rows.filter(row=>`${row.name} ${row.merchant_name||''} ${row.username||''}`.toLowerCase().includes(search.toLowerCase())),eligible=visible.filter(canReview),allSelected=!!eligible.length&&eligible.every(row=>selected.includes(row.id));
 const pagePendingApprovals=rows.filter(row=>Number(row.approved)===0&&!['draft','cancelled'].includes(row.workflow_status||'')).length;
 const pageOutstanding=rows.reduce((total,row)=>total+(Number(row.approved)===1?Math.max(0,Number(row.outstanding_amount)||0):0),0);
 const openDetail=async(row:Expense)=>{setDetail(row);try{const result=await customFetch(`expenses/record/single?expenseid=${row.id}&employeeid=${employeeid}&branchid=${branchid}`);if(!result?.[0])throw new Error(result?.message||'Unable to load expense details.');setDetail(previous=>previous?.id===row.id?{...row,...result[0]}:previous);}catch(e:any){setError(e.message);}};
 return <main className={styles.workspace}>
  <header className={styles.header}>
   <div className={styles.heading}>
    <span className={styles.icon}><RiBillLine size={24} aria-hidden="true"/></span>
    <div><span className={styles.eyebrow}>Billing / Payments</span><h1>{approvalOnly?'Expenses awaiting approval':'Expenses'}</h1><p>{approvalOnly?'Review supporting documents, then approve or reject pending expenses individually or together.':'Track each expense from submission and review through to payment.'}</p></div>
   </div>
   <div className={styles.actions}>
    <button className={styles.secondary} type="button" disabled={loading||busy} onClick={load}><RiRefreshLine size={18} aria-hidden="true"/>{loading?'Refreshing…':'Refresh'}</button>
    <Link className={styles.secondary} href="/billing/expenses/invoices">Invoices & payments</Link>
    <Link className={styles.primary} href="/billing/expenses/create-new-expense"><RiAddLine size={18} aria-hidden="true"/>New expense</Link>
   </div>
  </header>
  <nav className={styles.subnav} aria-label="Expense settings"><span>Manage:</span>{approvalOnly&&<Link href="/billing/expenses">All expenses</Link>}<Link href="/billing/expenses/controls">Expense controls</Link><Link href="/billing/expenses/payment-accounts">Payment sources</Link></nav>
  <div className={styles.stats} aria-label="Expense overview">
   <div className={styles.stat}><span className={styles.icon}><RiBillLine size={21} aria-hidden="true"/></span><div><strong>{loading?'—':rows.length}</strong><span>Expenses on this page</span></div></div>
   <div className={styles.stat}><span className={styles.icon}><RiTimeLine size={21} aria-hidden="true"/></span><div><strong>{loading?'—':pagePendingApprovals}</strong><span>Awaiting approval on this page</span></div></div>
   <div className={styles.stat}><span className={styles.icon}><RiMoneyDollarCircleLine size={21} aria-hidden="true"/></span><div><strong>{loading?'—':money(pageOutstanding)}</strong><span>Outstanding on this page</span></div></div>
  </div>
  <section className={`${styles.panel} ${styles.resultsPanel}`} aria-label="Expense records" aria-busy={loading}>
   <div className={styles.toolbar}>
    <div className={styles.field}><label htmlFor="expense-search"><RiSearchLine size={16} aria-hidden="true"/>Search expenses</label><input id="expense-search" type="search" placeholder="Expense, merchant or submitter" value={search} onChange={e=>setSearch(e.target.value)}/></div>
    <div className={styles.field}><label htmlFor="expense-status">Status</label>{approvalOnly?<select id="expense-status" value="requested" disabled><option value="requested">Awaiting approval</option></select>:<select id="expense-status" value={status} onChange={e=>e.target.value==='requested'?router.push('/billing/expenses/awaiting-approval'):applyFilter('status',e.target.value)}><option value="">All expenses</option><option value="mine">My expenses</option><option value="requested">Awaiting approval</option><option value="awaiting_payment">Awaiting payment</option><option value="paid">Paid</option><option value="rejected">Rejected</option><option value="cancelled">Cancelled</option></select>}</div>
    <div className={styles.field}><label htmlFor="expense-date-range">Date range</label><DateFilterReusable id="expense-date-range" value={dateFilter} onChange={setDateFilter} onDateRangeChange={(startDate,endDate)=>{setFrom(startDate);setTo(endDate);setPage(1);setSelected([]);}} label="Date range" className={styles.dateFilter} startDate={from||undefined} endDate={to||undefined} clearOnEmpty/></div>
    <button className={styles.secondary} type="button" onClick={()=>{setFrom('');setTo('');setDateFilter('');setStatus(approvalOnly?'requested':'');setSearch('');setSelected([]);setPage(1);router.replace(approvalOnly?'/billing/expenses/awaiting-approval':'/billing/expenses');}}>Clear filters</button>
   </div>
   {notice&&<div role="status" className={styles.success}>{notice}</div>}
   {error&&<div role="alert" className={styles.error}><span>{error}</span><button className={styles.textButton} type="button" onClick={load}>Retry</button></div>}
   {selected.length>0&&<div className={styles.bulkBar} aria-live="polite"><strong>{selected.length} selected</strong><button type="button" disabled={busy||selected.some(id=>!capabilities[id]?.canApprove)} className={styles.primary} onClick={()=>decide(selected,'approved')}>Approve selected</button><button type="button" disabled={busy||selected.some(id=>!capabilities[id]?.canReject)} className={styles.danger} onClick={()=>decide(selected,'rejected')}>Reject selected</button><button type="button" className={styles.textButton} onClick={()=>setSelected([])}>Clear selection</button></div>}
   {loading?<div className={styles.empty} role="status">Loading expenses and available actions…</div>:!error&&<>
    {visible.length>0?<><p className={styles.scrollHint}>Scroll horizontally to view all expense fields.</p><div className={styles.tableWrap} tabIndex={0} role="region" aria-label="Expense results"><table className={`${styles.table} ${styles.expenseTable}`}><thead><tr><th scope="col"><input type="checkbox" aria-label="Select reviewable expenses on this page" checked={allSelected} disabled={!eligible.length||busy} onChange={e=>setSelected(e.target.checked?eligible.map(row=>row.id):[])}/></th><th scope="col">Expense</th><th scope="col">Merchant / submitter</th><th scope="col">Date</th><th scope="col">Approval</th><th scope="col">Payment</th><th scope="col" className={styles.amount}>Amount</th><th scope="col" className={styles.amount}>Paid / outstanding</th><th scope="col">Actions</th></tr></thead>
     <tbody>{visible.map(row=>{const approval=approvalState(row),payment=paymentState(row);return <tr key={row.id}><td><input aria-label={`Select ${row.name} for review`} type="checkbox" checked={selected.includes(row.id)} disabled={!canReview(row)||busy} onChange={e=>setSelected(previous=>e.target.checked?[...previous,row.id]:previous.filter(id=>id!==row.id))}/></td><td><button type="button" className={styles.name} onClick={()=>openDetail(row)}>{row.name}</button><p className={styles.meta}>#{row.id}</p></td><td><strong>{row.merchant_name||'Merchant not recorded'}</strong><p className={styles.meta}>{row.username||'Submitter not recorded'}</p></td><td>{row.date?new Date(row.date).toLocaleDateString('en-GB'):'—'}</td><td><span className={`${styles.badge} ${approval.className}`}>{approval.label}</span></td><td><span className={`${styles.badge} ${payment.className}`}>{payment.label}</span></td><td className={styles.amount}>{money(row.amount)}</td><td className={styles.amount}>{money(row.paid_amount)}<p className={styles.meta}>{row.workflow_status==='cancelled'?'Cancelled':`Due ${money(row.outstanding_amount)}`}</p></td><td><button type="button" className={styles.primary} onClick={()=>openDetail(row)}>Review</button></td></tr>})}</tbody></table></div></>:<div className={styles.empty}><RiBillLine size={32} aria-hidden="true"/><h2>{rows.length?'No matching expenses':approvalOnly?'No expenses are awaiting approval':'No expenses found'}</h2><p>{rows.length?'Try changing your search or clearing the filters.':approvalOnly?'There are no expenses awaiting approval for these filters.':'Expenses matching these filters will appear here.'}</p>{rows.length>0&&<button type="button" className={styles.secondary} onClick={()=>{setSearch('');setFrom('');setTo('');setDateFilter('');setStatus(approvalOnly?'requested':'');setPage(1);}}>Clear filters</button>}</div>}
    <footer className={`${styles.footer} ${styles.pagination}`}><span className={styles.muted} aria-live="polite">Page {page} · {visible.length} of {rows.length} expenses</span><nav className={styles.pager} aria-label="Expense pages"><button type="button" className={styles.secondary} disabled={page===1||busy} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page}</span><button type="button" className={styles.secondary} disabled={rows.length<25||busy} onClick={()=>setPage(page+1)}>Next</button></nav></footer>
   </>}
  </section>
  <Offcanvas className={styles.drawer} data-expense-drawer="true" show={!!detail} onHide={()=>setDetail(null)} placement="end" style={{width:'min(680px,100%)'}}><Offcanvas.Header closeButton><Offcanvas.Title>{detail?.name}</Offcanvas.Title></Offcanvas.Header><Offcanvas.Body>{detail&&<>
   <div className={styles.detailSummary}><strong>{money(detail.amount)}</strong><span>Expense #{detail.id}</span><span className={`${styles.badge} ${approvalState(detail).className}`}>{approvalState(detail).label}</span></div><p className={styles.expenseDescription}>{detail.description||'No description recorded.'}</p>{detail.rejectionmessage&&<div className="alert alert-danger">{detail.rejectionmessage}</div>}{detail.cancellation_reason&&<div className="alert alert-secondary">Cancellation reason: {detail.cancellation_reason}</div>}<p>Paid: {money(detail.paid_amount)} · {detail.workflow_status==='cancelled'?'Cancelled':`Outstanding: ${money(detail.outstanding_amount)}`}</p>
   {error&&<div role="alert" className={styles.error}>{error}</div>}
   {Number(detail.approved)===0&&!['draft','cancelled'].includes(detail.workflow_status||'')&&!canApprove(detail)&&capabilities[detail.id]?.reason&&<p>{capabilities[detail.id].reason}</p>}
   {Number(detail.approved)===1&&Number(detail.outstanding_amount)>0&&!capabilities[detail.id]?.canPay&&capabilities[detail.id]?.payReason&&<p>{capabilities[detail.id].payReason}</p>}
   <div className={styles.detailActions}>
    {capabilities[detail.id]?.canSubmit&&<button type="button" className={styles.primary} disabled={busy} onClick={()=>submitDraft(detail.id)}>Submit for approval</button>}
    {capabilities[detail.id]?.canCancel&&<button type="button" className={styles.danger} disabled={busy} onClick={()=>cancelExpense(detail.id)}>Cancel expense</button>}
    {canApprove(detail)&&<button type="button" className={styles.primary} disabled={busy} onClick={()=>decide([detail.id],'approved')}>Approve expense</button>}
    {canReject(detail)&&<button type="button" className={styles.danger} disabled={busy} onClick={()=>decide([detail.id],'rejected')}>Reject expense</button>}
    {capabilities[detail.id]?.canEdit&&<Link className={styles.secondary} href={`/billing/expenses/edit-expense?id=${detail.id}`}>Edit expense</Link>}
    {capabilities[detail.id]?.canPay&&Number(detail.approved)===1&&Number(detail.outstanding_amount)>0&&<Link className={styles.primary} href={`/billing/expenses/invoices?payExpense=${detail.id}`}>Record payment</Link>}
    <Link className={styles.secondary} href={`/billing/expenses/expense-audit-log/${detail.id}`}>View history</Link>
   </div><ExpenseReceipts key={detail.id} expenseId={detail.id} editable={Number(detail.approved)!==1}/>
  </>}</Offcanvas.Body></Offcanvas>
 </main>;
}
