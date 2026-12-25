import type { TranslationDict } from '../../types';

const legal: TranslationDict = {
    'error.title': 'Something went wrong',
    'error.description': 'The application encountered an unexpected error.',
    'error.reload': 'Reload Application',
    'error.clearCache': 'Download the data again',
    'error.clearNeedsSignal': 'No signal: nothing was cleared, because this phone needs its copy to work. Try again with signal.',
    'privacy.title': 'Privacy & Data Collection Notice',
    'privacy.subtitle': 'Under the New Zealand Privacy Act 2020, we are required to inform you about how your personal information is collected, used, and protected before you use this system. Please read the following carefully.',
    'privacy.section1.title': '1. Information We Collect (IPP 1–3)',
    'privacy.section1.body': 'HarvestPro NZ collects the following personal information:\n• Full name, email address, and contact details\n• Employment information: role, contract type, visa status, IRD number\n• Work performance data: bucket/bin counts, scanning timestamps, row assignments\n• Attendance records: check-in/out times, break compliance, hours worked\n• Device identifiers for offline synchronisation\n• Location data when using the orchard zone map (optional)\n\nThis information is collected directly from you and from your employer (the orchard operator) for the purposes described below.',
    'privacy.section2.title': '2. Purpose of Collection (IPP 1)',
    'privacy.section2.body': 'Your personal information is collected and used for:\n• Accurate calculation of wages, piece rates, and minimum wage top-ups as required by the Employment Relations Act 2000\n• Monitoring compliance with statutory rest and meal break requirements\n• Generating payroll reports for export to authorised payroll systems (Xero, PaySauce)\n• Tracking harvest productivity and orchard operations\n• Ensuring workplace health and safety compliance\n• Producing audit trails required by NZ employment regulations',
    'privacy.section3.title': '3. Storage & Security (IPP 5)',
    'privacy.section3.body': 'Your data is stored in:\n• Cloud servers operated by Supabase (PostgreSQL) with Row-Level Security — you can only access data for your assigned orchard\n• This device, so that the app works without signal\n• All data transmissions use TLS 1.3 encryption\n• Access is controlled by role-based permissions and multi-factor authentication for managers\n\nOn this device:\n• Encrypted: the text of chat messages and the files (chat attachments, quality photos) waiting to be sent\n• Not encrypted: other work waiting to be sent (attendance, buckets, leave requests with their reason), your profile and session, and the team, attendance, quality and chat data saved to work without signal\n\nThis encryption does not protect against someone who can use your unlocked device. Use a screen lock, and sign out on shared devices: signing out deletes what the app saved on it.',
    'privacy.section4.title': '4. Who Has Access (IPP 11)',
    'privacy.section4.body': 'Your personal information may be accessed by:\n• Your designated orchard manager and payroll administrator\n• Human resources staff (contracts, documents and leave)\n• Team leaders (limited to attendance, leave and assignment data for their crew only)\n• People with an account in your orchard: your name, role, email and phone, if you also have an account\n• The orchard operator for legal and regulatory compliance\n• Government agencies only when required by law (e.g., Employment NZ, IRD)\n\nCompanies that process data for this app:\n• Supabase: stores all the data\n• Sentry: error reports with your account ID and role, details of the device and, when something fails, a recording of the screen with text and images hidden\n• PostHog: usage statistics with your account ID, role and orchard, only if statistics are turned on for this app\n\nYour data will NOT be sold, shared with advertisers, or disclosed to any third party not listed above without your explicit consent or a lawful requirement.',
    'privacy.section5.title': '5. Your Rights (IPP 6–7)',
    'privacy.section5.body': 'Under the NZ Privacy Act 2020, you have the right to:\n• Request access to all personal information held about you\n• Request correction of any inaccurate information\n• Ask how your information has been used or disclosed\n• Withdraw from non-essential data collection (e.g., location tracking)\n• Lodge a complaint with the NZ Privacy Commissioner (privacy.org.nz)\n\nTo exercise these rights, contact your orchard manager or email the system administrator. A person answers within 20 working days: the app has no button to download or delete your data.',
    'privacy.section6.title': '6. Data Retention',
    'privacy.section6.body': 'Employment records are retained for a minimum of 6 years as required by the Employment Relations Act 2000 and the Holidays Act 2003. Nothing is deleted automatically: after this period, your employer may delete or anonymise the records.\n\nWhen you leave employment, your active account will be deactivated but records are retained for the statutory period.',
    'privacy.legalRef': 'This notice is issued in accordance with the New Zealand Privacy Act 2020 (Information Privacy Principles 1–6), the Employment Relations Act 2000, and the Holidays Act 2003. For questions, contact the NZ Office of the Privacy Commissioner at privacy.org.nz.',
    'privacy.acceptButton': 'I Have Read and Accept This Privacy Notice',
    'privacy.submitting': 'Recording consent...',
    'privacy.scrollToRead': 'Please scroll down to read the full notice',
    'privacy.footer': 'Your consent will be recorded with a timestamp. You may request a copy of this notice at any time.',
    'privacy.error': 'Failed to record consent. Please try again or contact your manager.',
    'privacy.later': 'Continue and ask me again later',
};

export default legal;
