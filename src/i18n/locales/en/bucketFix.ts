import type { TranslationDict } from '../../types';

// «Corregir cubetas» (manager y admin)
const bucketFix: TranslationDict = {
    'nav.buckets': 'Fix buckets',
    'mgr.more.buckets_desc': 'Booked to the wrong person, or twice',
    'bfix.subtitle': 'Booked to the wrong person? Move them. Scanned twice? Take them out of the pay. Your name and the reason are kept.',
    'bfix.day': 'Day',
    'bfix.search': 'Name or ID',
    'bfix.empty': 'No buckets on {date}',
    'bfix.count': 'Buckets: {n}',
    'bfix.count_out': 'Taken out: {n}',
    'bfix.from': 'From',
    'bfix.to': 'To',
    'bfix.select_all': 'Select all ({n})',
    'bfix.none_shown': 'No buckets at those times',
    'bfix.scanned_by': 'Scanned by {name}',
    'bfix.not_paid': 'Rejected, not paid',
    'bfix.moved_from': 'Moved here from {name}',
    'bfix.is_out': 'Taken out of the pay',
    'bfix.reassign': 'Move to another person',
    'bfix.remove': 'Take out of the pay',
    'bfix.put_back': 'Put back in the pay',
    'bfix.who_picked': 'Who picked them?',
    'bfix.remove_hint': 'They stop counting for the pay, the bins and the reports. They are not deleted: you can put them back here.',
    'bfix.price_hint': 'The row, the time and the price of the row stay the same.',
    'bfix.reassign_n': 'Move ({n})',
    'bfix.done': 'Done. Buckets changed: {n}',
    'bfix.day_closed': 'This day is closed. Before its buckets can change, an admin has to reopen it: {tab}, that day, "{button}".',
    'bfix.week_closed': 'The pay week of these buckets is closed. Payroll has to reopen it first.',
    'bfix.changed': 'Someone changed these buckets meanwhile. Close this and check the list again.',
};

export default bucketFix;
