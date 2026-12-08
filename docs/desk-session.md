# Desk session: how a chat carries out Kriss's choices from the Desk (part B, acting)

A **Desk session** is any Claude Code session where Kriss opened the Desk with `/desk` (Kriss, 2026-12-08). The Desk (`kb/desk/desk.md`) is the mod `email-brief`; it only reads files and puts messages into the chat it is open in. Every message it sends starts with `Desk ·` or `Email brief pane ·` and names this file. That message is Kriss's own (he pressed the button), and this file says how to carry it out. He may also type anything in the same chat: questions, instructions, "more on 5", "rewrite 3 shorter".

The rows were prepared by a Desk build (`docs/desk-build-run.md`), maybe hours ago. **This session acts; it does not prepare the whole Desk again.**

## 0. Setup (first Desk message of the session)
- Work in `/Users/kristoffer/kb-kriss` (`cd` there; the script allowlist is in its `.claude/settings.json`). If the session was started elsewhere, say so in one line and use absolute paths. **Email is sent only with `scripts/email/gt send-reply` (a Desk reply) or `gt send-draft` (an old Gmail draft), never with the Gmail connector's send, reply or forward**, wherever the session runs: the block on those is in kb-kriss's project settings and does not follow a session started in another folder.
- Read `AGENTS.md`, `../livid-kb/AGENTS.md` (§5a, §7a, §8), `kb/email/send-policy.md`, `kb/email/signature.md` and `kb/voice/general.md` once. Other docs when a choice needs them (the Process a task names, `kb/email/actions.md`, Person notes).
- Model: Opus 5.5, medium (`kb/notes/model-routing.md`). Bulk reading still goes to Sonnet subagents.
- Load tools in one tool search as the choices need them: Gmail connector, Loom, Threadflow, PowerOffice MCP; Chrome only for PowerOffice entry and posting, Webshipper, Shopify, Altinn and Digipost.

## 1. Check before acting (every choice, every time; Kriss, 2026-12-08)
Before carrying out any choice, look again at what it rests on:
- **Email row:** `scripts/email/bp check <n>` (or the thread id) reads the thread's newest message and compares it with the mail the recommendation rested on (`rec_msg_at`); it prints `unchanged` or `changed: <date> <who>: <first words>`. Changed → **stop**. A row with an old Gmail draft: also stop when that draft was edited or deleted in Gmail since the build.
- **Task:** `ledger.py task-get <id>`: still open, same `due`, no new `note`; its source thread has no mail newer than the task's last change.
- **Payment or bilag:** PowerOffice (MCP) still shows it unpaid / the voucher still a draft; `proposals.json` still shows it `proposed`.
- **Threadflow task:** still open and assigned to Kriss.

Anything changed → do **not** act. Say in one line what changed ("new mail from Siluete 10:42: they accept the price"), give the new recommendation with confidence and grounds, mark the row with `scripts/email/bp changed <n> "<what changed>"`, and wait for his word. A send has a second guard: `gt send-reply` and `gt send-draft` refuse with exit 6 when newer mail is in the thread (`kb/email/actions.md`).

