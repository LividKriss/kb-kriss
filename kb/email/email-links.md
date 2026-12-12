---
type: Rule
title: Every email shown to Kriss links to its thread
description: Whenever an agent presents an email or thread to Kriss — brief, sweep, review, task list or any chat — each one carries a clickable link to the original Gmail thread.
owner: kriss
tier: personal
status: draft
generated:
  by: claude/opus-5.5
  at: 2026-12-09T21:30:00+01:00
applies_to: all
---

# Applies to
Every time an agent shows Kriss an email, a thread or a task that came from an email, in any chat or run: the morning [brief](/email/brief.md) (numbered rows, *Still open*, *Rest*, FYI, batches, follow-ups), the afternoon sweep, the bilagsmottak review (kb://livid/finance/bookkeeping/processes/bilag-review.md), the KB items and the Friday *KB week* block, the task list, and ordinary chats ("show me what's open", "which Lowell is this?").

# Rules
- **One link per email, always** (Kriss, 2026-12-09: "Whenever you present emails to me, I want the link to the original email. Sometimes I would want to look through more of the context."). Every email, thread or email-sourced task named to Kriss carries a link to the Gmail thread. No exceptions for short lists, batches, one-liners, re-listings or follow-ups in the same chat.
- **Form:** a Markdown link on the item's name or subject, `[Lowell 43348786](https://mail.google.com/mail/u/0/#all/<threadId>)`, using the **thread** id. In a batch line each item is its own link: `[PostNord pickup](…) · [Door 09 newsletter](…)`. Several threads on one row → one link each.
- **Where the link comes from:** `gmail_tool.py list` and `ledger.py thread-get` / `task-get` print a `link` field (tasks whose source is `email:` or `gmail:`); the Gmail connector returns `viewUrl`/the thread id. Use those; never leave a link out because it would need a lookup.
- **Check before presenting:** before a list of emails goes to Kriss, check that every item has its link. An item without one is fixed before the message is sent, not after.
- No link exists only for items that are not emails (a calendar event, an Altinn letter, a system alert with no thread). Name the source instead (`Altinn`, `Threadflow TF-…`).

# Examples
- 2026-12-09 — The catch-up brief (rows 1–20, batches A–F) and the "remaining open items" list that followed carried no thread links, although the brief format already required them for numbered rows. Kriss asked for this rule; the ledger was changed the same day to print each thread's and email task's link.

# Source / history
Kriss, chat 2026-12-09 (standing instruction). Before this, only the brief's numbered rows had to link their thread ([brief](/email/brief.md), *Language and length*).
