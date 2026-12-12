---
type: Rule
title: Kriss's tasks and deadlines
description: What a task is, where Kriss's task list lives (data/tasks.jsonl), what each task records, where tasks come from, and when an agent may add, close or move one; read before writing or showing a task.
owner: kriss
tier: personal
status: draft
generated:
  by: claude/opus-5.5
  at: 2026-12-07T15:45:00+01:00
applies_to: all
---

# Applies to
Every agent that finds, adds, closes or shows something Kriss has to do: the email runs, the bookkeeping runs, the morning brief, the [bilagsmottak review](kb://livid/finance/bookkeeping/processes/bilag-review.md) (`area: finance` tasks), and any chat with Kriss. Livid's own processes stay in livid-kb; this list holds only what **Kriss** has to do ([decision](/notes/tasks-and-calendar-home.md)).

# Rules
1. **One list.** Kriss's tasks live in `data/tasks.jsonl`, written only with `python3 scripts/email/ledger.py task-add | task-set | task-close | task-later | task-due` (the same script as the thread state, so the cloud run and the Mac can both use it). Every line is the whole task; the line with the latest `changed` (UTC, milliseconds) is its state, because `merge=union` does not keep line order. Append-only, compacted on Thursday nights by the nightly KB upkeep run (`ledger.py compact`, livid-kb `docs/kb-upkeep-run.md`), like `data/threads.jsonl`.
2. **A task is something Kriss himself has to do**, with or without a date: pay, decide, sign, call, read, prepare a meeting, chase someone. Not a task: a Livid process step an agent does under its Process (that is the Process's own queue), a reply that is still only an email (that is an email in the inbox), or something only someone else has to do (that is a *follow up* task only if Kriss has to chase it).
3. **Fields** (all short; no email text, no third-party personal details beyond a name, nothing HR):
   - `id`: set by the script from the source, so two runs adding the same task meet on one id: `e-<thread id>` for an email, `tf-<task id>` for Threadflow, `c-<event id>` for a meeting or calendar event; `t-YYYYMMDD-<random>` for a task with no source id (chat, Kriss). Adding a task for a source that already has an open task updates that task;
   - `title`: what to do, starting with a verb ("Pay Cervotessile C/2609250", "Decide Japan TM class 35");
   - `details` (Kriss, 2026-12-07): a few lines that make the task workable without opening the email: what exactly to do, amounts, invoice or order numbers, the entity, who asked and when, the source of a date, what was suggested. Written in the agent's own words, never pasted email text; shown with the task in the brief;
   - `area`: one of the email areas (production, logistics, wholesale, stores, internal, finance, authorities, systems, other);
   - `due`: `YYYY-MM-DD` or empty; `due_kind`: `hard` (a date set by someone else: an authority, a contract, a payment term, a meeting) or `soft` (Kriss's own target);
   - `status`: `open`, `later` (with `later_until: YYYY-MM-DD`), `done` or `dropped`;
   - `source`: `email:<thread id>`, `meeting:<event id>`, `tf:<Threadflow task id>`, `calendar:<event id>`, `chat:<YYYY-MM-DD>`, or `kriss` (he said it);
   - `waiting_on`: a name, when the task is to follow someone up;
   - `created`, `changed` (timestamps), `by` (`human:kriss` or the agent and run), `note` (one line, optional: the evidence when closed, or `new mail dd.mm: …`);
   - `also`: further email threads the task covers, set only by `task-merge` (rule 10).
4. **Adding** (knowledge, no approval: livid-kb AGENTS.md §5a): an agent adds a task without asking when the source names an action for Kriss: he says so in chat ("remind me to…", "I need to…"); a meeting's action items assign it to him; he answers "later <date>" or "task" on a brief item; an authority letter, contract or invoice sets a date he must act by. Anything less clear is offered in the brief as "add as task?" and added on his yes. Every addition is one short `kb/log.md` line and shows in the next brief's KB digest.
5. **Dates.** A `hard` date is copied exactly from its source, with the source in `source`. Never guess a due date: no date in the source → empty `due`.
6. **Closing.** `done` only on Kriss's word, or with evidence checked in the run (PowerOffice shows the invoice paid, Threadflow shows the task complete, the email he sent): the evidence goes in `note`, and the closure is listed in the brief's *Closed for you* so "reopen" undoes it. `dropped` only on Kriss's word.
7. **Later.** "later <date>" sets `status: later` and `later_until`; the task is hidden until then and comes back as `open` on that date. A hard due date is never moved by "later"; the brief keeps showing it when it is due.
8. **One fact, one place.** A task links its source; it never copies the email, meeting notes or Threadflow text. A task that comes from an email thread is also noted on that thread's line in `data/threads.jsonl` (its task id), so new mail in the thread is shown next to the task.
9. **Overdue** = `open` with `due` before today. An overdue `hard` task is always in the morning brief (an `area: finance` one in the bilagsmottak review); an overdue `soft` task is asked about once ("new date or drop?") and then follows the answer.
10. **One task per obligation** (Kriss, 2026-12-07). A newer mail about the same obligation as an open task (a newer reminder for the same invoice, a second request for the same filing) does not get a task of its own: add it, then `ledger.py task-merge <existing id> <new id>`. The new one is dropped as a duplicate and its thread joins the existing task (`also`), so the superseded reminder's task is closed and both threads count as tasked. If the newer mail changes the amount or the date, update the existing task's title or `due` with `task-set`. Related invoices from one supplier may share one task ("Pay Diemme 8454 and 200654/200655").

# Exceptions
- Shipment tasks (T2/T4/T5) are shown in every brief until closed, whatever their date ([task triggers](/email/task-triggers.md) rule 10, Kriss 2026-12-11).
- HR: never a task with content. "HR matter" and the Gmail link only, as in the brief.

# Examples
- Kriss in chat, 07.12: "remind me to call Siluete Thursday" → `{"id":"t-20261207-01","title":"Call Siluete","area":"production","due":"2026-12-10","due_kind":"soft","status":"open","source":"chat:2026-12-07",…}`.
- A supplier's all-day calendar reminder for a payment date Kriss agreed to (Abel Odor, 11.12.2026): Kriss has to pay by then, so it is a `hard` task with `source: calendar:<event id>` (or the email that agreed the date). An event that only concerns the sender's own work stays a calendar item, with no task.

# Source / history
2026-12-09: Desk retired (Kriss); back to the morning brief chat. Non-finance tasks overdue or due within 3 days are shown in the brief; `area: finance` tasks in the bilagsmottak review.
Kriss, chat 2026-12-07: tasks and deadlines are kept in kb-kriss, not livid-kb; the Desk should show what is overdue, due today and due this week. He prefers an empty inbox with tasks kept separately over keeping work in email labels; the email runs were changed for it the same day, on his go-ahead ([decision](/notes/tasks-and-calendar-home.md)).
