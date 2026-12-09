// The brief file kb-kriss/scripts/email/brief_pane.py writes, and the pane's own state.

export type Msg = {
  from: string
  to: string
  cc: string
  date: string
  text: string
  files: string[]
  unread?: boolean
}

export type Draft = {
  id: string
  to: string
  cc: string
  subject: string
  text: string
  files: string[]
}

/**
 * A reply the Desk holds until Kriss presses Send (Kriss, 2026-12-08): never a Gmail draft before
 * that. brief_pane.py write adds who it goes to and which message it answers; `id` changes whenever
 * the text or that message changes, so a staged send of an older text is dropped.
 */
export type Reply = {
  id: string
  /** The body only: greeting to sign-off. The AI disclaimer and the signature are added at send. */
  text: string
  to: string
  cc?: string
  /** The message it answers (the thread's newest when the build wrote it), who wrote it and when. */
  reply_to?: string
  /** The thread's newest message when the reply was written: send-reply refuses on anything after it. */
  seen?: string
  reply_to_who?: string
  reply_to_at?: string
  /** Reply to all; attachments of the answered message to keep. */
  all?: boolean
  keep?: string[]
  /** "draft": the send policy has Kriss send this kind himself, so the Desk's button puts it in Gmail
   *  as his draft instead of sending it (kb/email/send-policy.md). */
  level?: 'draft'
}

/** What brief_pane.py adds to a row with a Gmail thread. */
export type ThreadContent = {
  thread?: string
  link?: string
  subject?: string
  messages?: Msg[]
  drafts?: Draft[]
  earlier?: number
  hr?: boolean
  error?: string
}

export type Block =
  | 'high'
  | 'medium'
  | 'low'
  | 'payments'
  | 'waiting'
  | 'invoices'
  | 'stale'
  | 'kb'
  /** Added by a refresh between builds: a new inbox thread not prepared yet. */
  | 'new'

export type Item = ThreadContent & {
  n: number
  block: Block
  who?: string
  ask?: string
  /** The recommended action, one line ("Reply with a delivery date"). */
  rec?: string
  /** What exactly is recommended: steps, amounts, who, dates (a few lines). */
  detail?: string
  /** Why this is recommended (a few lines). */
  reason?: string
  conf?: 'H' | 'M' | 'L'
  grounds?: string
  why?: string
  draft?: string
  send?: boolean
  /** The reply the Desk holds for this row (Reply); replaces Gmail drafts made by the runs. */
  reply?: Reply
  /** The action button's words, 1-3 of them ("Close thread", "Log and close"). */
  act?: string
  extra?: string
  /** The item's category (brief_pane.py AREAS); the full-window pane has a tab per area. */
  area?: string
  /** Needs Kriss today (kb-kriss email/urgency.md), and why in a few words. */
  urgent?: boolean
  urgent_why?: string
  /** What Kriss has to do: reply, todo, followup or close (brief_pane.py NEEDS). */
  need?: string
  /** Who wrote the thread's newest message, and when ("Thu 03.12 15:56"). */
  last_by?: 'me' | 'them'
  last_at?: string
  /** Set by a refresh or a Desk session: what changed since the recommendation (new mail, a task moved). */
  changed?: string
  /** false for a row a refresh added: no recommendation checked yet. */
  prepared?: boolean
  /** ms of the newest mail the recommendation rests on. */
  rec_msg_at?: number
}

/** One source the Desk depends on (brief_pane.py freshness). */
export type Fresh = { key: string; label: string; at: string; ok: boolean; late: boolean; note?: string }

export type Row = ThreadContent & {
  n?: number
  who?: string
  what?: string
  text?: string
  default?: string
}

export type Brief = {
  version: number
  date: string
  /** "<date>-<kind>": the same across re-writes of one brief. */
  brief_id?: string
  kind?: string
  run_id: string
  written_at: string
  preview?: boolean
  status?: string
  summary?: string
  headline?: string
  inbox?: number
  closed?: Row[]
  items?: Item[]
  still_open?: Row[]
  fyi?: Row[]
  rest?: Row[]
  /** The calendar as the brief chat read it (kb-kriss desk/calendar.md): a snapshot, with its time. */
  calendar?: Calendar
  /** Recommendation per task id, written by the morning brief. */
  task_recs?: Record<string, TaskRec>
  /** A Desk build's time, and the last refresh (brief_pane.py). */
  built_at?: string
  refreshed_at?: string
  freshness?: Fresh[]
  /** KB written since the last build, and the KB gaps that forced a Low (desk-build-run.md step 13). */
  digest?: string[]
  gaps?: string[]
  /** Rows a refresh dropped because they were settled. */
  settled?: { thread?: string; who?: string; text?: string; at?: string }[]
}

/** One calendar event. Private calendars come as busy blocks only, without a title. */
export type CalEvent = {
  /** "YYYY-MM-DD" for an all-day event, else local "YYYY-MM-DDTHH:MM". */
  start: string
  end?: string
  all_day?: boolean
  title?: string
  /** A private calendar: show "busy" and the time, nothing else. */
  busy?: boolean
  link?: string
  attendees?: number
  /** An invitation Kriss has not answered. */
  needs_answer?: boolean
  /** The brief's prep line: an open task or email with the same counterpart (desk.md rule 2.2). */
  prep?: string
}

export type Calendar = { as_of: string; events: CalEvent[] }

