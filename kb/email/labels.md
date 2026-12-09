---
type: Rule
title: Gmail labels used by the assistant
description: The small AI/ label set the daily run applies, what each means, and which labels it ignores.
owner: kriss
tier: personal
status: draft
generated:
  by: claude/opus-5.5
  at: 2026-10-23T10:00:00+02:00
applies_to: all
---

# Applies to
Kriss's work Gmail. Applied by the [daily run](/email/daily-run.md) and [KB sync](/email/kb-sync.md).

# Rules
| Label | Meaning | Level |
|---|---|---|
| `AI/Urgent` | Needs Kriss today ([urgency](/email/urgency.md)) | thread |
| `AI/Reply` | Kriss should answer | thread |
| `AI/Waiting` | Kriss asked something and waits for an answer | thread |
| `AI/FYI` | No reply needed; archived | thread |
| `AI/Noise` | Newsletter, marketing, cold sales, notification; archived | thread |
| `AI/Action` | Notification that needs something done, no rule yet; listed under Needs action | thread |
| `AI/Task` | Matches a row in [task triggers](/email/task-triggers.md); a task in a Livid system is waiting; listed under Tasks | thread |
| `AI/HR` | HR matter; count only in the brief, never in the KB | thread |
| `AI/Invoice` | Voucher waiting for Kriss's approval to forward | thread |
| `AI/Payments` | Ordinary payment reminder; grouped in the brief | thread |
| `AI/PO-forwarded` | Voucher forwarded to PowerOffice | message |
| `AI/Docs` | Email points to a document/link worth reading; the Mac agent reads it | thread |
| `AI/Docs-read` | Document read; summary in a `[Doc]` draft | thread |
| `AI/Customs` | Customs document waiting to be filed (cloud run can't reach Drive) | message |
| `AI/Filed` | Customs document saved in the customs folder | message |
| `AI/KB-synced` | Message processed by [KB sync](/email/kb-sync.md) | message |
| `AI/Later` | Old: Kriss put it off to a date; archived and read until then, back in the inbox on the date (`bs due`) (2026-11-26). Since 2026-12-07 "later" makes a task with a date instead and the thread is archived as done ([tasks](/desk/tasks.md)); no new `AI/Later` is set, and `bs due` runs until none are left | thread |

- Only one of Urgent / Reply / Waiting / FYI / Noise / Action / HR / Payments per thread at a time; the run moves it as the thread changes. On a conflict, the first of Urgent, Reply, Action, Waiting, FYI, Noise wins. Kriss's reply (or send by the assistant) removes Urgent/Reply/Action/Payments/HR and adds Waiting if his text asks something, makes a request or starts a new thread. A voucher forward to PowerOffice is not a reply: it only swaps `AI/Invoice` for `AI/PO-forwarded`.
- **Archived = done.** Archiving always means removing **both `INBOX` and `UNREAD`** from every message in the thread — Gmail's archive alone leaves mail unread. Done = archived **and** read.
- **Archive everything handled:** FYI, Noise, handled invoice/customs mail, every thread Kriss or the assistant has sent, replied to or forwarded (incl. Kriss's own forwards to PowerOffice), Waiting threads, and anything else that needs no action. HR is archived once labelled (counted in the next brief; NAV deadlines are Urgent and stay). **The inbox is Kriss's reply queue** (Kriss, 2026-12-07: inbox zero with tasks kept apart, [tasks](/desk/tasks.md)): only Urgent and Reply stay (and keep their unread state) until answered or settled in the brief. Action, Task, Invoice, Payments, Docs and Docs-read stay only until their work is an open task in the task list (`ledger.py task-add`, source `email:<thread>`); then the thread is archived and read, keeps its label as a marker, and the task list holds it (the morning brief shows it when due; `area: finance` tasks in the bilagsmottak review). **Never archive a work-labelled thread before its task line is written**: if the task cannot be written, the thread stays in the inbox and the run reports it. The Mac tools enforce this (`gmail_tool.py` archives such a thread only when it has an open task). The work's exits are now the task's: Payments when PowerOffice shows the invoice paid or a newer reminder from the same supplier arrives (that task is closed with the evidence); Action when the system shows it resolved or Kriss settles it; Task when executed (task-triggers rule 6). Waiting threads are archived as before and get a follow-up task (actions, AI/Waiting). The run never deletes, never marks spam, never unsubscribes without asking.
- `AI/Task` comes on top of the single label above (and of `AI/Invoice`/`AI/Customs`); it is removed when the task is done.
- `AI/Invoice` also comes on top of the single label when a thread of another class carries a voucher (a claim with invoices attached, a reminder with the invoice, a colleague's forward); the Mac agent reads every PDF since its last run whatever the label (2026-11-26 audit).
- No per-category labels: the contact category lives in the Person note.
- Ignore old labels (`[Superhuman]/…`, `Kjell Odne/Done`, `Invoices`, Kriss's manual labels); never remove them.

- **PrintCollect** (bestilling@printcollect.no) is never `AI/FYI` or `AI/Noise` and is never archived before its Loom order exists: always `AI/Task`, in the inbox ([task triggers](/email/task-triggers.md) rule 9; Kriss, 2026-11-25).

# Exceptions

# Examples

# Source / history
Kriss, 2026-12-07 (chat): inbox zero with tasks kept separately; only Urgent and Reply stay in the inbox; other work leaves once it is a task; "later" becomes a task. Written from the plan he approved that day ([decision](/notes/tasks-and-calendar-home.md)).
Kriss, 2026-11-17: exits for HR, Payments and Action; conflict order; what counts as a reply.
Kriss chose a new small AI/ set (2026-10-23). `AI/Task` added 2026-10-27.
