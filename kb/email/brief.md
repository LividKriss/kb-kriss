---
type: Rule
title: Morning brief format
description: How the morning brief is laid out — a decision queue of emails and due tasks grouped by confidence, each item with a recommendation and its grounds, numbered so Kriss can settle most of it with one word.
owner: kriss
tier: personal
status: draft
generated:
  by: claude/opus-5.5
  at: 2026-11-19T09:00:00+01:00
applies_to: all
---

# Applies to
The morning brief chat, weekdays 07:30 (part B of the [daily run](/email/daily-run.md), `docs/brief-run.md`). Back from 2026-12-09 after one day of the Desk (Kriss: a chat works better; no interface). From 2026-12-14 the chat shows it on the brief screen while Kriss talks by voice (below). **Scope** (Kriss, 2026-12-09): email, tasks that are overdue or due soon, and the most critical things around them. Payments and bookkeeping are not in the brief: they go to the bilagsmottak review (kb://livid/finance/bookkeeping/processes/bilag-review.md, weekdays 09:00).

# Rules
**What the brief is:** a decision queue, not an inbox digest. Every numbered item arrives **already checked and investigated**, with a recommendation, a confidence (High, Medium or Low) and the grounds, following livid-kb AGENTS.md §7a. Kriss should be able to settle the High block with one word and most of the rest with a number and a word.

**Each item in four parts, kept apart** (Kriss, 2026-12-07): the **recommended action** (one line: what to do), **what is recommended in detail** (the steps, amounts, who and dates, a few lines: not a one-liner), the **reason** (why, in one or two plain sentences as Kriss would say it in chat, no doc names or ids: those are the grounds, shown behind *Sources*; Kriss, 2026-12-08) and the **confidence** (High, Medium or Low, with what keeps it from High). When the action is a reply, the **reply** is shown in full under its row. High-confidence replies are also put in Gmail as a draft, so Kriss can edit them there; uncertain ones and those with `[KRISS: …]` stay in the chat until he has decided ([actions](/email/actions.md), Kriss, 2026-12-09 evening). Any text changed in the chat is shown in full again before it is sent (Kriss, 2026-12-09). **Approving the action and sending the email are two separate choices** (Kriss, 2026-12-08): ok, done and close never send; only "send <n>" on that row does.

**On the screen, by voice** (Kriss, chat 2026-12-14; pilot until a real brief has run this way): the brief is presented on the full-screen brief screen (`scripts/brief/README.md`) while Kriss talks with the chat in Claude's voice mode. The chat keeps control of the screen; Kriss never touches it. The layout below decides the order and content; on the screen it becomes slides:
- **Clean:** each slide shows only what the decision needs: who, what it is, the recommendation, how sure and why in a sentence, at most 3 key facts, and the first attachment. The message, thread, full reply, other attachments and sources are layers the chat brings up when Kriss asks ("show the invoice", "what did they write?").
- **Grouped for speed:** similar High items (shipping updates, confirmations, housekeeping) go on one group slide, settled with "ok all" or by naming exceptions; Medium, Low and anything about money or terms come one per slide.
- **Spoken:** the screen leads and speech follows it (Kriss, voice test 2026-12-14: the screen changed while the voice was still on an old explanation). Speak only about what is on the screen right now, in one or two short sentences, since the slide already says the rest; no recaps, apologies or "let me pull it up" for something already shown. Never read an email or a reply aloud. Kriss can ask questions before deciding. A reply is shown on the screen's reply layer, and a changed reply is put back there before "send <n>". TODO(kriss): does the reply layer count as "shown in full" (the 09.12 rule), or must every reply also be written out in the chat?
- **While moving on:** approved work runs in background helpers and shows in the screen's corner; the chat moves to the next slide without waiting.

**Language and length:** English, short. **At most 20 numbered items** in total; what does not fit goes on the *Still open* line. Numbers run through the whole brief, so "ok 3, 7" is unambiguous. Every email in the brief links its Gmail thread: numbered rows, *Still open*, *Rest*, FYI, batches and follow-ups, one link per thread ([email links](/email/email-links.md); Kriss, 2026-12-09). Grounds are short references (`KB: urgency.md (draft)` · `TF: SH-00180 exists` · `prec: 2× close` · `sent 18.11`), never prose.

**Need** (Kriss, 2026-12-07): every numbered item carries a *need*: *Reply* (they wrote and expect an answer), *To do* (something to do outside email: pay, log in, read, decide), *Follow up* (Kriss wrote last; waiting on them, with a nudge date), *Close* (FYI or already handled). The need follows the item's label: Reply/Urgent → Reply; Action/Task → To do; Waiting → Follow up; FYI/Noise/handled → Close. (Invoice and Payments threads are not brief rows: they become finance tasks for the bilagsmottak review.)

**Layout, in this order (leave out empty sections):**

0. **Status line**: did part A run, any `[STOP-SENDING]` draft, unapplied `[KB-inbox]` drafts. No PowerOffice or payment lines (Kriss, 2026-12-09).
1. **Closed for you**: one line listing what the brief closed before presenting, each with its evidence in a few words (e.g. "Bube 0017 (paid 14.11, PO ledger) · Frameless task (SH-00180/181 exist) · Texcon terms (your reply 08.12)"), and a short number so "reopen 5" undoes it (the thread goes back to the inbox with its label). Includes the *housekeeping closes* (Exceptions).
1b. **Tasks** (Kriss, 2026-12-07 and 2026-12-09, [tasks](/desk/tasks.md)): from the task list (`ledger.py task-get --open`), leaving out `area: finance` (the bilagsmottak review shows those), checked like any item before they are shown: every task overdue or due within 3 days, and every open shipment task (T2/T4/T5) whatever its date with its prepared shipment proposal ([task triggers](/email/task-triggers.md) rules 8 and 10), is a numbered row in the block its confidence puts it in (`# · Task (due, how late) · Recommendation · Grounds`; e.g. "close: PowerOffice shows it paid 04.12", "pay today", "new date or drop?" for a soft date passed). One line after the rows: `This week: n tasks (who – what · day, …) · meetings: <day time title>, …` from the task list and the calendar ([calendar](/desk/calendar.md)). A task and an email about the same matter are **one row**: the email row names the task.
2. **Summary**: one line of counts (`High 6 · Medium 5 · Low 4 · Tasks 3 · Waiting 3 · FYI 18 · Noise 41`), then one sentence on the most important thing today.
3. **High: will do on "ok high"**: `# · Item (who, what) · Action · Grounds`. Actions: close or archive (with evidence it is settled) when a housekeeping guard stops it from closing before the brief (Exceptions), execute a prepared task. Kriss can exclude items: "ok high except 4". **Sending email is never part of "ok high":** a recommended send shows the full reply and waits for "send <n>" ([send policy](/email/send-policy.md)), until the send policy itself is changed.
4. **Medium: recommend**: `# · Item · Recommendation · Why not High` (e.g. "rule is draft", "first time", "PDF not read"). A reply is shown in full on its row.
5. **Low: your decision**: `# · Item · Options, and my lean if the grounds support one · KB gap` (the doc or policy that would let this be answered next time).
6. **Tasks**: email-triggered tasks ([task triggers](/email/task-triggers.md)) sit in the block their confidence puts them in, with the Process's extra blocks kept under the row:
   - **T4 garment shipments:** header, *What ships*, *Price control* (MO price vs invoice price per line, difference × qty, proposed accept/reject), *Decisions needed* (numbered with the brief). No shipment is created while a price difference is undecided.
   - **T5 sample shipments:** one row per manufacturer: matched SR lines → in transit with carrier and tracking; counts of already in transit, unmatched and overdue.
6b. **Threadflow** ([daily run](/email/daily-run.md) step 2c; Kriss, 2026-12-03): Threadflow task rows sit in the High, Medium and Low blocks by their confidence, marked `TF`, in the step 2c order: blockers, tasks assigned by others, then grouped system tasks. Row: `# · TF <task name> (from <creator>, due <date>, n days late) · Recommendation · Grounds`; a blocker adds what it holds up ("holds up Tompkins, 12 units"). Settling a row can mean completing the task in Threadflow ("ok 4" = complete, after a dry run). Threadflow payment tasks are left to the bilagsmottak review. Below the blocks, one line: `Threadflow: n assigned by others not due yet · Change requests (n): … · System tasks: n more late (by manufacturer)`.
7. **Waiting**: overdue threads, as recommendations ("send nudge" with the nudge shown in full, or "close: answered in <thread>").
8. **FYI**: up to 8 one-liners; "+N more". Noise: count only.
9. **Still open**: one line, `n · who – what · default` where *default* is what happens without an answer ("closes 26.11", "later Mon", "keep"). An item comes back as a full row only on new mail or a deadline two days or less away. "Stays" is no longer a default: an item that waits goes to *later* with a date.
9b. **Rest**: one line for every inbox thread that is not a numbered row or on *Still open* (beyond the 20-item cap, or nothing to decide): `Rest (n): who – what, … · default archive`. "ok rest" archives them all; "ok rest except Bogart" keeps that one as a row next time.
10. **KB**: *Written since yesterday's brief*: a count and up to 5 one-liners (knowledge flows without approval, livid-kb AGENTS.md §5a), including docs established by use. *Needs your yes*: up to 3 numbered KB decisions from the nightly KB upkeep run (livid-kb AGENTS.md §8–9), and instruction changes from repeated decisions, each with its cases, in plain words. **Fridays:** a short *KB week* block (agreement per kind, autonomy proposals, gaps, friction). *Gaps that blocked a decision today*: one line.
11. **Close**: "Reply e.g. *ok high · ok 7, 9 · send 4 · 12 later 01.12 · keep 5 · ok rest · more on 5*." Then the inbox line: `Inbox: n threads now · goal 0`.

**Inbox zero — the brief's finish line** (Kriss, 2026-11-26): the brief is done when the inbox is empty except for what Kriss chose to keep. Every thread in the inbox when the brief starts ends as one of:
- **done**: settled, sent or decided as no action → archived and read;
- **waiting**: waits on someone else → archived with `AI/Waiting` and a follow-up task due on the nudge date;
- **task**: work that is not a reply (pay, decide, read, a system task) → a task in the task list, the thread archived (Kriss, 2026-12-07, [tasks](/desk/tasks.md));
- **later**: put off to a date → a task with that date (`ledger.py task-add` with `status: later`, `later_until`), the thread archived and read; the brief brings the task back on the date. (Threads put off before 2026-12-07 still come back through `bs due`.)
- **keep**: Kriss wants it in the inbox unprocessed for now → stays, marked read (`bs keep`). Keep is for a handful of items, not a parking place: a thread kept three briefs in a row is asked about as "later or done?".

When Kriss is done, the brief runs `bs inbox`, asks once about anything left with a default ("12 left: 9 → archive, 3 → later Mon; ok?"), and ends on `inbox: 0 left (keep K)`. Approval mode is unchanged: nothing is archived, put off or closed without Kriss's word, except what the sort run already archives (FYI, Noise, Waiting, HR, threads whose last message is Kriss's own).

