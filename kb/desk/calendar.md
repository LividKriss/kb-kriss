---
type: Rule
title: How the assistant uses Kriss's Google Calendar
description: Which calendars are read and how (work calendar in full, private calendars busy/free only), what the Desk takes from the calendar, and when an event may be created or changed; read before any calendar read or write.
owner: kriss
tier: personal
status: draft
generated:
  by: claude/opus-5.5
  at: 2026-12-07T15:45:00+01:00
applies_to: all
---

# Applies to
Every agent with the Google Calendar connector (connected by Kriss 2026-12-07): the morning brief, the [Desk](/desk/desk.md) and any chat.

# Rules
1. **Work calendar, read in full:** `kristoffer@livid.no`. Meetings (time, title, attendees, video link, description) and all-day events are read for today and the next 7 days in every brief and Desk refresh.
2. **Private calendars, busy/free only** (Kriss, 2026-12-07): `KRISTOFFER`, `FAMILY` and `TRENING`. An agent may use them only to know when Kriss is not available (for "suggest a time", or to warn that a deadline falls on a busy day). It never shows, stores or repeats what a private event is: on the Desk it is "busy 17:00–19:00", nothing more. The Norwegian holidays calendar is read for days off.
3. **Nothing from the calendar goes into a repo** except an event id in a task's `source`. Meeting titles and attendees are shown live on the Desk and not copied into the KB; what Kriss decides in a meeting goes to the Person note, Organization doc or task it concerns, like any other decision.
4. **What the Desk takes from the calendar:**
   - today's meetings, in time order, each with a prep line when a task or open email concerns the same counterpart;
   - all-day events and events whose title says deadline, frist or due, shown under the day's deadlines;
   - invitations Kriss has not answered, as a short line ("2 invitations to answer").
5. **Writing to the calendar** (creating, moving or deleting an event, answering an invitation) only after Kriss approves that specific event in chat. An event with other attendees sends them an invitation, so it follows the [send policy](/email/send-policy.md) like an email: the full event is shown first.
6. **Deadlines in the calendar.** TODO(kriss): should hard deadlines from the task list also be put in the calendar? Lean: no by default, because the Desk is where Kriss looks; yes only for hard deadlines with a penalty or an outside party (authority filings, contract dates, board meetings) where a phone reminder helps. Such an entry would be an all-day event titled `⏰ <task title>`, with no attendees, after Kriss's yes.
7. **Time blocking.** TODO(kriss): Kriss is unsure (2026-12-07). Lean: no automatic blocking. When the week's tasks clearly need more time than the free hours left, the Desk says so and offers one block ("Block 2 h Thursday 09:00 for the Q4 VAT?"), created only on his yes.

# Exceptions

# Examples
- Week of 07.12.2026: the work calendar held one event, Abel's all-day "Invoice Deadline: LRET4470-12 (2/2)" on 11.12 (an invitation, not answered). The Desk would show it under Friday's deadlines and count it among invitations to answer.

# Source / history
Kriss, chat 2026-12-07: connected the Google Calendar connector; wants it used actively for meetings, deadlines and things that are going to happen; unsure about time blocking and about putting deadlines in the calendar; private calendars busy/free only.
