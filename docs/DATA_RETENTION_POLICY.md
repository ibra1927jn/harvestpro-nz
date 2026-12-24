# Data Retention Policy — HarvestPro NZ

> Audit fix M-4: Documents data retention requirements per NZ legislation.

## Legal Requirements

| Data Type                   | Retention Period | Legal Basis                                       |
| --------------------------- | ---------------- | ------------------------------------------------- |
| **Payroll & wage records**  | 7 years          | Employment Relations Act 2000, s.130(2)           |
| **Tax-related records**     | 7 years          | Tax Administration Act 1994, s.22                 |
| **Attendance records**      | 6 years          | Holidays Act 2003                                 |
| **Health & safety records** | 10 years         | Health and Safety at Work Act 2015, s.56          |
| **Privacy consent logs**    | Indefinite       | NZ Privacy Act 2020, IPP 6-7 (proof of consent)   |
| **Audit logs**              | 7 years          | Best practice; aligns with financial record rules |
| **Bucket scan records**     | 7 years          | Linked to payroll calculations                    |

## What Happens Today

**There is no automatic purge.** Nothing is archived or deleted when a period ends: records stay until someone deletes them by hand. The periods above are minimums to keep, not deletion dates that the system enforces.

- The only scheduled clean-up in the database is the queue of push notifications.
- Do **not** schedule the database function `cleanup_old_audit_logs()`. It is an old helper that nothing calls, and it deletes audit entries after 90 days, not 7 years.
- When a person leaves, their account is closed and their devices are signed out. Their records and HR documents stay.

An automatic purge needs a decision by the owner first: which data, after how long, and whether it is archived before it is deleted. Pay, attendance and leave history must never be part of it before the periods above.

## Data Subject Requests (IPP 6)

- A person asks their orchard manager or writes to privacy@harvestpro.nz. The answer is due within 20 working days.
- **There is no export button in the app.** The answer is prepared by hand from the database.
- `src/services/data-export.service.ts` is not connected to any screen and is not a complete answer: it does not work for pickers without an account, and it leaves out phone, contracts, leave, HR documents, pay and quality inspections.
- Requests are not recorded by the system. Whoever answers keeps a note of the request, the date and what was sent.

## Data Deletion Requests (IPP 7)

There is no deletion tool in the app either: it is done by hand, and limited by legal retention obligations:

- Personal data linked to payroll/tax **cannot** be deleted before 7 years
- Non-essential data (e.g., profile photo, phone number, push devices) **can** be deleted upon request
- Keep a note of every request, also when it is partly refused (cite the legal basis)

---

_Policy version: 1.1 — 24 December 2026_
