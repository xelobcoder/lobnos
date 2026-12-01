'use client';

import Link from 'next/link';
import { roleAllowed } from '../../../../../components/Auth/roles';
import { useApplicationSettings } from '../../../../../components/Auth/useApplicationContext';
import TestPanelPricingAccess from '../../../../../components/settingsComponents/TestPanelPricingAccess';
import s from '../../../../../components/accessories/DirectoryWorkspace.module.css';

export default function TestPanelPricingAccessPage() {
     const { applicationsettings } = useApplicationSettings();
     const canDelegatePricing = roleAllowed(applicationsettings.user?.role, ['admin']);

     return (
          <main className={s.workspace}>
               <header className={s.header}>
                    <div>
                         <span className={s.eyebrow}>TEST PANELS / PRICING ACCESS</span>
                         <h1>Delegate test price changes</h1>
                         <p>Administrators can grant or revoke price-edit access for individual staff accounts.</p>
                    </div>
                    <div className={s.actions}>
                         <Link className={s.secondary} href="/settings/applicationsettings/testpanels/pricing">Back to test pricing</Link>
                    </div>
               </header>
               {canDelegatePricing
                    ? <TestPanelPricingAccess />
                    : <div className={s.error} role="alert">Only administrators can delegate test price access.</div>}
          </main>
     );
}
