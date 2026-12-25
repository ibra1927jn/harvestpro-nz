import type { TranslationDict } from '../../types';

const settings: TranslationDict = {
    'settings.title': 'Settings',
    'settings.header': 'Settings',
    'settings.subtitle': '{orchard} configuration',
    'settings.language': 'Language',
    'settings.language_desc': 'Choose your preferred language',
    'settings.language.active': 'Active',
    'settings.notifications': 'Notifications',
    'settings.security': 'Security',
    // Banner
    'settings.banner.role': 'Manager',
    'settings.banner.orchard_line': '{role} · {orchard}',
    'settings.banner.rows': 'ROWS',
    'settings.banner.rate': 'RATE',
    'settings.banner.target': 'TARGET',
    // Harvest Configuration
    'settings.harvest.title': 'Harvest Configuration',
    'settings.harvest.subtitle': 'Rates, targets & shift hours',
    'settings.harvest.min_wage': 'Minimum Wage (per hour)',
    'settings.harvest.target_buckets': 'Target Buckets / Hour',
    'settings.harvest.daily_target': 'Daily Target (tons)',
    'settings.harvest.shift_hours': 'SHIFT HOURS',
    'settings.harvest.shift_start': 'Shift Start',
    'settings.harvest.min_warning': 'Minimum to meet ${wage}/hr at ${rate}/bucket = {floor} b/hr',
    // Orchard Details
    'settings.orchard.title': 'Orchard Details',
    'settings.orchard.subtitle': 'Farm information',
    'settings.orchard.label': 'Orchard',
    'settings.orchard.total_rows': 'Total Rows',
    'settings.orchard.varieties': 'Fruit Varieties',
    // Compliance
    'settings.compliance.title': 'Compliance Settings',
    'settings.compliance.subtitle': 'NZ labour regulations',
    'settings.compliance.audit_trail': 'Audit Trail Logging',
    'settings.compliance.audit_trail_desc': 'Changes to people, attendance, prices, settings and day closures are logged',
    'settings.compliance.always_on': 'Always On',
    // Danger Zone
    'settings.danger.title': 'Danger Zone',
    'settings.danger.subtitle': 'Irreversible actions',
    'settings.danger.day_closure': 'Day Closure',
    'settings.danger.day_closure_desc': 'Close the harvest day and lock its records. Payroll is closed separately, by week.',
    // Misc
    'settings.saved_banner': 'All Changes Saved',
    'settings.locked_by_hr': 'The legal minimum is applied automatically. A higher rate goes in each person’s contract (HR).',
    'settings.harvest.shift_end_by_person': 'There is no shift end time: each team and runner finishes when they clock out.',
};

export default settings;
