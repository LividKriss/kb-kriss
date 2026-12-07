---
type: Decision
title: Kriss's tasks live in kb-kriss; the Desk and the calendar
description: Kriss's decisions of 2026-12-07 on where his tasks and deadlines are kept, the new desk/ folder, how private calendars are treated, and his wish to keep email at inbox zero with tasks tracked separately; read when work touches tasks, deadlines, the calendar or the Desk.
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
4. The email brief pane becomes a **Desk**: a daily view of the most pressing things, plus a separate part for going through email ([desk](/desk/desk.md)).
5. Kriss prefers **inbox zero with tasks kept separately** over keeping work in email under labels, so the inbox does not get cluttered. He expects this to change the email rules, the routines and the scheduled runs. He was shown the plan and told the assistant to build it in full the same day ("Go ahead and build the full plan until done"); the changed docs stay `draft`.

Open (TODO(kriss)), saved while Kriss was away on 2026-12-07:
1. Hard deadlines in the calendar, and time blocking ([calendar](/desk/calendar.md) rules 6–7; leans written there).
2. The all-day invoice-deadline invitation on 11.12 in the work calendar: is it Kriss's task, or only the sender's own invoicing? No task added.
3. PrintCollect ([task-triggers](/email/task-triggers.md) rule 9) still keeps its threads in the inbox, as set after a missed order. Keep it, or let it become a task too?
4. The morning brief writes the Desk file with `scripts/email/bp`, which is not on the allowlist in `.claude/settings.json` (permission change → second confirmation). Until then that step may stop and ask. The hourly Mac agent's allowlist covers `gmail_tool.py` only, so it cannot add tasks; its hourly clean-up only archives threads that already have one.
5. Install the Desk for good: it loads only in the chat it was built in. Copy kept in `mods/email-brief/`; install from there, or name the folder in `CLAUDE_CODE_PLUGIN_DIRS`.
6. Likely duplicates from the migration, one task per thread: NAVAPI (2), Diemme (2), Fazile (3). Merge or keep?
7. Superseded payment reminders: should an older reminder's task be closed when a newer one for the same invoice arrives?
8. Waiting threads get follow-up tasks from the next email run (A2 step 4); none were made in the migration.
9. Old `AI/Later` threads are not migrated; they return through `bs due` on their dates and become tasks then.
10. The Desk layout is tested in code only (24 tests), not looked at on screen. Today's preview brief still lists the 25 migrated threads as emails; the next real brief will show them as tasks.

# Alternatives considered
- Tasks in livid-kb: rejected; they are Kriss's own, not how Livid works.
- Tasks in Google Tasks or Todoist: no connector in the session; not chosen.
- Tasks kept as email labels in the inbox (the setup until now): Kriss prefers inbox zero.

# Consequences
- Email rules that keep work in the inbox (`email/labels.md`, `email/actions.md`, `email/task-triggers.md`, `email/daily-run.md`, `email/brief.md`) and the scripts behind them (`scripts/email/gmail_tool.py` KEEP_IN_INBOX, `bs later/due`) were changed on 2026-12-07 (see `kb/log.md`): only Urgent and Reply stay in the inbox; other work leaves once its task line exists, which `gmail_tool.py` enforces. 25 inbox threads were moved to tasks the same day (undo list in `~/Library/Application Support/kb-kriss/inbox-migration-2026-12-07.json`).

# Affects
[tasks](/desk/tasks.md) · [calendar](/desk/calendar.md) · [desk](/desk/desk.md) · [brief format](/email/brief.md) · [labels](/email/labels.md)
