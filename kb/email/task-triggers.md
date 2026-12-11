---
type: Rule
title: Email task triggers
description: Registry of email kinds that start a defined task in a Livid system — how to recognise each one and which livid-kb Process does the work; checked on every email run.
owner: kriss
tier: personal
status: draft
generated:
  by: claude/opus-5.5
  at: 2026-10-27T13:00:00+01:00
applies_to: all
---

# Applies to
Every new thread in Kriss's work Gmail, in every run that reads mail: the 06:47 [daily run](/email/daily-run.md) (part A), the Mac attachment agent (part C), the 07:30 morning brief (part B) and the 12:00 midday sweep (part D).

# Rules
1. **Match** every new thread against the table below (sender, subject, content; attachments where the run can read them). A thread can match more than one row (an invoice is also a shipment trigger).
2. **Label** a match `AI/Task` ([labels](/email/labels.md)), in addition to any invoice/customs label, and **add a task** for Kriss (`ledger.py task-add`, title "<trigger #>: <what to do>", source `email:<thread>`, the date the mail gives if any). Once the task line is written the thread is archived; the task list holds it and the brief shows it until it is done (Kriss, 2026-12-07: inbox zero with tasks kept apart, [tasks](/desk/tasks.md)). Exception: rule 9.
3. **Prepare** in the unattended runs: read the systems involved and build the proposal the Process asks for (dry runs only, nothing created). No Loom or Threadflow connector in the run → label only; the brief prepares it.
4. **Present** in the brief or afternoon sweep, section *Tasks* ([brief format](/email/brief.md)): one numbered row per task with the proposal and its flags.
5. **Execute** only up to the Process's `autonomy`. `execute-with-approval` = after Kriss approves that numbered task in the chat ("do 3"). Drafts to third parties the Process asks for follow the [send policy](/email/send-policy.md).
6. **Close:** when done, close the task (`ledger.py task-close <id> --note "<what was created>"`), make sure the thread is archived (remove `INBOX` + `UNREAD`), remove `AI/Task`, and report what was created (order/shipment numbers). This applies whenever a task is executed in Loom, Threadflow or another system, in any chat, and the thread needs no reply: archive right away. Before listing an `AI/Task` thread as a task, check the system first (e.g. a Loom order with the PrintCollect order number as customer reference) and close it if already done (PrintCollect 21081 = LO-0084, fulfilled 27.10, still listed 28.10). Waiting on something (documents, tracking, stock) → keep `AI/Task` and say what it waits for.
7. **No row matches** but the email clearly asks for something done in a system → `AI/Action` as before, with "how should this be handled?". When Kriss gives the rule, write or update the livid-kb Process (via its feedback protocol) and add a row here.
8. **Safety net in the brief** (Kriss, 2026-12-11): every brief searches `in:anywhere newer_than:14d` for invoices, packing lists and shipping notices from any manufacturer, material supplier or agent in Livid's supply chain (senders on livid-kb `email_domains` of `kind: manufacturer` or supplier docs, and their agents), **whoever sent or forwarded them** (Kriss himself, the Mac agent, a colleague), and matches each against Threadflow (`list_shipments`: MOS for garments, SH for materials, SSS for samples). A document with goods and no matching shipment → a T2, T4 or T5 row and task, even if the thread was never labelled or is archived. Not for Passamar (T2 exception) and not for invoices with no goods (freight, customs, defects only). Cases: Lisama 1463 (2026-11-06); Afonso FT 2/7513–7520 forwarded by Kriss, Lisama 1504 after the Friday brief (2026-12-10/11).
9. **PrintCollect orders are never missed** (Kriss, 2026-11-25): mail from bestilling@printcollect.no is never `AI/FYI` or `AI/Noise`, is never archived before its Loom order exists (customer reference = the PrintCollect order number), and always gets `AI/Task` and stays in the inbox (kept under inbox zero: Kriss, 2026-12-07). This holds in every run, also one cut short or classifying on sender and subject only. A Gmail filter on the account labels these mails `AI/Task`, never spam, important. Safety net: every brief and midday sweep lists the PrintCollect order numbers of the last 14 days (`in:anywhere`, spam included) and matches them against Loom customer references; any number without an order is the first row, whatever its label. Cause: 21240 (24.11) was labelled FYI and archived by a partial part A run.
10. **Shipment tasks are always shown** (Kriss, 2026-12-11): a task from T2, T4 or T5 has `details` starting with its trigger ("T4 garment shipment: …") and no due date unless the mail gives one. Every brief and midday sweep shows **every open shipment task, whatever its due date**, until it is closed, and sends each to a task preparer for the shipment proposal (dry run), also when its thread is archived. A shipment task is closed only with the shipment number (MOS-, SH-, SSS-) or the reason no shipment is needed. Cause: the Afonso and Lisama T4 tasks (10–11.12) had no date, their threads were archived, and the brief's 3-day window never showed them.

