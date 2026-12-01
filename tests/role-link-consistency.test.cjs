const loadBackendTransport = require('./helpers/backend-transport.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),test=require('node:test'),ts=require('typescript');
const root=path.resolve(__dirname,'..'),cache=new Map();
let sessionUser={role:'scientist',employeeid:7,branch:1};
let stockAccessQuery=null;
let panelAccessResponse={success:true,employeeid:7,tenantId:2,branchid:1,can_view:true,can_manage:true,can_delegate:true};
function load(file){
 if(cache.has(file))return cache.get(file);
 const exports={};cache.set(file,exports);
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React}}).outputText,{
  exports,React:{createElement:(type,props,...children)=>({type,props:{...props,children}})},TextEncoder,URL,AbortSignal,console,
  process:{env:{NODE_ENV:'development',DEVELOPMENT_BASEURL:'https://backend.example.test/api/v1/',JWT_SECRET_KEY:'fixture'}},
  fetch:async()=>({ok:true,json:async()=>({...panelAccessResponse,data:[{department:'laboratory',can_request:true},{department:'imaging',can_receive:true}]})}),
  require:name=>{
   if(name.endsWith('.module.css'))return {default:new Proxy({},{get:(_,key)=>String(key)}),__esModule:true};
   if(name==='next/server'){const response=type=>({type,headers:new Headers(),cookies:{delete(){}}});return {NextResponse:{next:()=>response('next'),redirect:url=>({...response('redirect'),url:String(url)})}};}
   if(name==='jose')return {jwtVerify:async()=>({payload:{user:sessionUser,tenantId:2,settings}})};
   if(name==='next/link')return {default:'Link',__esModule:true};
   if(name==='next/navigation')return {useSearchParams:()=>({get:()=>stockAccessQuery})};
   if(name.endsWith('/useApplicationContext'))return {useApplicationSettings:()=>({applicationsettings:{user:sessionUser,settings:{}}})};
   if(name.includes('serverBackendAccess'))return { assertBackendTransport: loadBackendTransport(), getBackendAuthorization:()=>undefined};
   if(name==='@remixicon/react')return new Proxy({},{get:()=>()=>null});
   if(name==='react')return {createElement:(type,props,...children)=>({type,props:{...props,children}})};
   if(!name.startsWith('.'))throw Error('Unexpected dependency '+name);
   const base=path.resolve(path.dirname(file),name);
   const resolved=['.ts','.tsx','.js'].map(ext=>base+ext).find(fs.existsSync);
   if(!resolved)throw Error('Missing '+base);
   return load(resolved);
  }
 });return exports;
}
const policy=load(path.join(root,'lib/roleNavigationPolicy.ts'));
const sidebars=load(path.join(root,'components/Layout/links/RoleSidebars.tsx'));
const applicationSettingsLinks=load(path.join(root,'components/Layout/links/categories/ApplicationSettingsLinks.tsx')).ApplicationSettingsLinks;
const settings={allowScientistToRegisterClient:1,departmentStock:['laboratory','imaging'],testPanelsManagement:true};
const {proxy}=load(path.join(root,'proxy.ts'));
function flatten(items){return items.flatMap(item=>[...(item.link?[item.link]:[]),...flatten(item.children||[])]);}
function flattenTitles(items){return items.flatMap(item=>[item.title,...flattenTitles(item.children||[])]);}
function pageExists(href){const directory=path.join(root,'app',href.split(/[?#]/)[0]);return ['page.tsx','page.jsx','page.js'].some(file=>fs.existsSync(path.join(directory,file)));}
for(const role of ['scientist','labscientist','sonographer','phelobotomist','phlebotomist','customer service representative','crm','frontdesk','cashier','billing','marketer','storekeeper','accountant','head_of_laboratory','head_of_imaging','doctor','medical_officer','consultant','nurse','nursing','pharmacy_doctor','pharmacy_nurse','pharmacy_manager','pharmacy_accountant','pharmacy_storekeeper','pharmacy_cashier','pharmacy_dispensary_officer','pharmacist']){
 test(role+' exposes only accessible, existing workspace links',async()=>{
  sessionUser={role,employeeid:7,branch:1};
  const links=flatten(sidebars.filterRoleSidebar(sidebars.roleSidebarSource(role,[]),role,settings));
  assert.ok(links.length>0);
  for(const href of links){assert.equal(policy.canAccessRolePage(role,href,settings),true,href);assert.ok(pageExists(href),role+' links to missing page '+href);}
  const shortcuts=sidebars.roleSidebarQuickLinks(role,[],settings);
  for(const item of shortcuts){assert.equal(policy.canAccessRolePage(role,item.href,settings),true);assert.ok(pageExists(item.href),item.href);}
  for(const href of new Set([...links,...shortcuts.map(item=>item.href)])){
   const result=await proxy({url:'https://app.example.test'+href,nextUrl:{pathname:href},cookies:{get:()=>({value:'fixture-token'})}});
   if(href==='/billing/expenses'&&['admin','manager','accountant'].includes(role)){
    assert.equal(result.type,'redirect');
    assert.ok(result.url.endsWith('/billing/expenses/expenselist'));
   }else assert.equal(result.type,'next',role+' proxy rejects visible link '+href);
  }
 });
}
test('CRM lead shortcuts can reach the acquisition workspace after redirect',()=>{
 for(const role of ['crm','customer service representative']){
  assert.equal(policy.canAccessRolePage(role,'/crm/acquisition'),true,role);
  for(const path of ['/crm/leads/list','/crm/leads/follow-up','/crm/leads/create-customers-lead'])
   assert.equal(policy.canAccessRolePage(role,path),true,`${role} ${path}`);
 }
 assert.equal(policy.canAccessRolePage('marketer','/crm/acquisition'),true);
 for(const role of ['cashier','scientist','patient'])
  assert.equal(policy.canAccessRolePage(role,'/crm/acquisition'),false,role);
});
test('CRM can access Daily Sales Report from billing requests',()=>{
 const links=sidebars.roleSidebarSource('crm',[]);
 const billingRequests=links.find(item=>item.title==='Billing requests');
 assert.ok(billingRequests?.children.some(item=>item.link==='/billing/sales/branches'));
 assert.equal(policy.canAccessRolePage('crm','/billing/sales/branches',settings),true);
 assert.ok(sidebars.roleSidebarQuickLinks('crm',[],settings).some(item=>item.href==='/billing/sales/branches'));
});
test('daily sales chart breakdown is restricted to managers, accountants and admins',()=>{
 for(const role of ['admin','accountant','manager','super_admin'])assert.equal(policy.canViewDailySalesBreakdown(role),true,role);
 for(const role of ['cashier','crm','scientist','patient'])assert.equal(policy.canViewDailySalesBreakdown(role),false,role);
});
test('CRM menu preserves the SMS section and its original links',()=>{
 const links=sidebars.roleSidebarSource('crm',[]);
 const sms=links.filter(item=>item.title==='SMS');
 assert.equal(sms.length,1);
 assert.equal(sms[0].link,'');
 assert.deepEqual([...sms[0].children.map(item=>item.link)],[
  '/communications/sms/dashboard',
  '/communications/sms/jobs',
  '/communications/sms/jobs/list',
  '/communications/sms/templates'
 ]);
});
test('CRM applications menu continues to render the original role shortcuts',()=>{
 const layout=fs.readFileSync(path.join(root,'components/Layout/PrimeLayout.tsx'),'utf8');
 assert.match(layout,/roleLinks\.length === 0/);
 assert.match(layout,/roleLinks\.map\(\(link, index\) => renderApplicationTile/);
 assert.doesNotMatch(layout,/isCrmApplicationMenu|crmApplicationGroups|crmApplicationMenuLinks/);
});
test('laboratory panel entry is shown only with explicit permission',()=>{
 const panel='/operations/laboratory/test-panels/testlist';
 assert.equal(policy.canAccessRolePage('scientist',panel),false);
 assert.equal(policy.canAccessRolePage('scientist',panel,settings),true);
 assert.equal(policy.canAccessRolePage('sonographer',panel,settings),false);
 const viewOnly={testPanelsView:true,testPanelsManagement:false};
 assert.equal(policy.canAccessRolePage('scientist',panel,viewOnly),true);
 assert.ok(flattenTitles(sidebars.filterRoleSidebar(sidebars.roleSidebarSource('scientist',[]),'scientist',viewOnly)).includes('View test panels'));
 assert.ok(!flattenTitles(sidebars.filterRoleSidebar(sidebars.roleSidebarSource('scientist',[]),'scientist',viewOnly)).includes('Manage test panels'));
 const without=flatten(sidebars.filterRoleSidebar(sidebars.roleSidebarSource('scientist',[]),'scientist',{}));
 assert.ok(!without.includes(panel));
 assert.ok(flatten(sidebars.filterRoleSidebar(sidebars.roleSidebarSource('scientist',[]),'scientist',settings)).includes(panel));
});
test('accountant expense navigation has one group with direct expense, payment and analytics links',()=>{
 const links=sidebars.filterRoleSidebar(sidebars.roleSidebarSource('accountant',[]),'accountant',settings);
 const groups=links.filter(item=>item.title==='Expenses');
 assert.equal(groups.length,1);
 const destinations=groups[0].children||[];
 assert.ok(destinations.length);
 assert.ok(destinations.some(item=>item.title==='All Expenses'));
 assert.ok(destinations.some(item=>item.title==='Invoices & Payments'));
 assert.ok(destinations.some(item=>item.title==='Expense Analytics'));
 assert.ok(destinations.every(item=>!item.children?.length),'expense destinations must be direct links, not nested groups');
});
test('accountant collections contain only cash collection destinations',()=>{
 const accountantLinks=sidebars.filterRoleSidebar(sidebars.roleSidebarSource('accountant',[]),'accountant',settings);
 const collections=accountantLinks.find(item=>item.title==='Collections');
 assert.ok(collections);
 assert.deepEqual([...(collections.children||[])].map(item=>item.title),[
  'Collect cash',
  'Receipts & reprints',
  'Cashier sales session',
  'Daily sales'
 ]);
 assert.ok((collections.children||[]).every(item=>item.link && !item.children?.length));
});
test('manager can open staff delegation without test-list or editor rights',async()=>{
 sessionUser={role:'manager',employeeid:7,branch:1};
 panelAccessResponse={success:true,employeeid:7,tenantId:2,branchid:1,can_view:false,can_manage:false,can_delegate:true};
 const pathname='/operations/laboratory/test-panels/testlist';
 assert.equal((await proxy({url:'https://app.example.test'+pathname,nextUrl:{pathname},cookies:{get:()=>({value:'fixture-token'})}})).type,'next');
 const editor='/operations/laboratory/test-panels/testlist/12';
 assert.equal((await proxy({url:'https://app.example.test'+editor,nextUrl:{pathname:editor},cookies:{get:()=>({value:'fixture-token'})}})).type,'redirect');
 const links=sidebars.roleWorkspaceSidebar('manager',[],{testPanelsDelegation:true},'/operations/laboratory');
 assert.ok(flattenTitles(links).includes('Manage test-panel access'));
 panelAccessResponse={success:true,employeeid:7,tenantId:2,branchid:1,can_view:true,can_manage:true,can_delegate:true};
});
test('manager can navigate to the delegated staff directory',()=>{
 assert.equal(policy.canAccessRolePage('manager','/account/staff'),true);
 assert.ok(pageExists('/account/staff'));
 assert.ok(sidebars.roleSidebarQuickLinks('manager',[],settings).some(item=>item.href==='/account/staff'));
});
test('proxy requires live test-price permission to open the pricing editor',async()=>{
 const path='/settings/applicationsettings/testpanels/pricing';
 const previousAccess=panelAccessResponse;
 sessionUser={role:'manager',employeeid:7,branch:1};
 panelAccessResponse={success:true,employeeid:7,tenantId:2,branchid:1,can_view:false,can_manage:false,can_delegate:false,can_manage_pricing:true};
 const allowed=await proxy({url:'https://app.example.test'+path,nextUrl:{pathname:path},cookies:{get:()=>({value:'fixture-token'})}});
 assert.equal(allowed.type,'next');
 panelAccessResponse.can_manage_pricing=false;
 const denied=await proxy({url:'https://app.example.test'+path,nextUrl:{pathname:path},cookies:{get:()=>({value:'fixture-token'})}});
 assert.equal(denied.type,'redirect');
 assert.ok(denied.url.endsWith('/unauthorized'));
 panelAccessResponse.can_manage_pricing=true;
 const delegationPath='/settings/applicationsettings/testpanels/pricing-access';
 const deniedDelegation=await proxy({url:'https://app.example.test'+delegationPath,nextUrl:{pathname:delegationPath},cookies:{get:()=>({value:'fixture-token'})}});
 assert.equal(deniedDelegation.type,'redirect');
 assert.ok(deniedDelegation.url.endsWith('/unauthorized'));
 panelAccessResponse=previousAccess;
});
test('manager can open application settings without receiving platform-only settings access',()=>{
 assert.equal(policy.canAccessRolePage('manager','/settings/applicationsettings'),true);
 assert.equal(policy.canAccessRolePage('manager','/settings/applicationsettings/facility-setup'),false);
 assert.equal(policy.canAccessRolePage('manager','/settings/facilities'),false);
 assert.ok(flatten(sidebars.filterRoleSidebar(applicationSettingsLinks,'manager',settings)).includes('/settings/applicationsettings'));
});
test('test-price editor navigation requires its separate explicit grant',()=>{
 const pricing='/settings/applicationsettings/testpanels/pricing';
 assert.equal(policy.canAccessRolePage('manager',pricing,{testPanelsManagement:true}),false);
 assert.equal(policy.canAccessRolePage('manager',pricing,{testPanelPriceManagement:true}),true);
 assert.equal(policy.canAccessRolePage('scientist',pricing,{testPanelPriceManagement:true}),true);
 const delegation='/settings/applicationsettings/testpanels/pricing-access';
 assert.equal(pageExists(delegation),true);
 assert.equal(policy.canAccessRolePage('manager',delegation,{testPanelPriceManagement:true}),false);
 assert.equal(policy.canAccessRolePage('super_admin',delegation),true);
 const adminLinks=flatten(sidebars.filterRoleSidebar(applicationSettingsLinks,'admin',settings));
 const managerLinks=flatten(sidebars.filterRoleSidebar(applicationSettingsLinks,'manager',settings));
 assert.ok(adminLinks.includes(delegation));
 assert.ok(!managerLinks.includes(delegation));
});
test('staff delegation is discoverable in user management only for authorized staff roles',()=>{
 for(const role of ['admin','manager','pharmacy_manager'])
  assert.ok(flatten(sidebars.filterRoleSidebar(applicationSettingsLinks,role,settings)).includes('/account/staff'),role);
 assert.ok(!flatten(sidebars.filterRoleSidebar(applicationSettingsLinks,'scientist',settings)).includes('/account/staff'));
});
test('imaging sidebars exclude laboratory supplies and panels even with both grants and panel authority',()=>{
 const supplied=[
  {title:'Imaging requisitions',link:'/operations/imaging/ultrasound/requisitions'},
  {title:'Clinical management',link:'',children:[
   {title:'Laboratory supplies',link:'/operations/laboratory/requisitions'},
   {title:'Manage test panels',link:'/operations/laboratory/test-panels/testlist'},
   {title:'Settings panels',link:'/settings/applicationsettings/testpanels/testlist'},
  ]},
 ];
 for(const role of ['sonographer','head_of_imaging','admin','super_admin','manager']){
  for(const workspace of ['/operations/imaging','/operations/imaging/ultrasound/requisitions']){
   const links=flatten(sidebars.roleWorkspaceSidebar(role,supplied,settings,workspace));
   assert.equal(links.includes('/operations/imaging/ultrasound/requisitions'),policy.canAccessRolePage(role,'/operations/imaging/ultrasound/requisitions',settings),role);
   assert.ok(!links.some(href=>href.includes('/laboratory/')||href.includes('/testpanels/')),role);
   for(const href of ['/operations/laboratory/requisitions','/operations/laboratory/test-panels/testlist','/settings/applicationsettings/testpanels/testlist']){
    if(['sonographer','head_of_imaging'].includes(role))assert.equal(policy.canAccessRolePage(role,href,settings),false);
   }
  }
 }
});
test('laboratory sidebars retain delegated panels and their own supplies but never imaging supplies',()=>{
 for(const role of ['scientist','labscientist','head_of_laboratory','admin','super_admin']){
  const links=flatten(sidebars.roleWorkspaceSidebar(role,[
   {title:'Imaging supplies',link:'/operations/imaging/ultrasound/requisitions'},
  ],settings,'/operations/laboratory/test-panels/testlist'));
  assert.ok(links.includes('/operations/laboratory/requisitions'),role);
  assert.ok(links.includes('/operations/laboratory/test-panels/testlist'),role);
  assert.ok(!links.some(href=>href.startsWith('/operations/imaging')),role);
  assert.equal(links.filter(href=>href==='/operations/laboratory/test-panels/testlist').length,1);
 }
});
test('department tools appear only in their matching operations sidebars and shortcuts',()=>{
 const cases=[
  {workspace:'/operations/laboratory',visible:['/operations/laboratory/requisitions','/operations/laboratory/test-panels/testlist'],hidden:['/operations/imaging/ultrasound/requisitions']},
  {workspace:'/operations/laboratory/test-panels/testlist',visible:['/operations/laboratory/requisitions','/operations/laboratory/test-panels/testlist'],hidden:['/operations/imaging/ultrasound/requisitions']},
  {workspace:'/operations/imaging',visible:['/operations/imaging/ultrasound/requisitions'],hidden:['/operations/laboratory/requisitions','/operations/laboratory/test-panels/testlist']},
  {workspace:'/operations/imaging/ultrasound',visible:['/operations/imaging/ultrasound/requisitions'],hidden:['/operations/laboratory/requisitions','/operations/laboratory/test-panels/testlist']},
  {workspace:'/accounting',visible:[],hidden:['/operations/laboratory/requisitions','/operations/imaging/ultrasound/requisitions','/operations/laboratory/test-panels/testlist']},
  {workspace:'/pharmacy',visible:[],hidden:['/operations/laboratory/requisitions','/operations/imaging/ultrasound/requisitions','/operations/laboratory/test-panels/testlist']},
 ];
 for(const {workspace,visible,hidden} of cases){
  const links=flatten(sidebars.roleWorkspaceSidebar('admin',[],settings,workspace));
  for(const href of visible)assert.ok(links.includes(href),`${workspace} should show ${href}`);
  for(const href of hidden)assert.ok(!links.includes(href),`${workspace} should hide ${href}`);
  const shortcuts=sidebars.roleSidebarQuickLinks('scientist',[],settings,workspace).map(item=>item.href);
  assert.equal(shortcuts.includes('/operations/laboratory/test-panels/testlist'),workspace.startsWith('/operations/laboratory'),`${workspace} panel shortcut`);
 }
 const layout=fs.readFileSync(path.join(root,'components/Layout/PrimeLayout.tsx'),'utf8');
 assert.match(layout,/roleWorkspaceSidebar\(user\?\.role,workspaceLinks,navigationSettings,modulePath/);
 assert.match(layout,/roleSidebarQuickLinks\(user\?\.role,workspaceLinks,navigationSettings,modulePath/);
 assert.match(layout,/RibbonNavigation links=\{visibleLinks\}/);
});
test('department supply links use their operation-specific names',()=>{
 const laboratory=flattenTitles(sidebars.roleWorkspaceSidebar('scientist',[],settings,'/operations/laboratory'));
 const imaging=flattenTitles(sidebars.roleWorkspaceSidebar('sonographer',[],settings,'/operations/imaging'));
 assert.ok(laboratory.includes('Laboratory supplies'));
 assert.ok(laboratory.includes('Manage test panels'));
 assert.ok(!laboratory.includes('Imaging supplies'));
 assert.ok(!laboratory.includes('Stock requisitions'));
 assert.ok(imaging.includes('Imaging supplies'));
 assert.ok(!imaging.includes('Laboratory supplies'));
 assert.ok(!imaging.includes('Manage test panels'));
 assert.ok(!imaging.includes('Stock requisitions'));
});
test('accounting and pharmacy sidebars omit laboratory supplies, imaging supplies and test panels without revoking access',()=>{
 const hidden=[
  '/operations/laboratory/requisitions',
  '/operations/imaging/ultrasound/requisitions',
  '/operations/laboratory/test-panels/testlist',
  '/settings/applicationsettings/testpanels/testlist',
 ];
 const supplied=[{title:'Department tools',link:'',children:hidden.map(link=>({title:'Delegated tool',link}))}];
 for(const [role,workspaces] of [
  ['admin',['/accounting','/accounting/general-ledger','/pharmacy','/pharmacy/accounting']],
  ['super_admin',['/accounting','/pharmacy/accounting/chart-of-accounts']],
  ['accountant',['/accounting','/accounting/income-statement']],
  ['pharmacy_manager',['/pharmacy','/pharmacy/accounting']],
  ['pharmacy_accountant',['/pharmacy/accounting']],
 ]){
  for(const workspace of workspaces){
   const links=sidebars.roleWorkspaceSidebar(role,supplied,settings,workspace);
   assert.ok(!flatten(links).some(link=>hidden.includes(link)),`${role}: ${workspace}`);
   assert.ok(!links.some(link=>link.title==='Department tools'),'empty navigation group is removed');
   for(const link of hidden)assert.equal(policy.canShowClinicalWorkspaceLink(workspace,link),false);
   assert.equal(policy.canShowClinicalWorkspaceLink(workspace,'/pharmacy/stock'),true);
   assert.equal(policy.canShowClinicalWorkspaceLink(workspace,'/accounting/chart-of-accounts'),true);
  }
 }
 for(const link of hidden){
  assert.equal(policy.canAccessRolePage('admin',link,settings),true,'sidebar change does not change page permissions');
  assert.equal(policy.canShowClinicalWorkspaceLink('/inventory',link),true,'other workspaces retain delegated tools');
 }
});
test('imaging landing exists and stock navigation stays visible before a grant is configured',()=>{
 assert.ok(pageExists('/operations/imaging'));
 const {workspaceDestination}=load(path.join(root,'lib/workspaceDestination.ts'));
 assert.equal(workspaceDestination('sonographer'),'/operations/imaging');
 assert.ok(pageExists(workspaceDestination('sonographer')));
 for(const role of ['sonographer','head_of_imaging']){
  const links=flatten(sidebars.filterRoleSidebar(sidebars.roleSidebarSource(role,[]),role,{}));
  assert.ok(links.includes('/operations/imaging'));
  assert.ok(links.includes('/operations/imaging/ultrasound/requisitions'));
  assert.ok(!links.includes('/operations/laboratory/requisitions'));
 }
});
test('imaging landing renders requisitions and a clear missing-permission explanation',()=>{
 sessionUser={role:'sonographer',employeeid:7,branch:1};
 stockAccessQuery='required';
 const component=load(path.join(root,'app/operations/imaging/page.tsx')).default;
 const tree=component();
 const walk=value=>Array.isArray(value)?value.flatMap(walk):value&&typeof value==='object'?[value,...walk(value.props?.children||[])]:[];
 const nodes=walk(tree),links=nodes.filter(node=>node.type==='Link').map(node=>node.props.href);
 assert.ok(!links.includes('/operations/imaging'), 'landing cards should not link back to themselves');
 assert.ok(nodes.some(node=>node.type==='h1'&&node.props.children.includes('Imaging Operations')));
 assert.ok(nodes.some(node=>node.type==='nav'&&node.props['aria-label']==='Imaging workflows'));
 assert.ok(links.includes('/operations/imaging/ultrasound/requisitions'));
 assert.ok(links.includes('/operations/imaging/ultrasound'));
 assert.ok(!links.includes('/operations/laboratory/requisitions'));
 const alert=nodes.find(node=>node.props.role==='alert');
 assert.ok(alert);
 const text=value=>Array.isArray(value)?value.map(text).join(''):value&&typeof value==='object'?text(value.props?.children||[]):typeof value==='string'?value:'';
 assert.match(text(alert),/Imaging stock access has not been granted for your current branch/);
 assert.match(text(alert),/Staff permissions/);
 stockAccessQuery=null;
 assert.ok(!walk(component()).some(node=>node.props.role==='alert'));
});
test('test-panel navigation stays in the originating workspace',()=>{
 const {testPanelBasePath}=load(path.join(root,'lib/testPanelNavigation.ts'));
 assert.equal(testPanelBasePath('/operations/laboratory/test-panels/testlist/12'),'/operations/laboratory/test-panels');
 assert.equal(testPanelBasePath('/settings/applicationsettings/testpanels/testlist/12'),'/settings/applicationsettings/testpanels');
 for(const suffix of ['testlist','testlist/[id]','testlist/createcustomtest'])assert.ok(pageExists('/operations/laboratory/test-panels/'+suffix));
});
for(const role of ['admin','manager','super_admin'])test(role+' category navigation resolves and matches page guards',async()=>{
 sessionUser={role,employeeid:7,branch:1};
 const app=path.join(root,'app'),supplied=[];
 for(const relative of fs.readdirSync(app,{recursive:true}).filter(file=>/^layout\.(tsx|jsx|js)$/.test(path.basename(file)))){
  const file=path.join(app,relative),source=fs.readFileSync(file,'utf8');
  for(const match of source.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]([^'"]*\/categories\/[^'"]+)['"]/g)){
   const category=load(path.resolve(path.dirname(file),match[2])+'.tsx');
   for(const name of match[1].split(',').map(value=>value.trim().split(/\s+as\s+/)[0]))if(Array.isArray(category[name]))supplied.push(...category[name]);
  }
 }
 const links=new Set(flatten(sidebars.filterRoleSidebar(supplied,role,settings)));
 assert.ok(links.size>20);
 assert.deepEqual([...links].filter(href=>!pageExists(href)),[],role+' has stale category links');
 for(const href of links){
  assert.ok(pageExists(href),role+' links to missing page '+href);
  const result=await proxy({url:'https://app.example.test'+href,nextUrl:{pathname:href},cookies:{get:()=>({value:'fixture-token'})}});
  if(href==='/billing/expenses'&&role==='manager'){assert.equal(result.type,'redirect');assert.ok(result.url.endsWith('/billing/expenses/expenselist'));}
  else if(href.startsWith('/patientportal')){assert.equal(result.type,'redirect');assert.ok(result.url.endsWith('/patient-portal-admin'));}
  else assert.equal(result.type,'next',role+' proxy rejects '+href);
 }
});
