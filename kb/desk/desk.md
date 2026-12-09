---
type: Rule
title: The Desk — what Kriss sees and in which order
description: Layout of Kriss's Desk, the dashboard beside Claude that replaces the email-only brief pane — Today, This week, Emails and Tasks — and what goes in each; read before building or filling the Desk.
owner: kriss
tier: personal
status: draft
generated:
  by: claude/opus-5.5
  at: 2026-12-07T15:45:00+01:00
applies_to: all
---

# Applies to
The Desk: a Claude Code pane (the mod `email-brief`) written by the Desk builds (weekdays 07:30, 13:30, 16:30; `docs/desk-build-run.md`) and refreshed between them by a script (`scripts/email/brief_pane.py refresh`). Kriss works in the Desk, not in a brief chat (Kriss, 2026-12-08); the chat where he opens `/desk` carries out his choices (`docs/desk-session.md`). It reads [tasks](/desk/tasks.md), the [calendar](/desk/calendar.md), the email brief ([brief format](/email/brief.md)) and Threadflow. Kriss mostly works through Claude and the Desk; the Desk is where he looks to know what to focus on.

# Rules
1. **Five parts**, each a tab:
   - **Today**: what needs Kriss today, at most 10 rows;
   - **This week**: the next 7 days, by day;
   - **Emails**: the email brief (categories, then Reply / To do / Follow up / Close, confidence groups). A list of cards on the left, the whole card clickable, the arrow keys moving from card to card (still to be tried on screen); on the right the chosen email in separate parts: their ask, the recommended action beside the confidence, what is recommended in detail, why, the reply, held in the Desk until he presses its own *Send email* button (editable; Kriss, 2026-12-08), which is separate from the action's button, a feedback box, and only the thread's newest message, the earlier ones folded ([brief format](/email/brief.md));
   - **Tasks**: every open task, filterable by area and by *Overdue · Today · This week · Later · No date*; a task card folds open on its title to show its `details` ([tasks](/desk/tasks.md) rule 3).
   - **Bookkeeping** (Kriss, 2026-12-08): the bilagsmottak proposals and questions the night run wrote (`livid-kb/data/bookkeeping/<entity>/proposals.json`), filterable by Jeans / Retail, grouped High · Medium · Low · Questions. Each card: confidence, supplier, amount, the proposed lines (account, VAT, department, amount, description), why it is not High, the grounds, flags and checker notes, and a PowerOffice link. Buttons: *Approve*, *Feedback* (his words, the voucher is coded again), *Answer* on a question, *Later*, and *Approve all High*. Mechanics: livid-kb `.claude/skills/bilagsmottak/workflow.md`.
2. **Today, in this order:**
   1. overdue `hard` tasks, oldest first;
   2. today's meetings, in time order, each with its prep line ([calendar](/desk/calendar.md) rule 4);
   3. tasks and calendar deadlines due today;
   4. urgent emails ([urgency](/email/urgency.md)), as one line each linking to the Emails tab;
   5. payments due today or overdue, from the brief's Payments;
   6. overdue `soft` tasks, asked once ("new date or drop?").
   Past 10 rows: "+n more" and *show all*. Nothing at all: "Nothing is due today", then the top of This week.
3. **Every row** has a recommendation, a confidence and its grounds (livid-kb AGENTS.md §7a), the same one-click answers as the email pane (OK to the recommendation, done, later <date>, drop, open the source), and a link to its source (Gmail thread, calendar event, Threadflow task). A task's recommendation is not stored on the task: the morning brief writes it into the Desk file (`task_recs`) for the tasks it shows on Today.
4. **This week:** one block per day: meetings (time and title), then due tasks and deadlines, `hard` before `soft`; private calendars show only as "busy hh:mm–hh:mm".
5. **Counts at the top:** overdue n · today n · bilag to approve n · invitations to answer n · this week n · emails to answer n · inbox n. No banners: urgency is a mark on the row (Kriss, 2026-12-07: "a very clean interface with only the filters, emails, bulk actions and stuff to do").
6. **Nothing is sent from the Desk.** A choice is put to the chat the Desk is open in, which acts within each Process's `autonomy` and the [send policy](/email/send-policy.md).
7. **Desk-first** (Kriss, 2026-12-08):
   - **Any chat acts:** the Desk acts in the chat where Kriss typed `/desk` today; in any other chat it is view only. A Desk built on an earlier day acts nowhere until a build has run.
   - **Freshness line** under the header: when the Desk was built and refreshed, and when the email sort, the KB sync, the Mac agent, the bilagsmottak proposals, the last bookkeeping run and the calendar last ran. A failed run is red with ✗, a late one is marked "(late)". Buttons *Refresh* (the script: settled rows drop off, new mail shows) and *Build now* (a full build in that chat).
   - **Changed rows:** a row whose thread got mail after its recommendation is marked "⚠ Changed since the recommendation: …". New inbox threads since the build come as *New since the last build: not prepared yet*, with the sort run's first guess.
   - **Check before acting:** before carrying out any choice, the chat looks again at the thread, the task and the system; if anything changed it does not act, says what changed and gives a new recommendation (`docs/desk-session.md` section 1).
   - **KB on Today:** what was written to the KBs since the last build, and the gaps that forced a Low.


# Exceptions
- HR: "HR matter" and the Gmail link only, in every part.

# Examples

# Source / history
Kriss, chat 2026-12-08: no morning brief chat any more; the scheduled runs keep the Desk current and he works in it from any session with `/desk`, using the chat for whatever he wants to talk through; the learning loop stays as it was. Rule 7 and the Applies-to section are from that chat.
Kriss, chat 2026-12-07: turn the email brief into a go-to dashboard of what needs doing, with a daily view of the most pressing things and a separate part for going through emails; show what is overdue, due today and due this week. The email pane's category tabs, the Reply / To do / Follow up / Close filter and the removed "Needs you today" banner are from the same chat.
