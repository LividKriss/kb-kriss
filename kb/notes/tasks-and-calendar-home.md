---
type: Decision
title: Kriss's tasks live in kb-kriss; the task list and the calendar
description: Kriss's decisions of 2026-12-07 on where his tasks and deadlines are kept, the new desk/ folder, how private calendars are treated, and his wish to keep email at inbox zero with tasks tracked separately; read when work touches tasks, deadlines or the calendar.
owner: kriss
tier: personal
status: draft
generated:
  by: claude/opus-5.5
  at: 2026-12-07T15:45:00+01:00
---

# Context
Until 2026-12-07 nothing tracked Kriss's own tasks apart from email: open threads in `data/threads.jsonl` (24 of about 840 with a deadline), `AI/Later` in Gmail, Threadflow tasks in the brief, and open threads in Person notes. No calendar, no meetings, no tasks from chats or meetings. `areas/` was empty. Work was kept visible by leaving threads in the inbox under labels (Urgent, Reply, Action, Task, Payments, Invoice, Docs).

# Decision
Decided by Kriss in chat on 2026-12-07:
1. Kriss's tasks and deadlines are kept in **kb-kriss** (`data/tasks.jsonl`, rules in [tasks](/desk/tasks.md)); livid-kb stays general, for Livid's processes and the company.
2. A new foundation folder **`desk/`** holds the rules for tasks, the calendar and the Desk (second confirmation given in the same chat).
3. The **Google Calendar** connector is connected and is to be used actively for meetings, deadlines and what is coming up. Private calendars (KRISTOFFER, FAMILY, TRENING) are used **busy/free only** ([calendar](/desk/calendar.md)).
4. The email brief pane becomes a **Desk**: a daily view of the most pressing things, plus a separate part for going through email (retired 2026-12-09, see 13).
5. Kriss prefers **inbox zero with tasks kept separately** over keeping work in email under labels, so the inbox does not get cluttered. He expects this to change the email rules, the routines and the scheduled runs. He was shown the plan and told the assistant to build it in full the same day ("Go ahead and build the full plan until done"); the changed docs stay `draft`.

Answered by Kriss in chat later on 2026-12-07 (to the open questions saved while he was away):
6. **No deadlines in the calendar and no time blocking** ([calendar](/desk/calendar.md) rules 6–7).
7. The 11.12 all-day invitation is from Abel Odor: the second date of the payment plan Kriss proposed on 13.11 and Abel approved on 16.11. Both payments became tasks ([Abel Odor](kb://livid/organizations/suppliers/abel-odor.md)).
8. **PrintCollect mail keeps staying in the inbox** ([task-triggers](/email/task-triggers.md) rule 9), also under inbox zero.
9. **`scripts/email/bp write` is allowlisted for good** (second confirmation in the same chat). The cloud sort may write task lines (`docs/routine.md` A1 allowed list), also confirmed a second time.
10. **The Desk is installed** for every session, read from `mods/email-brief/` (local marketplace `kb-kriss-mods`, user scope). It opens by itself only when the morning brief writes its file; otherwise with `/desk`.
11. **Duplicate tasks are merged** (NAVAPI, Diemme, Fazile), and from now on a newer reminder or request for the same obligation joins the open task ([tasks](/desk/tasks.md) rule 10).
12. **Build the rest of the Desk**: the 10-row cap, the area filter, recommendations on task rows, meeting prep lines and the invitations count — built the same day.

Changed by Kriss on 2026-12-09:
13. 2026-12-09: Desk retired (Kriss); back to the morning brief chat (`docs/brief-run.md`, [brief format](/email/brief.md)). The task list stays: non-finance tasks show in the brief when overdue or due within 3 days, `area: finance` tasks in the bilagsmottak review (kb://livid/finance/bookkeeping/processes/bilag-review.md).

Still open: the Waiting follow-up tasks come with tomorrow's A2 run; old `AI/Later` threads become tasks when `bs due` brings them back.

# Alternatives considered
- Tasks in livid-kb: rejected; they are Kriss's own, not how Livid works.
- Tasks in Google Tasks or Todoist: no connector in the session; not chosen.
- Tasks kept as email labels in the inbox (the setup until now): Kriss prefers inbox zero.

# Consequences
- Email rules that keep work in the inbox (`email/labels.md`, `email/actions.md`, `email/task-triggers.md`, `email/daily-run.md`, `email/brief.md`) and the scripts behind them (`scripts/email/gmail_tool.py` KEEP_IN_INBOX, `bs later/due`) were changed on 2026-12-07 (see `kb/log.md`): only Urgent and Reply stay in the inbox; other work leaves once its task line exists, which `gmail_tool.py` enforces. 25 inbox threads were moved to tasks the same day (undo list in `~/Library/Application Support/kb-kriss/inbox-migration-2026-12-07.json`).

# Affects
[tasks](/desk/tasks.md) · [calendar](/desk/calendar.md) · [brief format](/email/brief.md) · [labels](/email/labels.md)