**Answers are recorded:** every numbered item's recommendation and Kriss's answer go into the decision ledger (`scripts/email/ledger.py decision-add`): `agree` when he accepts it as given, `changed` when he decides otherwise or edits it, `rejected`, `later`. Facts and decisions in his answers are written to the KB at once (livid-kb AGENTS.md §8).

**Decisions are remembered:** "skip", "handled", "no action" → the thread is closed (`gmail_tool.py done`) and its task, if any, closed; "later 5 fri" → a task until that date and the thread archived (`docs/brief-run.md`); "task 5" → a task with no date unless Kriss gives one, the thread archived; "keep 5" → stays in the inbox, read. The brief never asks about the same thread again unless new mail has arrived in it or a hidden item's date has come.

**Documents:** a row whose thread has a `[Doc]` draft carries its key facts ("PL: 3 ctn, ETD 30.10"); the full summary on request.

**HR:** count only, "HR matter (n)". HR threads are archived once labelled; NAV deadlines are Urgent and stay.

# Exceptions
- If part A failed or did not run, say so on the status line and offer to run it now.
- Nothing in a block → leave the block out. Nothing at all → "Nothing needs you today" plus the Closed and KB lines.
- **Approval mode (standing; Kriss, 2026-11-19):** every action and every email waits for Kriss's word. Nothing in the High block is done before he says "ok high" or names the items. This changes only per kind of decision, when the Friday *KB week* block proposes it with the ledger numbers (livid-kb AGENTS.md §8) and Kriss gives a second confirmation. Section 1 closes what the system shows settled (paid in PowerOffice, done in Loom or Threadflow, answered by the counterpart, alert resolved) and the housekeeping closes below.
- **Housekeeping closes: act first, report after** (Kriss, second confirmation in chat 2026-12-13; ledger kind `housekeeping-close`, 33 of 35 accepted unchanged 19.11–11.12). Closed before the brief, without waiting for "ok high", when the confidence is High and the thread is one of: settled by Kriss's own sent mail (in any thread) or a KB History line; FYI; owned by a colleague who is on it; waiting on the counterpart after Kriss's latest question (archived as Waiting, with its follow-up task, [actions](/email/actions.md)); an HR notice. **Guards** (any one keeps it a High "close" row for his word): a message to Kriss newer than his latest reply that asks or tells him something; a new fact in the thread (an agreement, date or amount) not yet written to the KB (write it first, then it may close); anything that would send, forward, delete, pay or change a system. Listed on *Closed for you* with the evidence; "reopen <n>" undoes it and is recorded as `changed`. One reopen of a housekeeping close moves this kind back to approval (livid-kb AGENTS.md §8) until it earns it again. Cases behind the guards: Mafalda 11.12 (Kriss wanted a reply, not a close), Cofacredit 09.12 (a payment agreement to record).