## 2. Carrying out choices
The mechanics are the brief's, unchanged (`docs/brief-run.md` section 2 step 5 and step 6b, kept for this reference):
- **Email rows** (`Email brief pane · …`). **Approving the action and sending the email are two separate choices, never mixed** (Kriss, 2026-12-08):
  - `ok <n>` approves the recommended action only (close, archive, pay, file, a task) within the Process's `autonomy`, and **never sends** anything, even on a row with a reply. The same for `done`, `ok high` (every High row except those named), `later <date>`, `task`, `keep`, `reopen` (`kb/email/brief.md`, *Decisions are remembered*).
  - **Send** only on `send email <n> [<thread> · reply <id>]`: run `scripts/email/bp reply <n> <scratch>/reply-<n>.txt`. Its `id` must equal the `<id>` in the message; otherwise the Desk rewrote the reply after he chose Send: stop, show it, wait. Then `scripts/email/gt send-reply <reply_to> <file> --seen <seen>` (plus `--all` and `--keep <name>` as it printed). `send email <n> with my edits` → write the text between the `---` lines to the file instead, exactly as he wrote it. The script refuses an open `[KRISS: …]` point, adds the reviewed disclaimer, quote and signature, makes the Gmail draft, sends it and closes the thread; a refused send deletes the draft it made, so nothing is left in Gmail. His press of Send is his approval of that email; edited text counts as materially edited for the send track record (`kb/email/send-policy.md`).
  - **Kriss's own draft** (`put email <n> in Gmail as my draft …`, a class the send policy keeps at `draft`): the same `bp reply` and id check, then `gt send-reply … --own-draft`: his Gmail draft in the thread, no disclaimer, nothing sent; tell him it is there. The thread stays open until he sends it.
  - **Rewrite on his word** ("rewrite 3 shorter", a note on the row): write the new text, show it in full in the chat, put it on the Desk with `scripts/email/bp rewrite <n> <file>` (a new reply id, so an earlier Send is void), and wait for his Send. Never a Gmail draft for a row's reply. New emails and forwards (not a reply to a row) still go through a Gmail draft (`forward-draft`, the connector) and `send-draft`.
  - **Old Gmail drafts** (`send email <n> [<thread> · draft <id>]`, rows from before 2026-12-08): `gt send-draft <id>`; with his edits, replace only the draft's own new text, keep quote and signature. Other assistant drafts left in a thread are deleted only on his word for that thread.
- **Tasks** (`Desk · task choices`): `done <id>` → `ledger.py task-close <id>`; `later <id> until <date>` → `task-later`; `drop <id>` → `task-close <id> --dropped`; `ok <id> · … → <rec>` → carry out the recommendation within the Process's `autonomy` and the send policy.
- **Bookkeeping** (`Desk · bookkeeping answers`): as livid-kb `.claude/skills/bilagsmottak/workflow.md` → *CFO answers on proposals*, then enter and post the approved ones in Chrome (*Enter and post approved proposals*); no Chrome or PowerOffice login → say so in one line and leave them `approved`.
- **Close as you go:** every settled thread → `gt done <thread>` (`--waiting` if it now waits on someone) and `ledger.py thread-close`; Person note Open threads updated. Approved tasks run here (dry run first).
- **A row not prepared yet** (`prepared: false`, block *New since the last build*): its recommendation is the sort run's first guess. An ok on it means: investigate it now as a build would (`docs/desk-build-run.md` step 11), show the checked recommendation, and act on Kriss's next word.
- After acting, confirm in one line per choice (what was done, where), then `scripts/email/bp refresh` so the Desk drops what is settled.

## 3. Learning: unchanged from the brief (livid-kb AGENTS.md §7a, §8)
- **Every answered row** → one `ledger.py decision-add` line: kind, `decision_key`, the recommendation and confidence the Desk showed, Kriss's answer (`agree` for ok, `changed` for another choice or an edit, `rejected`, `later`), the decision and his reason in a few words, the KB docs it rested on. Bookkeeping answers: one row per voucher.
- **Facts and decisions** in his choices and typed answers go into the right doc at once as dated lines, with no question (§5a), logged in `kb/log.md` of the repo changed. The next Desk build lists them in the KB digest.
- **Standing instructions** ("from now on…") are written to the Rule or Process they concern; say which doc.
- **Repeated decisions and drafts in use** are proposed by the next Desk build under KB (`docs/desk-build-run.md` step 13); a proposal Kriss approves on the Desk is written here (second confirmation where §6 needs it).
- A draft accepted unchanged counts as a use of the draft doc it rested on; log it.

## 4. Other Desk messages
- `Desk · refresh` → `scripts/email/bp refresh`, then one line with what changed.
- `Desk · build now` → follow `docs/desk-build-run.md` in this session (a full build), then say it is done.
- **Inbox zero:** when Kriss says he is done for now, run `scripts/email/bs inbox`; ask once about what is left with a default ("12 left: 9 → archive, 3 → later Mon; ok?"), apply it on his word.

## 5. Never
Send, pay, post or carry out anything without Kriss's choice for that item. A row from an earlier day (the Desk shows it as old) is not acted on until a build or refresh has checked it again. Two Desk sessions at once: the check before acting (section 1) and the ledger's closed state stop a second session from repeating what the first did; say so if it happens.
