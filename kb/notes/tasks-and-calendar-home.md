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
5. Kriss prefers **inbox zero with tasks kept separately** over keeping work in email under labels, so the inbox does not get cluttered. He expects this to change the email rules, the routines and the scheduled runs; the concrete changes are proposed and not yet confirmed.

Open (TODO(kriss)): whether hard deadlines also go in the calendar; whether to time-block.

# Alternatives considered
- Tasks in livid-kb: rejected; they are Kriss's own, not how Livid works.
- Tasks in Google Tasks or Todoist: no connector in the session; not chosen.
- Tasks kept as email labels in the inbox (the setup until now): Kriss prefers inbox zero.

# Consequences
- Email rules that keep work in the inbox (`email/labels.md`, `email/actions.md`, `email/task-triggers.md`, `email/daily-run.md`, `email/brief.md`) and the scripts behind them (`scripts/email/gmail_tool.py` KEEP_IN_INBOX, `bs later/due`) need changing; proposed to Kriss 2026-12-07.

# Affects
[tasks](/desk/tasks.md) · [calendar](/desk/calendar.md) · [desk](/desk/desk.md) · [brief format](/email/brief.md) · [labels](/email/labels.md)