# Registry

| # | Email kind | Recognise by | Process (does the work) | System | Autonomy |
|---|---|---|---|---|---|
| T1 | Eplehuset uniform order | From bestilling@printcollect.no, subject "PrintCollect - Eplehuset - <no>"; one email per order line, group by order number. Check spam too. Never FYI/Noise, never archived before the Loom order exists (rule 9). | [PrintCollect uniform orders](kb://livid/sales/processes/printcollect-uniform-orders.md) | Loom | execute-with-approval |
| T3 | Modo weekly stock report | From edi@frontsystems.com, subject "Livid lager Moa", received on a **Monday**, CSV attachment `OnHandReportUTC-Livid lager Moa-*.csv` (covers Modo Moa and Modo Sentrum). Not the Sunday "BRAND WEEKLY STOCK REPORT – Modo … – Livid" mails: those are wrong, label `AI/Noise`. | [Modo auto-replenishment](kb://livid/sales/processes/modo-auto-replenishment.md) | Loom | execute-with-approval |
| T2 | Material shipment | Invoice, packing list or shipping notice from a material supplier (fabric mills, trims, labels; see the Process trigger). Garments from manufacturers → T4, samples → T5. Only items on a Threadflow PO get a shipment; the rest is forwarded and the task closed (see the Process, Decision rules). | [Material shipments from supplier invoices](kb://livid/production/processes/material-shipments-from-invoices.md) | Threadflow | execute-with-approval |
| T4 | Garment shipment (finished goods) | Invoice, packing list or shipping notice for finished goods from a manufacturer (`kind: manufacturer` in livid-kb, sender on its `email_domains`) or its agent (Tex-Challenge, Petter Korseth). Not customs or freight re-invoices with no goods, not defects-only invoices with no shipment. | [Garment shipments from manufacturers](kb://livid/production/processes/garment-shipments-from-manufacturers.md) | Threadflow | execute-with-approval |
| T5 | Sample shipment | Email from a manufacturer or its agent saying samples (proto, SMS, PP/PPS, shipment samples) are sent or will be sent, usually with tracking. | [Sample shipments from manufacturers](kb://livid/production/processes/sample-shipments-from-manufacturers.md) | Threadflow | execute-with-approval |

Adding a kind: one row here + a Process in livid-kb (or a link to the existing one). The how-to lives only in the Process.

# Exceptions
- T3 needs the CSV attachment: the cloud runs label by sender, subject and weekday only. The chat that prepares it (brief or afternoon sweep, on the Mac) downloads the CSV with `scripts/email/gmail_tool.py attachments`, not through the browser. The proposal is always shown, also when below the Process threshold.
- T2 never applies to Passamar invoice/shipment mail: Passamar inventory movements run through its supplier portal in Threadflow. After invoice routing, label FYI and archive; no `AI/Task` (Kriss, morning brief 2026-11-03, via `[KB-inbox]`).
- T2 needs the PDFs, which only the Mac agent can read: the cloud runs label by sender/subject/attachment names, the Mac agent writes the `[Doc]` summary, and the chat that executes reads the documents before creating anything.

- One email can match T4 and T5 at once (garments and samples in one parcel): one task row each. Other contents (e.g. threads and trims Lisama sends back with PPS, 1465) are only mentioned in the row.
- T5 status updates on sample request lines are done in the Threadflow UI until the connector has a write for them.

# Examples

# Source / history
Kriss, 2026-12-11: rule 8 widened to every supply-chain shipment document from the last 14 days, whoever forwarded it, and rule 10 added; the Afonso MO-SS27-16 and Lisama MO-SS27-03 shipments were caught as T4 tasks but never proposed (MOS-0033 and MOS-0034 created in chat 11.12).
Kriss, 2026-11-09: T4 and T5 added and rule 8; Lisama 1463 (garments, 06.11) was forwarded and archived as "not T2" with no MO shipment.
Kriss, 2026-10-28: T3 added; the Monday Modo report had been labelled `AI/FYI` and archived by the run.
Kriss, 2026-10-27: tasks triggered by incoming email are to be registered so the morning brief and a 12:00 midday sweep pick them up; more kinds will be added.
