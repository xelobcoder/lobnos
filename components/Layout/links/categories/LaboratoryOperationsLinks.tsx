import { RiBookOpenLine } from '@remixicon/react';
import { Link } from '../types';
import {
    RiHeartPulseLine,
    RiTestTubeLine,
    RiLoader4Line,
    RiCheckboxCircleLine,
    RiShieldCheckLine,
    RiFileListLine,
    RiAlarmWarningLine,
    RiTimeLine,
    RiStore2Line,
    RiHome2Line,
    RiQuestionMark,
    RiSearchLine,
    RiRegisteredFill,
    RiMapPinLine,
    RiSettings3Line
} from '@remixicon/react';

export const LaboratoryOperationsLinks: Link[] = [
    {title:"Learning Center",link:"/operations/guide",icon:<RiBookOpenLine/>},
    {title:"Manage test panels",link:"/operations/laboratory/test-panels/testlist",icon:<RiTestTubeLine/>},
    {title:"Laboratory supplies",link:"/operations/laboratory/requisitions",icon:<RiFileListLine/>},
    {
        title: "Laboratory Operations Lifecycle",
        link: "",
        icon: <RiTestTubeLine />,
        children: [
            { title: 'Customers Vital signs', link: "/operations/laboratory/vitals/record-vital-sign", icon: <RiHeartPulseLine /> },
            { title: "Pending Sample Requests", link: "/operations/laboratory/sample/pending-requests", icon: <RiFileListLine /> },
            { title: "Sample Collection", link: "/operations/laboratory/sample/collection", icon: <RiTestTubeLine /> },
            { title: "Sample Validation", link: `/operations/laboratory/sample/validation`, icon: <RiTestTubeLine /> },
            { title: "Sample Summary", link: "/operations/phelobotomy/sample-summary", icon: <RiFileListLine /> },
            { title: "Specimen Storage & Retention", link: "/operations/phelobotomy/specimen-storage", icon: <RiStore2Line /> },
            { title: "Sample Review Requests", link: "/operations/phelobotomy/review-requests", icon: <RiQuestionMark /> },
            { title: "Processing stage", link: `/operations/laboratory/processing`, icon: <RiLoader4Line /> },
            { title: "Completed stage", link: `/operations/laboratory/completed`, icon: <RiCheckboxCircleLine /> },
            { title: "Validation stage", link: `/operations/laboratory/validation`, icon: <RiShieldCheckLine /> },
            { title: "Validated Result", link: `/operations/laboratory/validated`, icon: <RiFileListLine /> },
            { title: "Sign & Release", link: "/operations/laboratory/sign-release", icon: <RiShieldCheckLine /> },
            { title: "Released Results", link: "/operations/laboratory/released", icon: <RiFileListLine /> },
            { title: "Report Versions & Amendments", link: "/operations/laboratory/validated/report-history", icon: <RiFileListLine /> },
        ]
    },
    {
        title: "Laboratory Workspace",
        link: "/operations/laboratory",
        icon: <RiHome2Line />,
        children: [
            { title: "Laboratory Workbench", link: "/operations/laboratory/workbench", icon: <RiFileListLine /> },
            { title: "Laboratory Operations Home", link: "/operations/laboratory", icon: <RiHome2Line /> },
            { title: "Walk-in Queue & Client Tracking", link: "/operations/queue", icon: <RiTimeLine /> },
            { title: "Register New Client", link: "/crm/registration", icon: <RiRegisteredFill /> },
            { title: "Daily Laboratory Request", link: "/operations/laboratory/main/dailyRequest", icon: <RiFileListLine /> },
            { title: "Advanced Search", link: "/operations/laboratory/advanced-search", icon: <RiSearchLine /> },
            { title: "Home Collection", link: "/operations/home-collection", icon: <RiMapPinLine /> },
        ]
    },
    {
        title: "Records & Auditing",
        link: "/operations/laboratory/patientarchives",
        icon: <RiFileListLine />,
        children: [
            { title: "Patient Archives", link: "/operations/laboratory/patientarchives", icon: <RiFileListLine /> },
            { title: "Audit Log", link: "/operations/laboratory/auditlogs", icon: <RiFileListLine /> },
            { title: "Analyzer Transmissions", link: "/operations/laboratory/analyzer-transmissions", icon: <RiFileListLine /> },
            { title: "Laboratory Result Not Delivered", link: "/operations/laboratory/undelivered", icon: <RiFileListLine /> },
        ]
    },
    {
        title: "Quality & Performance",
        link: "/operations/laboratory/quality-control",
        icon: <RiShieldCheckLine />,
        children: [
            { title: "AMR Surveillance & Antibiogram", link: "/operations/laboratory/amr", icon: <RiTestTubeLine /> },
            { title: "Research Data Explorer", link: "/operations/laboratory/research", icon: <RiSearchLine />, roles: ['admin', 'manager', 'head_of_laboratory'] },
            { title: "Critical Values Alert", link: "/operations/laboratory/criticalvaluesAlert", icon: <RiAlarmWarningLine /> },
            { title: "Turn around Time", link: "/operations/laboratory/turnaroundtime", icon: <RiTimeLine /> },
            { title: "Quality Control", link: "/operations/laboratory/quality-control", icon: <RiQuestionMark /> },
            { title: "Instrument Maintenance", link: "/operations/laboratory/instrument-maintenance", icon: <RiSettings3Line /> },
            { title: "Stock Management", link: "/operations/laboratory/stockmanagement", icon: <RiStore2Line /> },
            { title: "Incident Reporting", link: "/compliance/incident-reporting", icon: <RiShieldCheckLine /> },
        ]
    },
];