# Examples
- 18.11 brief, before this format: of 19 answers, none was "approve as drafted". 7 were "already handled, archive", 6 were "hold or later", 5 were "check X first" and 2–3 were dictated replies. That is why items are now checked and investigated before they are shown.

# Source / history
Kriss, 2026-12-09: back to the brief chat after one day of the Desk. Scope narrowed to email, tasks overdue or due within 3 days, and critical items; payments, invoices and PowerOffice status moved to the bilagsmottak review; old-drafts section dropped (all Gmail drafts deleted 09.12); replies shown in full in the chat and sent only on "send <n>".
Kriss, 2026-11-26: inbox zero is the goal of every brief. After a full brief the inbox still held 73 threads (41 new since the 06:47 run, 30 left over from earlier briefs as held, later or past the 20-item cap). Added *Rest*, the four end states (done, waiting, later, keep) and the closing `bs inbox` check; *later* now archives. The afternoon sweep (16:00) uses the same finish line.
Kriss, 2026-11-19: brief v2 — decision queue with confidence and grounds, investigation before presenting, answers recorded in the decision ledger, knowledge written without approval, payments check never blocks the brief.
Kriss, 2026-12-13 (second confirmation in chat): housekeeping closes act first, report after; ledger kinds grouped as `housekeeping-close`.
Kriss, 2026-11-17: the inbox kept building and settled items were asked about again: *Closed for you*, *Still open* after two briefs, at most 20 items, stale drafts, remembered decisions, HR counted then archived.
Kriss, 2026-11-09: T4 price-control block and T5 rows in Tasks; ⚠ on forwarded manufacturer invoices without an MO shipment.
Kriss, 2026-10-23: first test run was plain bullets; wants more structure, tables where useful, still short.