/** The brief's recommendation for one task (livid-kb AGENTS.md §7a). */
export type TaskRec = { rec: string; conf: 'high' | 'medium' | 'low'; grounds?: string }

/** One task from kb-kriss data/tasks.jsonl (kb-kriss desk/tasks.md). */
export type Task = {
  id: string
  title: string
  area?: string
  due?: string
  due_kind?: 'hard' | 'soft'
  status: 'open' | 'later' | 'done' | 'dropped'
  later_until?: string | null
  source?: string
  waiting_on?: string
  created?: string
  by?: string
  changed?: string
  note?: string
  /** Further email threads the task covers (ledger.py task-merge). */
  also?: string[]
  /** What exactly to do and the context, a few lines (kb-kriss desk/tasks.md rule 3). */
  details?: string
}

export type TaskChoice = { verb: 'done' | 'later' | 'drop' | 'ok'; date?: string; rec?: string }

/** One proposed line of a bilagsmottak voucher (livid-kb tools/bilag_proposals.py). */
export type BilagLine = {
  account?: string
  vat?: string
  amount?: number | string
  department?: string
  project?: string
  description?: string
}

/** A voucher proposal or question in livid-kb data/bookkeeping/<entity>/proposals.json. */
export type Bilag = {
  entity: string
  voucher_id: string
  short?: string
  link?: string
  /** proposed (night run, nothing entered) · coded (entered by a Mac session) · question */
  status: 'proposed' | 'coded' | 'question'
  supplier?: string
  invoice_no?: string
  invoice_date?: string
  amount?: number | string
  currency?: string
  voucher_type?: string
  process?: string
  bucket?: string
  rule_file?: string
  rule_status?: string
  flags?: string
  lines?: BilagLine[]
  /** lines written as one line of text instead of a list (shown as written) */
  lines_text?: string
  header_fixes?: string
  accrual?: string
  supplier_card_change?: string
  question?: string
  checker?: string
  conf: 'H' | 'M' | 'L'
  /** one plain sentence: what the voucher is and where it goes, or every ask and the lean; shown first (CFO 2026-12-09) */
  reason?: string
  grounds?: string
  why?: string
  note?: string
  updated?: string
}

export type Proposals = {
  entity: string
  name?: string
  generated?: string
  counts?: { proposed?: number; question?: number; approved_waiting_entry?: number }
  items: Bilag[]
}

/** Kriss's answer on a voucher: approve, feedback on a proposal, answer to a question, or later. */
export type BilagChoice = { verb: 'ok' | 'feedback' | 'answer' | 'later'; text?: string; conf?: string; amount?: string }

export type DeskUi = {
  /** today | week | emails | tasks | bookkeeping */
  section: string
  /** The Tasks tab's filter: overdue | today | week | later | nodate | all */
  taskFilter: string
  /** Task choices not yet sent. */
  staged: Record<string, TaskChoice>
  /** Task choices sent, as the words that went. */
  sent: Record<string, string>
  /** Today shows every row, not only the first 10. */
  todayAll?: boolean
  /** The Tasks tab's area filter: 'all' or an area id. */
  taskArea?: string
  /** Task cards unfolded to show their details. */
  openTasks?: string[]
  /** Bookkeeping answers not yet sent, by "<entity>:<voucher id>". */
  bilag?: Record<string, BilagChoice>
  /** Bookkeeping answers sent, as the words that went. */
  bilagSent?: Record<string, string>
  /** Vouchers whose feedback or answer box is showing. */
  bilagBox?: string[]
  /** Vouchers whose Sources (grounds, checker, rule) are unfolded. */
  bilagSrc?: string[]
  /** The Bookkeeping tab's entity filter: all | jeans | retail. */
  bilagEntity?: string
}

export type Verb = 'ok' | 'later' | 'keep' | 'done' | 'send' | 'more' | 'reopen'

export type Decision = {
  verb: Verb
  date?: string
  draft?: string
  /** The Desk reply's id (Reply.id) a send is for. */
  reply?: string
  /** The reply is one Kriss sends himself (Reply.level "draft"): it goes to Gmail as his draft, unsent. */
  own?: boolean
  /** The draft as Kriss edited it in the pane, sent in place of the stored draft. */
  text?: string
}

export type PaneUi = {
  /** The brief the choices below belong to; another brief starts them over. */
  briefId: string
  /** Rows whose email is unfolded. */
  open: string[]
  /** Groups folded away. */
  folded: string[]
  /** Rows ticked for a bulk approve. */
  selected: string[]
  /** Rows whose feedback box is showing. */
  feedbackOpen: string[]
  /** Kriss's feedback per row, his own words. */
  notes: Record<string, string>
  /** Choices not yet sent to the chat. */
  staged: Record<string, Decision>
  /** Choices already sent, as the words that went. */
  sent: Record<string, string>
  /** "Archive the rest" chosen, with the rest rows kept out of it. */
  restAll: boolean
  restKeep: string[]
  /** Full window: the category tab showing ("all", an area, "hr", "lists"). */
  tab: string
  /** Full window: the item whose email shows on the right. */
  focus: string
  /** The what-to-do filter: 'all' or one of NEEDS. */
  need: string
  /** Draft text Kriss is editing, by "<item key>:<draft id>", kept as he types. */
  edits?: Record<string, string>
}

declare module 'claude-code' {
  interface PluginState {
    'email-brief': {
      ui: Shaped<PaneUi>
      tick: number
      bound: string[]
      desk: Shaped<DeskUi>
    }
  }
}
