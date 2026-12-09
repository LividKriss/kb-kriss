import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderInput } from 'claude-code'

import type {
  Bilag,
  BilagChoice,
  Block,
  Brief,
  CalEvent,
  Decision,
  DeskUi,
  Draft,
  Fresh,
  Item,
  Msg,
  PaneUi,
  Proposals,
  Row,
  Task,
  TaskChoice,
  ThreadContent,
  Verb,
} from '../types'

// The Email brief pane. It reads the file kb-kriss/scripts/email/brief_pane.py
// writes and nothing else, and its one way out is a message of decisions sent
// into this chat (or put in the message box), which the brief chat carries out
// as if Kriss had typed it. It never touches Gmail, the KB or any script.
//
// The message holds fixed verbs, item numbers, thread and draft ids, and
// Kriss's own feedback words: never a subject, sender or body, which are
// email text and so untrusted.

const PATH = '/Users/kristoffer/Library/Application Support/kb-kriss/cache/brief/brief.json'
const PANE = 'email-brief'
const TITLE = 'Email brief'
const WRITER = /brief_pane\.py\s+(write|preview)|email\/bp\s+(write|preview)/

const fresh = (briefId: string): PaneUi => ({
  briefId,
  open: [],
  folded: ['stale', 'kb'],
  selected: [],
  feedbackOpen: [],
  notes: {},
  staged: {},
  sent: {},
  restAll: false,
  restKeep: [],
  tab: 'all',
  focus: '',
  need: 'all',
})

// Change the tag when PaneUi's fields change: an older value is then declined.
const uiAtom = atom({ plugin: 'email-brief', key: 'ui' } as const, fresh(''), {
  shape: 'ui-4',
})
const tick = atom({ plugin: 'email-brief', key: 'tick' } as const, 0)
// The briefs whose file was written by a command in this session: only there
// can choices be sent, so a pane opened in another chat is view-only.
const bound = atom({ plugin: 'email-brief', key: 'bound' } as const, [])

const GROUPS: { block: Block; title: string }[] = [
  { block: 'high', title: 'High — done on your ok' },
  { block: 'medium', title: 'Medium — recommended' },
  { block: 'low', title: 'Low — your decision' },
  { block: 'payments', title: 'Payments' },
  { block: 'waiting', title: 'Waiting' },
  { block: 'invoices', title: 'Invoices that need you' },
  { block: 'stale', title: 'Drafts going stale' },
  { block: 'kb', title: 'KB — needs your yes' },
  { block: 'new', title: 'New since the last build — not prepared yet' },
]

// The category tabs of the full window (brief_pane.py AREAS). The list is a
// proposal still: an area the pane does not know shows under Unsorted.
const AREAS: { id: string; tab: string; title: string }[] = [
  { id: 'production', tab: 'Production', title: 'Production & sourcing' },
  { id: 'logistics', tab: 'Logistics', title: 'Logistics & customs' },
  { id: 'wholesale', tab: 'Wholesale', title: 'Wholesale & B2B' },
  { id: 'stores', tab: 'Stores', title: 'Stores & retail' },
  { id: 'internal', tab: 'Internal', title: 'Internal team' },
  { id: 'finance', tab: 'Finance', title: 'Finance & admin' },
  { id: 'authorities', tab: 'Authorities', title: 'Authorities & advisors' },
  { id: 'systems', tab: 'Systems', title: 'Systems' },
  { id: 'other', tab: 'Unsorted', title: 'Unsorted' },
  { id: 'hr', tab: 'HR', title: 'HR — content not shown' },
]
const AREA_IDS = new Set(AREAS.map(a => a.id))

// What Kriss has to do with an item (brief_pane.py NEEDS): the full window's second filter.
const NEEDS: { id: string; label: string; empty: string }[] = [
  { id: 'reply', label: 'Reply', empty: 'Nothing waits for your answer here.' },
  { id: 'todo', label: 'To do', empty: 'Nothing to do outside email here.' },
  { id: 'followup', label: 'Follow up', empty: 'You are waiting on no one here.' },
  { id: 'close', label: 'Close', empty: 'Nothing to close here.' },
]
const needLabel = (it: Item) => NEEDS.find(x => x.id === it.need)?.label
const lastLine = (it: Item) =>
  it.last_by === 'me'
    ? `You wrote last${it.last_at ? ` · ${it.last_at}` : ''}`
    : it.last_by === 'them'
      ? `They wrote${it.last_at ? ` · ${it.last_at}` : ''}`
      : ''
const areaOf = (it: Item) =>
  it.hr || it.who === 'HR matter' ? 'hr' : it.area && AREA_IDS.has(it.area) ? it.area : 'other'

// Below this width the full window draws the one-column list.
const TWO_COLUMNS = 100

const CONF = {
  H: { word: 'HIGH', color: 'success' },
  M: { word: 'MEDIUM', color: 'warning' },
  L: { word: 'LOW', color: 'error' },
} as const
// The Desk view has its own lower-case CONF; the Bookkeeping tab uses this one.
const CONF_UP: Record<string, { word: string; color: string }> = CONF

// ---------- dates ----------

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const ddmm = (d: Date) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const plus = (d: Date, days: number) => {
  const x = new Date(d)
  x.setDate(x.getDate() + days)
  return x
}
const workday = (d: Date) => {
  let x = new Date(d)
  while (x.getDay() === 0 || x.getDay() === 6) x = plus(x, 1)
  return x
}

export const laterOptions = (today: Date) => {
  const nextMonday = plus(today, ((8 - today.getDay()) % 7) || 7)
  const picks: [string, Date][] = [
    ['Tomorrow', workday(plus(today, 1))],
    ['Monday', nextMonday],
    ['In a week', workday(plus(today, 7))],
    ['In two weeks', workday(plus(today, 14))],
    ['In a month', workday(plus(today, 30))],
  ]
  const seen = new Set<string>()
  return picks
    .filter(([, d]) => !seen.has(ddmm(d)) && seen.add(ddmm(d)) !== undefined)
    .map(([word, d]) => ({
      value: ddmm(d),
      label: `${word} · ${DAY[d.getDay()]} ${ddmm(d)}`,
    }))
}

// ---------- the brief file ----------

type Loaded = { brief: Brief | null; problem?: string }
let cache: { mtime: number; loaded: Loaded } | null = null

const load = async ($: EngineInterface): Promise<Loaded> => {
  try {
    const st = await $.fs.stat(PATH)
    if (cache && cache.mtime === st.mtimeMs) return cache.loaded
    const text = (await $.fs.read(PATH)) as string
    const brief = JSON.parse(text) as Brief
    const loaded: Loaded = { brief }
    cache = { mtime: st.mtimeMs, loaded }
    return loaded
  } catch {
    cache = null
    return {
      brief: null,
      problem:
        'No brief yet. The morning brief writes it; to try the pane now, ask Claude to run scripts/email/bp preview in kb-kriss.',
    }
  }
}

// ---------- the Desk: tasks and calendar (kb-kriss desk/desk.md) ----------

const TASKS_PATH = '/Users/kristoffer/kb-kriss/data/tasks.jsonl'
const freshDesk = (): DeskUi => ({ section: 'today', taskFilter: 'overdue', staged: {}, sent: {} })
// Not tied to a brief: task choices survive a new brief.
const deskAtom = atom({ plugin: 'email-brief', key: 'desk' } as const, freshDesk(), { shape: 'desk-1' })

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** Every line is a whole task; the latest `changed` wins (merge=union keeps no order). */
export const foldTasks = (text: string): Task[] => {
  const rows: [Task, number][] = []
  text.split('\n').forEach((line, i) => {
    const t = line.trim()
    if (!t) return
    try {
      const r = JSON.parse(t) as Task
      if (r && typeof r.id === 'string') rows.push([r, i])
    } catch {
      // a half-merged line: skip it
    }
  })
  rows.sort((a, b) => cmp(a[0].changed ?? '', b[0].changed ?? '') || a[1] - b[1])
  const by = new Map<string, Task>()
  for (const [r] of rows) by.set(r.id, r)
  return [...by.values()]
}

let taskCache: { mtime: number; tasks: Task[] } | null = null
const loadTasks = async ($: EngineInterface): Promise<{ tasks: Task[]; problem?: string }> => {
  try {
    const st = await $.fs.stat(TASKS_PATH)
    if (taskCache && taskCache.mtime === st.mtimeMs) return { tasks: taskCache.tasks }
    const tasks = foldTasks(String(await $.fs.read(TASKS_PATH)))
    taskCache = { mtime: st.mtimeMs, tasks }
    return { tasks }
  } catch {
    taskCache = null
    return { tasks: [], problem: 'No task list yet (kb-kriss data/tasks.jsonl).' }
  }
}

export const addDays = (isoDay: string, n: number) => iso(plus(new Date(`${isoDay}T12:00:00`), n))
const dayLabel = (isoDay: string) => {
  const d = new Date(`${isoDay}T12:00:00`)
  return `${DAY[d.getDay()]} ${ddmm(d)}`
}

export type TaskBucket = 'overdue' | 'today' | 'week' | 'later' | 'nodate' | 'future'

/** Where an open task shows. A hard date is never hidden by "later" (desk/tasks.md rule 7). */
export const taskBucket = (t: Task, today: string): TaskBucket => {
  const weekEnd = addDays(today, 6)
  const byDue: TaskBucket = !t.due
    ? 'nodate'
    : t.due < today
      ? 'overdue'
      : t.due === today
        ? 'today'
        : t.due <= weekEnd
          ? 'week'
          : 'future'
  if (t.status === 'later' && (t.later_until ?? '') > today) {
    return t.due_kind === 'hard' && byDue !== 'future' && byDue !== 'nodate' ? byDue : 'later'
  }
  return byDue
}

export const openTasks = (tasks: Task[]) => tasks.filter(t => t.status === 'open' || t.status === 'later')

const taskLaterOptions = (today: Date) =>
  laterOptions(today).map(o => {
    const [dd, mm] = o.value.split('.')
    const y = Number(mm) < today.getMonth() + 1 ? today.getFullYear() + 1 : today.getFullYear()
    return { value: `${y}-${mm}-${dd}`, label: o.label }
  })

export const composeTaskMessage = (tasks: Task[], staged: Record<string, TaskChoice>): string => {
  const lines = Object.entries(staged).map(([id, c]) => {
    const title = tasks.find(t => t.id === id)?.title ?? ''
    const verb = c.verb === 'later' ? `later ${id} until ${c.date ?? ''}` : `${c.verb} ${id}`
    return `${verb}${title ? ` · ${title}` : ''}${c.verb === 'ok' && c.rec ? ` → ${c.rec}` : ''}`
  })
  if (lines.length === 0) return ''
  return ['Desk · task choices (Desk session: follow /Users/kristoffer/kb-kriss/docs/desk-session.md; check each row before acting) (kb-kriss desk/tasks.md; ledger.py task-close / task-later):', ...lines].join('\n')
}

// ---------- Bookkeeping: bilagsmottak proposals (livid-kb data/bookkeeping/<entity>/proposals.json) ----------

const BILAG_ENTITIES: { id: string; label: string }[] = [
  { id: 'jeans', label: 'Jeans' },
  { id: 'retail', label: 'Retail' },
]
const proposalsPath = (entity: string) => `/Users/kristoffer/livid-kb/data/bookkeeping/${entity}/proposals.json`
const bilagKey = (b: Bilag) => `${b.entity}:${b.voucher_id}`

// A proposal is written by a chat or the night run, so its fields are not
// always the shape the type says: lines may be one line of text
// ("D6300/0 K6100/ 91541.08 «…»"), an id or amount a number. Make it drawable.
const isBilag = (x: Bilag | null): x is Bilag => x !== null
const normBilag = (x: unknown): Bilag | null => {
  if (!x || typeof x !== 'object') return null
  const b = { ...(x as Record<string, unknown>) }
  const text = (v: unknown) => (v === null || v === undefined ? undefined : typeof v === 'string' ? v : JSON.stringify(v))
  for (const k of ['supplier', 'invoice_no', 'invoice_date', 'currency', 'voucher_type', 'process', 'bucket', 'rule_file', 'rule_status', 'flags', 'header_fixes', 'accrual', 'supplier_card_change', 'question', 'checker', 'reason', 'grounds', 'why', 'note', 'updated', 'link', 'short', 'entity'])
    b[k] = text(b[k])
  b.voucher_id = String(b.voucher_id ?? '')
  if (!['H', 'M', 'L'].includes(String(b.conf))) b.conf = 'L'
  const lines = b.lines
  if (Array.isArray(lines)) b.lines = lines.filter(l => l && typeof l === 'object')
  else {
    b.lines = []
    if (lines !== undefined && lines !== null && String(lines).trim()) b.lines_text = String(lines)
  }
  return b as unknown as Bilag
}

let bilagCache: Record<string, { mtime: number; p: Proposals | null }> = {}
const loadProposals = async ($: EngineInterface): Promise<Proposals[]> => {
  const out: Proposals[] = []
  for (const { id } of BILAG_ENTITIES) {
    try {
      const st = await $.fs.stat(proposalsPath(id))
      let hit = bilagCache[id]
      if (!hit || hit.mtime !== st.mtimeMs) {
        const raw = JSON.parse(String(await $.fs.read(proposalsPath(id)))) as Partial<Proposals>
        const ok = raw && raw.entity === id && Array.isArray(raw.items)
        hit = { mtime: st.mtimeMs, p: ok ? { ...(raw as Proposals), items: raw.items!.map(normBilag).filter(isBilag) } : null }
        bilagCache[id] = hit
      }
      if (hit.p) out.push(hit.p)
    } catch {
      delete bilagCache[id]
    }
  }
  return out
}

/** 1234.5 -> "1 234,50" (Norwegian style). */
export const kroner = (x: unknown): string => {
  const n = typeof x === 'number' ? x : Number(String(x ?? '').replace(/\s/g, '').replace(',', '.'))
  if (!Number.isFinite(n)) return String(x ?? '')
  const [int, dec] = Math.abs(n).toFixed(2).split('.')
  return `${n < 0 ? '−' : ''}${int!.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')},${dec}`
}

/** The message the Bookkeeping tab sends: fixed verbs, entity, voucher ids, Kriss's own words. */
export const composeBilagMessage = (staged: Record<string, BilagChoice>): string => {
  const lines = Object.entries(staged).map(([k, c]) => {
    const [entity, id] = k.split(':')
    const tag = c.conf || c.amount ? ` (${[c.conf, c.amount].filter(Boolean).join(' · ')})` : ''
    const words = (c.text ?? '').replace(/\s+/g, ' ').trim()
    return c.verb === 'ok'
      ? `bilag ok ${entity} ${id}${tag}`
      : c.verb === 'later'
        ? `bilag later ${entity} ${id}${tag}`
        : `bilag ${c.verb} ${entity} ${id}${tag}: ${words}`
  })
  if (lines.length === 0) return ''
  return [
    'Desk · bookkeeping answers (Desk session: follow /Users/kristoffer/kb-kriss/docs/desk-session.md; check each row before acting) (livid-kb .claude/skills/bilagsmottak/workflow.md → CFO answers on proposals; record each with python3 /Users/kristoffer/livid-kb/tools/bilag_proposals.py mark and in the decision ledger):',
    ...lines,
  ].join('\n')
}

/** Today shows at most this many rows (kb-kriss desk/desk.md rule 2). */
const TODAY_CAP = 10

const eventDays = (ev: CalEvent): string[] => {
  const first = ev.start.slice(0, 10)
  if (!ev.all_day || !ev.end) return [first]
  const days: string[] = []
  for (let d = first; d < ev.end.slice(0, 10) && days.length < 31; d = addDays(d, 1)) days.push(d)
  return days.length ? days : [first]
}
const eventTime = (ev: CalEvent) =>
  ev.all_day ? 'all day' : `${ev.start.slice(11, 16)}${ev.end ? `–${ev.end.slice(11, 16)}` : ''}`

// ---------- keys and the message ----------

const itemKey = (n: number) => `i${n}`
const CONF_NAME: Record<string, string> = { H: 'High', M: 'Medium', L: 'Low' }

/** Cut text to about `max` characters at a word, with an ellipsis. */
export const clip = (text: string, max: number) => {
  const t = text.replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max - 1)
  const at = cut.lastIndexOf(' ')
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[,;:.\s]+$/, '')}…`
}

/**
 * A reason as a person would say it in chat: the first part only (before " | " or "; "),
 * without parentheses and file names, at most `max` characters. The full text stays under Sources.
 */
export const plain = (text: string | undefined, max = 110) => {
  if (!text) return ''
  const first = text.split(/\s\|\s|;\s/)[0] ?? text
  const t = first
    .replace(/\([^)]*\)/g, '')
    .replace(/\b[\w./-]+\.md\b/g, '')
    .replace(/\s+([,.:])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return clip(t || first, max)
}

/** The action button's words: the build's `act`, else the part of `rec` before ":" when short, else by need. */
export const actLabel = (it: Pick<Item, 'act' | 'rec' | 'need'>) => {
  if (it.act?.trim()) return clip(it.act.trim(), 28)
  const head = (it.rec ?? '').split(':')[0]?.trim() ?? ''
  if (/^close$/i.test(head)) return 'Close thread'
  if (head && head.length <= 22 && head !== it.rec?.trim()) return head[0]!.toUpperCase() + head.slice(1)
  if (it.need === 'close') return 'Close thread'
  return 'Do this'
}
const rowKey = (kind: string, row: Row) => `${kind}:${row.thread ?? row.n ?? ''}`
const ref = (t?: string, draft?: string, reply?: string) =>
  t ? ` [${t}${draft ? ` · draft ${draft}` : ''}${reply ? ` · reply ${reply}` : ''}]` : ''

const ROW_NAME: Record<string, string> = {
  s: 'still open',
  f: 'FYI',
  r: 'rest',
  c: 'closed',
}

const phrase = (verb: Verb, label: string, d: Decision) => {
  switch (verb) {
    case 'ok':
      return `ok ${label}`
    case 'later':
      return `${label} later ${d.date ?? ''}`.trim()
    case 'keep':
      return `keep ${label}`
    case 'done':
      return `done ${label}`
    case 'send':
      if (d.own) return d.text ? `put email ${label} in Gmail as my draft, with my edits` : `put email ${label} in Gmail as my draft`
      return d.text ? `send email ${label} with my edits` : `send email ${label}`
    case 'more':
      return `more on ${label}`
    case 'reopen':
      return `reopen ${label}`
  }
}

type Target = { label: string; thread?: string; order: number; reply?: string }

const targets = (brief: Brief): Map<string, Target> => {
  const map = new Map<string, Target>()
  for (const it of brief.items ?? []) {
    map.set(itemKey(it.n), { label: String(it.n), thread: it.thread, order: it.n, reply: it.reply?.id })
  }
  const add = (kind: string, rows: Row[] | undefined, base: number) =>
    (rows ?? []).forEach((row, i) =>
      map.set(rowKey(kind, row), {
        label: row.n !== undefined ? String(row.n) : `(${ROW_NAME[kind]})`,
        thread: row.thread,
        order: row.n ?? base + i,
      }),
    )
  add('c', brief.closed, 1000)
  add('s', brief.still_open, 2000)
  add('f', brief.fyi, 3000)
  add('r', brief.rest, 4000)
  return map
}

/** The lines the pane sends, one per choice, in item order. */
export const composeLines = (brief: Brief, ui: PaneUi): Map<string, string> => {
  const map = targets(brief)
  const lines = new Map<string, string>()
  const keys = new Set([...Object.keys(ui.staged), ...Object.keys(ui.notes)])
  const ordered = [...keys]
    .filter(k => map.has(k))
    .sort((a, b) => (map.get(a)?.order ?? 0) - (map.get(b)?.order ?? 0))
  for (const k of ordered) {
    const t = map.get(k)!
    const parts: string[] = []
    const staged = ui.staged[k]
    // A send chosen for a reply the Desk has since rewritten is not sent: the card says so.
    const d = staged?.verb === 'send' && staged.reply !== undefined && staged.reply !== t.reply ? undefined : staged
    if (d !== undefined) {
      parts.push(phrase(d.verb, t.label, d) + ref(t.thread, d.draft, d.reply))
      if (d.verb === 'send' && d.text) {
        parts.push(`--- ${t.label}: my edited draft, send exactly this ---\n${d.text.trim()}\n--- end of ${t.label} ---`)
      }
    }
    const note = ui.notes[k]?.trim()
    if (note) {
      parts.push(`${t.label} feedback: ${note.replace(/\s+/g, ' ')}${d ? '' : ref(t.thread)}`)
    }
    if (parts.length > 0) lines.set(k, parts.join('\n'))
  }
  if (ui.restAll) {
    const kept = ui.restKeep.map(k => map.get(k)?.thread).filter(Boolean)
    lines.set(
      'rest:all',
      kept.length ? `ok rest except ${kept.map(t => `[${t}]`).join(', ')}` : 'ok rest',
    )
  }
  return lines
}

export const composeMessage = (brief: Brief, ui: PaneUi): string => {
  const lines = [...composeLines(brief, ui).values()].filter(Boolean)
  if (lines.length === 0) return ''
  return [
    `Email brief pane · ${brief.brief_id} (run ${brief.run_id}) (Desk session: follow /Users/kristoffer/kb-kriss/docs/desk-session.md; check each row before acting). My decisions (thread ids in brackets):`,
    ...lines,
  ].join('\n')
}

// ---------- Desk: refresh and build from the Desk (docs/desk-session.md) ----------

const REFRESH_TEXT =
  'Desk · refresh (Desk session: follow /Users/kristoffer/kb-kriss/docs/desk-session.md): run scripts/email/bp refresh in /Users/kristoffer/kb-kriss and tell me in one line what changed.'
const BUILD_TEXT =
  'Desk · build now: follow /Users/kristoffer/kb-kriss/docs/desk-build-run.md in this chat (a full Desk build), then tell me in one line that the Desk is ready.'

const askChat = async ($: EngineInterface, text: string, consent: string) => {
  try {
    await $.prompt.submit({ text, asUser: true, consent })
  } catch {
    await $.prompt.fill({ text, mode: 'replace' })
  }
}

/** "2026-12-08T13:15:02+01:00" -> "13:15" today, "07.12 13:15" another day. */
export const hhmm = (at: string, today: string): string => {
  if (!at) return '—'
  const t = at.slice(11, 16)
  return at.slice(0, 10) === today ? t : `${at.slice(8, 10)}.${at.slice(5, 7)} ${t}`
}

// ---------- the hooks ----------

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'email-brief',
      description: 'Open the Email brief pane beside this chat',
    })
    await $.command.register({ name: 'desk', description: 'Open the Desk: today, this week, emails and tasks' })
    return next(e)
  })

  on('command.run', { command: 'desk' }, async $ => {
    cache = null
    taskCache = null
    bilagCache = {}
    // The Desk acts in the chat where Kriss opened it (desk.md rule 7; Kriss, 2026-12-08).
    const { brief } = await load($)
    const id = brief?.brief_id
    if (id) await update($, bound, list => (list.includes(id) ? list : [...list, id].slice(-10)))
    await update($, tick, n => n + 1)
    await $.ui.open({ id: PANE, title: 'Desk', placement: 'full', focus: true })
    return { text: 'Desk opened in the full window (Escape returns to the chat).' }
  })

  on('command.run', { command: 'email-brief' }, async $ => {
    cache = null
    await update($, tick, n => n + 1)
    await $.ui.open({ id: PANE, title: TITLE, placement: 'full', focus: true })
    return { text: 'Email brief opened in the full window (Escape returns to the chat).' }
  })

  // The brief chat writes the file with scripts/email/bp write: open the pane then.
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const ran = await next(e)
    const command = 'command' in e ? String(e.command) : ''
    if (WRITER.test(command)) {
      cache = null
      const { brief } = await load($)
      if (brief?.brief_id) {
        const id = brief.brief_id
        await update($, bound, list => (list.includes(id) ? list : [...list, id].slice(-10)))
      }
      await update($, tick, n => n + 1)
      // The morning brief: open the Desk itself (full window), as /desk does.
      void $.ui.open({ id: PANE, title: 'Desk', placement: 'full' })
    }
    return ran
  }).catch(($, e, next) => next(e))

  // The arrow keys move the focus ring between the email cards (each card is
  // one button): the card the ring lands on opens on the right.
  on('ui.focus', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    const r = await next(e)
    const el = e.element ?? ''
    if (e.origin.kind === 'person' && /^focus-i\d+$/.test(el)) {
      const k = el.slice('focus-'.length)
      const { brief } = await load($)
      const id = brief ? brief.brief_id ?? brief.run_id : ''
      await update($, uiAtom, u => {
        const base = u.briefId === id ? u : fresh(id)
        return base.focus === k ? base : { ...base, focus: k }
      })
    }
    return r
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    try {
      return await drawPane($, e)
    } catch (err) {
      // Never a blank pane: say what broke, so the chat can fix it.
      const { Box, Text } = $.ui.resolve(e)
      return (
        <Box flexDirection="column" paddingX={1}>
          <Text color="error" wrap="wrap">
            The Desk could not draw: {err instanceof Error ? err.message : String(err)}
          </Text>
          <Text dimColor wrap="wrap">
            Nothing was sent or changed. Tell Claude in this chat ("the Desk could not draw") and it will fix the file or the Desk.
          </Text>
        </Box>
      )
    }
  })
}

const drawPane = async ($: EngineInterface, e: RenderInput<'Pane'>) => {
  {
    const { Box, Text, Button, Link, Input, Select } = $.ui.resolve(e)
    await read($, tick)
    const { brief, problem } = await load($)
    const isFull = e.props.placement === 'full' && e.props.bodyColumns >= TWO_COLUMNS

    // ---------- the Desk (full window): Today, This week, Emails, Tasks ----------

    const deskView = async (emailView: unknown, b: Brief | null) => {
      const { tasks, problem: taskProblem } = await loadTasks($)
      const desk = await read($, deskAtom)
      const changeDesk = (fn: (d: DeskUi) => DeskUi) => update($, deskAtom, fn)
      const nowD = new Date()
      const today = iso(nowD)
      const open = openTasks(tasks)
      const bucket = (t: Task) => taskBucket(t, today)
      const inB = (k: TaskBucket) => open.filter(t => bucket(t) === k)
      const byDue = (l: Task[]) =>
        [...l].sort((x, y) => cmp(x.due ?? '9999', y.due ?? '9999') || Number(y.due_kind === 'hard') - Number(x.due_kind === 'hard'))
      const overdue = byDue(inB('overdue'))
      const dueToday = byDue(inB('today'))
      const dueWeek = byDue(inB('week'))
      const cal = b?.calendar
      const events = cal?.events ?? []
      const onDay = (d: string) =>
        events
          .filter(ev => eventDays(ev).includes(d))
          .sort((x, y) => Number(y.all_day === true) - Number(x.all_day === true) || cmp(x.start, y.start))
      const items = b?.items ?? []
      const bid = b ? b.brief_id ?? b.run_id : ''
      const toAnswer = items.filter(it => it.need === 'reply' || (!it.need && it.block !== 'payments')).length
      const taskLater = taskLaterOptions(nowD)
      const recs = b?.task_recs ?? {}
      const CONF: Record<string, string> = { high: 'success', medium: 'warning', low: 'error' }

      const pill = (key: string, text: string, color: string) => (
        <Box key={key} backgroundColor={color} paddingX={1}>
          <Text color="inverseText" bold>
            {text}
          </Text>
        </Box>
      )
      const toggleTask = (id: string) =>
        changeDesk(d => {
          const list = d.openTasks ?? []
          return { ...d, openTasks: list.includes(id) ? list.filter(x => x !== id) : [...list, id] }
        })
      const stageTask = (id: string, c: TaskChoice | undefined) =>
        changeDesk(d => {
          const staged = { ...d.staged }
          if (c === undefined) delete staged[id]
          else staged[id] = c
          return { ...d, staged }
        })
      const srcLink = (t: Task) => {
        const [kind, ...rest] = (t.source ?? '').split(':')
        const ref = rest.join(':')
        return kind === 'email' && ref ? (
          <Link key={`ts-${t.id}`} href={`https://mail.google.com/mail/u/0/#all/${ref}`} label="Open email ↗" />
        ) : kind ? (
          <Text key={`ts-${t.id}`} dimColor>
            from {kind === 'tf' ? 'Threadflow' : kind === 'chat' ? `chat ${ref}` : kind}
          </Text>
        ) : null
      }
      const late = (t: Task) => {
        if (!t.due || t.due >= today) return ''
        const days = Math.round((new Date(`${today}T12:00:00`).getTime() - new Date(`${t.due}T12:00:00`).getTime()) / 86400000)
        return ` · ${days} day${days === 1 ? '' : 's'} late`
      }
      const taskCard = (t: Task) => {
        const isOpenT = (desk.openTasks ?? []).includes(t.id)
        const c = desk.staged[t.id]
        const sentWords = desk.sent[t.id]
        const bk = bucket(t)
        const color = bk === 'overdue' ? 'error' : bk === 'today' ? 'warning' : undefined
        return (
          <Box key={`task-${t.id}`} flexDirection="column" borderStyle="round" borderColor={c ? 'success' : color} borderDimColor={!c && !color} paddingX={1}>
            <Box flexDirection="row" gap={1} alignItems="center" flexWrap="wrap">
              {bk === 'overdue' ? pill(`tb-${t.id}`, 'OVERDUE', 'error') : bk === 'today' ? pill(`tb-${t.id}`, 'TODAY', 'warning') : null}
              {t.due_kind === 'hard' ? <Text color="error">⚑</Text> : null}
              <Button key={`tt-${t.id}`} plain onPress={() => toggleTask(t.id)}>
                <Text dimColor>{isOpenT ? '▾ ' : '▸ '}</Text>
                <Text bold>{t.title}</Text>
              </Button>
            </Box>
            <Text dimColor wrap="wrap">
              {t.due ? `due ${dayLabel(t.due)}${t.due_kind === 'hard' ? ' (fixed)' : ''}${late(t)}` : 'no date'}
              {t.status === 'later' && t.later_until ? ` · later until ${dayLabel(t.later_until)}` : ''}
              {t.area ? ` · ${AREAS.find(a => a.id === t.area)?.tab ?? t.area}` : ''}
              {t.waiting_on ? ` · waiting on ${t.waiting_on}` : ''}
            </Text>
            {t.note && /^new mail/i.test(t.note) ? (
              <Text color="warning" wrap="wrap">
                ✉ {t.note}
              </Text>
            ) : null}
            {isOpenT ? (
              <Box key={`tdet-${t.id}`} flexDirection="column" borderStyle="single" borderDimColor paddingX={1}>
                {t.details ? <Text wrap="wrap">{t.details}</Text> : <Text dimColor>No details written for this task yet.</Text>}
                {t.note && !/^new mail/i.test(t.note) ? (
                  <Text dimColor wrap="wrap">
                    Note: {t.note}
                  </Text>
                ) : null}
                <Text dimColor wrap="wrap">
                  {t.created ? `Added ${dayLabel(t.created.slice(0, 10))}` : ''}
                  {t.by ? ` by ${t.by}` : ''}
                  {t.also?.length ? ` · covers ${t.also.length + 1} email threads` : ''}
                </Text>
                {(t.also ?? []).map(th => (
                  <Link key={`tal-${t.id}-${th}`} href={`https://mail.google.com/mail/u/0/#all/${th}`} label="Also: open email ↗" />
                ))}
              </Box>
            ) : null}
            {recs[t.id] ? (
              <Box flexDirection="row" gap={1} alignItems="center" flexWrap="wrap">
                {pill(`tc-${t.id}`, recs[t.id]!.conf.toUpperCase(), CONF[recs[t.id]!.conf] ?? 'warning')}
                <Text wrap="wrap">→ {recs[t.id]!.rec}</Text>
                {recs[t.id]!.grounds ? (
                  <Text dimColor wrap="wrap">
                    ({recs[t.id]!.grounds})
                  </Text>
                ) : null}
              </Box>
            ) : null}
            <Box flexDirection="row" gap={1} alignItems="center" flexWrap="wrap">
              {srcLink(t)}
              {c ? (
                <>
                  <Text color="success" bold>
                    ✓ {c.verb === 'later' ? `later until ${c.date}` : c.verb}
                  </Text>
                  <Button key={`tu-${t.id}`} plain label="undo" onPress={() => stageTask(t.id, undefined)} />
                </>
              ) : sentWords ? (
                <Text dimColor>sent: {sentWords}</Text>
              ) : (
                <>
                  {recs[t.id] ? (
                    <Button key={`tok-${t.id}`} variant="primary" label="OK" onPress={() => stageTask(t.id, { verb: 'ok', rec: recs[t.id]!.rec })} />
                  ) : (
                    <></>
                  )}
                  <Button key={`td-${t.id}`} variant={recs[t.id] ? undefined : 'primary'} label="Done" onPress={() => stageTask(t.id, { verb: 'done' })} />
                  <Select
                    key={`tl-${t.id}`}
                    label="Later"
                    options={taskLater}
                    onSelect={value => stageTask(t.id, { verb: 'later', date: value })}
                  />
                  <Button key={`tx-${t.id}`} plain label="Drop" onPress={() => stageTask(t.id, { verb: 'drop' })} />
                </>
              )}
            </Box>
          </Box>
        )
      }
      const eventRow = (ev: CalEvent, k: string) =>
        ev.busy ? (
          <Text key={k} dimColor>
            {eventTime(ev)} · busy
          </Text>
        ) : (
          <Box key={k} flexDirection="row" gap={1} alignItems="center" flexWrap="wrap">
            <Text bold>{eventTime(ev)}</Text>
            <Text wrap="wrap">{ev.title ?? '(no title)'}</Text>
            {ev.attendees ? <Text dimColor>{ev.attendees} people</Text> : null}
            {ev.needs_answer ? <Text color="warning">invitation not answered</Text> : null}
            {ev.link ? <Link key={`${k}-l`} href={ev.link} label="Open ↗" /> : null}
            {ev.prep ? (
              <Text key={`${k}-p`} dimColor wrap="wrap">
                · prep: {ev.prep}
              </Text>
            ) : null}
          </Box>
        )
      const goEmail = async (it: Item) => {
        await update($, uiAtom, u => ({ ...(u.briefId === bid ? u : fresh(bid)), focus: itemKey(it.n), tab: 'all', need: 'all' }))
        await changeDesk(d => ({ ...d, section: 'emails' }))
      }
      const emailRow = (it: Item, why: string) => (
        <Box key={`te-${it.n}`} flexDirection="row" gap={1} alignItems="center" flexWrap="wrap">
          {pill(`tep-${it.n}`, why, why === 'URGENT' ? 'error' : 'warning')}
          <Button key={`go-${it.n}`} plain onPress={() => goEmail(it)}>
            <Text bold>
              #{it.n} {it.who ?? ''}
            </Text>
          </Button>
          <Text dimColor wrap="truncate-end">
            {it.ask ?? ''}
          </Text>
        </Box>
      )
      const section = (key: string, title: string, children: unknown[]) =>
        children.length === 0 ? null : (
          <Box key={key} flexDirection="column" gap={0}>
            <Text bold>{title}</Text>
            {children as any}
          </Box>
        )

      // --- Today (desk.md rule 2) ---
      const meetingsToday = onDay(today).filter(ev => !ev.all_day)
      const deadlinesToday = onDay(today).filter(ev => ev.all_day && !ev.busy)
      const urgent = items.filter(it => it.urgent)
      const payments = items.filter(it => it.block === 'payments' && !it.urgent)
      const hardOver = overdue.filter(t => t.due_kind === 'hard')
      const softOver = overdue.filter(t => t.due_kind !== 'hard')
      const todayCount = hardOver.length + meetingsToday.length + dueToday.length + deadlinesToday.length + urgent.length + payments.length + softOver.length
      // At most TODAY_CAP rows, taken in the rule's order; "+n more" shows the rest.
      let room = desk.todayAll ? Infinity : TODAY_CAP
      const take = <T,>(l: T[]): T[] => {
        const t = l.slice(0, Math.max(0, room))
        room -= t.length
        return t
      }
      const hardOverT = take(hardOver)
      const meetT = take(meetingsToday)
      const deadT = take(deadlinesToday)
      const dueT = take(dueToday)
      const urgT = take(urgent)
      const payT = take(payments)
      const softT = take(softOver)
      const hidden = todayCount - (hardOverT.length + meetT.length + deadT.length + dueT.length + urgT.length + payT.length + softT.length)
      const todayView = (
        <Box key="today" flexDirection="column" gap={1}>
          {section('t-over', `Overdue (${hardOver.length})`, hardOverT.map(taskCard))}
          {section('t-meet', `Meetings today (${meetingsToday.length})`, meetT.map((ev, i) => eventRow(ev, `mt-${i}`)))}
          {section('t-due', `Due today (${dueToday.length + deadlinesToday.length})`, [
            ...deadT.map((ev, i) => eventRow(ev, `dt-${i}`)),
            ...dueT.map(taskCard),
          ])}
          {section('t-urg', `Urgent emails (${urgent.length})`, urgT.map(it => emailRow(it, 'URGENT')))}
          {section('t-pay', `Payments (${payments.length})`, payT.map(it => emailRow(it, 'PAY')))}
          {section('t-soft', `Past your own date (${softOver.length}): new date or drop?`, softT.map(taskCard))}
          {hidden > 0 ? (
            <Box flexDirection="row" gap={1} alignItems="center">
              <Text dimColor>+{hidden} more</Text>
              <Button key="today-all" plain label="show all" onPress={() => changeDesk(d => ({ ...d, todayAll: true }))} />
            </Box>
          ) : desk.todayAll && todayCount > TODAY_CAP ? (
            <Button key="today-less" plain label={`show the first ${TODAY_CAP}`} onPress={() => changeDesk(d => ({ ...d, todayAll: false }))} />
          ) : null}
          {todayCount === 0 ? <Text dimColor>Nothing is due today.</Text> : null}
          {section('t-kb-digest', `KB written since the last build (${(b?.digest ?? []).length})`, (b?.digest ?? []).map((x, i) => (
            <Text key={`dg-${i}`} dimColor wrap="wrap">· {x}</Text>
          )))}
          {section('t-kb-gaps', `Gaps that forced a Low (${(b?.gaps ?? []).length})`, (b?.gaps ?? []).map((x, i) => (
            <Text key={`gp-${i}`} dimColor wrap="wrap">· {x}</Text>
          )))}
        </Box>
      )

      // --- This week (desk.md rule 4) ---
      const weekDays = Array.from({ length: 7 }, (_, i) => addDays(today, i))
      const weekView = (
        <Box key="week" flexDirection="column" gap={1}>
          {overdue.length > 0 && section('w-over', `Overdue (${overdue.length})`, overdue.map(taskCard))}
          {weekDays.map(d => {
            const evs = onDay(d)
            const due = byDue(open.filter(t => t.due === d && (bucket(t) === 'today' || bucket(t) === 'week')))
            if (evs.length === 0 && due.length === 0) return null
            return section(`w-${d}`, d === today ? `Today · ${dayLabel(d)}` : dayLabel(d), [
              ...evs.map((ev, i) => eventRow(ev, `we-${d}-${i}`)),
              ...due.map(taskCard),
            ])
          })}
          {weekDays.every(d => onDay(d).length === 0) && dueWeek.length === 0 && dueToday.length === 0 && overdue.length === 0 ? (
            <Text dimColor>Nothing on the calendar or due in the next 7 days.</Text>
          ) : null}
        </Box>
      )

      // --- Tasks (desk.md rule 1) ---
      const FILTERS: { id: string; label: string; list: Task[] }[] = [
        { id: 'overdue', label: 'Overdue', list: overdue },
        { id: 'today', label: 'Today', list: dueToday },
        { id: 'week', label: 'This week', list: dueWeek },
        { id: 'later', label: 'Later', list: byDue(open.filter(t => bucket(t) === 'later' || bucket(t) === 'future')) },
        { id: 'nodate', label: 'No date', list: inB('nodate') },
        { id: 'all', label: 'All', list: byDue(open) },
      ]
      const filter = FILTERS.find(f => f.id === desk.taskFilter) ?? FILTERS[0]!
      const areasHere = AREAS.filter(a => filter.list.some(t => t.area === a.id))
      const area = desk.taskArea && desk.taskArea !== 'all' && areasHere.some(a => a.id === desk.taskArea) ? desk.taskArea : 'all'
      const shownTasks = area === 'all' ? filter.list : filter.list.filter(t => t.area === area)
      const areaBar =
        areasHere.length > 1 ? (
          <Box key="task-areas" flexDirection="row" gap={1} flexWrap="wrap">
            {[{ id: 'all', tab: 'All areas' }, ...areasHere].map(a =>
              a.id === area ? (
                <Button key={`ta-${a.id}`} variant="primary" label={a.tab} onPress={() => undefined} />
              ) : (
                <Button key={`ta-${a.id}`} plain label={a.tab} onPress={() => changeDesk(d => ({ ...d, taskArea: a.id }))} />
              ),
            )}
          </Box>
        ) : null
      const tasksView = (
        <Box key="tasks" flexDirection="column" gap={1}>
          <Box flexDirection="row" gap={1} flexWrap="wrap">
            {FILTERS.map(f =>
              f.id === filter.id ? (
                <Button key={`tf-${f.id}`} variant="primary" label={`${f.label} ${f.list.length}`} onPress={() => undefined} />
              ) : (
                <Button key={`tf-${f.id}`} plain label={`${f.label} ${f.list.length}`} onPress={() => changeDesk(d => ({ ...d, taskFilter: f.id }))} />
              ),
            )}
          </Box>
          {areaBar}
          {shownTasks.map(taskCard)}
          {shownTasks.length === 0 ? <Text dimColor>{taskProblem ?? 'Nothing here.'}</Text> : null}
        </Box>
      )

      // --- task choices: sent to whichever chat this is (they name task ids, nothing else) ---
      const taskText = composeTaskMessage(tasks, desk.staged)
      const taskCount = Object.keys(desk.staged).length
      const sendTasks = async () => {
        if (!taskText) return
        const before = desk
        await changeDesk(d => {
          const sent = { ...d.sent }
          for (const [id, c] of Object.entries(d.staged)) sent[id] = c.verb === 'later' ? `later ${c.date}` : c.verb
          return { ...d, staged: {}, sent }
        })
        try {
          await $.prompt.submit({ text: taskText, asUser: true, consent: 'Pressed "Send task choices" on the Desk' })
        } catch {
          await changeDesk(() => before)
        }
      }
      const taskTray =
        taskCount > 0 ? (
          <Box key="task-tray" flexDirection="column" borderStyle="round" borderColor="suggestion" paddingX={1}>
            <Text bold>
              {taskCount} task choice{taskCount === 1 ? '' : 's'} ready
            </Text>
            <Text dimColor mono wrap="wrap">
              {taskText}
            </Text>
            <Box flexDirection="row" gap={1} flexWrap="wrap">
              <Button key="task-send" variant="primary" label={`Hand ${taskCount} to Claude`} onPress={sendTasks} />
              <Button key="task-fill" label="Put in message box" onPress={async () => { await $.prompt.fill({ text: taskText, mode: 'replace' }) }} />
              <Button key="task-clear" plain label="Clear" onPress={() => changeDesk(d => ({ ...d, staged: {} }))} />
            </Box>
          </Box>
        ) : null

      // --- Bookkeeping: bilagsmottak proposals to approve (livid-kb bilagsmottak workflow) ---
      const books = await loadProposals($)
      const bilagStaged = desk.bilag ?? {}
      const bilagSent = desk.bilagSent ?? {}
      const allBilag = books.flatMap(p => p.items)
      const bilagOpen = allBilag.filter(x => !bilagSent[bilagKey(x)])
      const toApprove = bilagOpen.filter(x => x.status !== 'question').length
      const bilagQuestions = bilagOpen.filter(x => x.status === 'question').length
      const stageBilag = (k: string, c: BilagChoice | undefined) =>
        changeDesk(d => {
          const staged = { ...(d.bilag ?? {}) }
          if (c === undefined) delete staged[k]
          else staged[k] = c
          return { ...d, bilag: staged, bilagBox: (d.bilagBox ?? []).filter(x => x !== k) }
        })
      const toggleBox = (k: string) =>
        changeDesk(d => {
          const l = d.bilagBox ?? []
          return { ...d, bilagBox: l.includes(k) ? l.filter(x => x !== k) : [...l, k] }
        })
      const tagOf = (x: Bilag) => ({ conf: x.conf, amount: `${kroner(x.amount)} ${x.currency ?? ''}`.trim() })
      const lineText = (l: NonNullable<Bilag['lines']>[number]) =>
        [
          (l.account ?? '').padEnd(5),
          `mva ${l.vat ?? '–'}`.padEnd(7),
          l.department ? `avd ${l.department}` : '',
          l.project ? `prosj ${l.project}` : '',
          kroner(l.amount).padStart(12),
          l.description ?? '',
        ]
          .filter(Boolean)
          .join('  ')
      const bilagCard = (x: Bilag) => {
        const k = bilagKey(x)
        const c = bilagStaged[k]
        const sentWords = bilagSent[k]
        const boxOpen = (desk.bilagBox ?? []).includes(k)
        const isQ = x.status === 'question'
        const conf: { word: string; color: string } = CONF_UP[x.conf] ?? { word: 'LOW', color: 'error' }
        const draftRule = /draft/i.test(x.rule_status ?? '')
        const srcOpen = (desk.bilagSrc ?? []).includes(k)
        // The checker's note only when it found something to do, said short; the full note is under Sources.
        const checkNote = x.checker && !/no findings|coding correct\.?$/i.test(x.checker) ? plain(x.checker.replace(/^Checker [\d.]+:\s*/, '').replace(/^coding correct;\s*/i, ''), 100) : ''
        // A question with a plain reason shows the reason; the full question folds under Sources.
        const extras: [string, string | undefined][] = [
          ['Question', isQ && x.reason ? x.question : ''],
          ['Header fixes', x.header_fixes],
          ['Accrual', x.accrual && x.accrual !== 'none' ? x.accrual : ''],
          ['Supplier card', x.supplier_card_change],
          ['Flags', x.flags],
          ['Checker', x.checker],
          ['Earlier note', x.note && !isQ ? x.note : ''],
        ]
        return (
          <Box key={`bilag-${k}`} flexDirection="column" borderStyle="round" borderColor={c ? 'success' : conf.color} borderDimColor={!c} paddingX={1}>
            <Box flexDirection="row" gap={1} alignItems="center" flexWrap="wrap">
              {pill(`bc-${k}`, isQ ? 'QUESTION' : conf.word, isQ ? 'error' : conf.color)}
              {x.status === 'coded' ? <Text key={`bent-${k}`} color="suggestion">entered in PowerOffice, waiting for you</Text> : null}
              <Text bold>{x.supplier || '(no supplier)'}</Text>
              <Text>
                {kroner(x.amount)} {x.currency ?? ''}
              </Text>
              <Text dimColor wrap="wrap">
                {x.invoice_no ? `inv ${x.invoice_no}` : ''}
                {x.invoice_date ? ` · ${x.invoice_date}` : ''}
                {x.voucher_type ? ` · ${x.voucher_type}` : ''}
                {` · ${x.entity === 'jeans' ? 'Jeans' : 'Retail'} · ${x.short ?? x.voucher_id.slice(0, 8)}`}
              </Text>
              {x.link ? <Link key={`bl-${k}`} href={x.link} label="PowerOffice ↗" /> : null}
            </Box>
            {x.reason ? (
              <Text key={`breason-${k}`} color={isQ ? 'warning' : undefined} wrap="wrap">
                {isQ ? `? ${x.reason}` : x.reason}
              </Text>
            ) : null}
            {(x.lines ?? []).length > 0 ? (
              <Box key={`blines-${k}`} flexDirection="column" borderStyle="single" borderDimColor paddingX={1}>
                {(x.lines ?? []).map((l, i) => (
                  <Text key={`bline-${k}-${i}`} mono wrap="wrap">
                    {lineText(l)}
                  </Text>
                ))}
              </Box>
            ) : x.lines_text ? (
              <Box key={`blines-${k}`} flexDirection="column" borderStyle="single" borderDimColor paddingX={1}>
                <Text key={`bline-${k}-t`} mono wrap="wrap">
                  {x.lines_text}
                </Text>
              </Box>
            ) : null}
            {isQ && x.question && !x.reason ? (
              <Text color="warning" wrap="wrap">
                ? {x.question}
              </Text>
            ) : null}
            {x.why && !isQ ? (
              <Text color={conf.color} wrap="wrap">
                {`${CONF_NAME[x.conf] ?? 'Low'}, not High: ${plain(x.why, 100)}`}
              </Text>
            ) : null}
            {checkNote ? (
              <Text color="warning" wrap="wrap">
                {`Check: ${checkNote}`}
              </Text>
            ) : null}
            {x.grounds || extras.some(([, v]) => v) ? (
              <Button
                key={`bsrc-${k}`}
                plain
                label={srcOpen ? '▾ Sources' : '▸ Sources'}
                onPress={() =>
                  changeDesk(d => {
                    const l = d.bilagSrc ?? []
                    return { ...d, bilagSrc: l.includes(k) ? l.filter(y => y !== k) : [...l, k] }
                  })
                }
              />
            ) : null}
            {srcOpen ? (
              <Box key={`bsrcs-${k}`} flexDirection="column">
                <Text dimColor wrap="wrap">
                  {x.bucket ? `bucket ${x.bucket}` : ''}
                  {x.rule_file ? ` · rule ${x.rule_file.replace(/^.*\/rules\//, '')}` : ' · no rule'}
                  {draftRule ? ' (draft)' : x.rule_status ? ` (${x.rule_status})` : ''}
                </Text>
                {x.why ? <Text dimColor wrap="wrap">{`Why not High: ${x.why}`}</Text> : null}
                {x.grounds ? <Text dimColor wrap="wrap">{`Grounds: ${x.grounds}`}</Text> : null}
                {extras
                  .filter(([, v]) => v)
                  .map(([label, v]) => (
                    <Text key={`bx-${k}-${label}`} dimColor wrap="wrap">
                      {label}: {v}
                    </Text>
                  ))}
              </Box>
            ) : null}
            <Box flexDirection="row" gap={1} alignItems="center" flexWrap="wrap">
              {c ? (
                <>
                  <Text color="success" bold wrap="wrap">
                    ✓ {c.verb === 'ok' ? 'approve' : c.verb}
                    {c.text ? `: ${c.text}` : ''}
                  </Text>
                  <Button key={`bu-${k}`} plain label="undo" onPress={() => stageBilag(k, undefined)} />
                </>
              ) : sentWords ? (
                <Text dimColor>sent: {sentWords}</Text>
              ) : (
                <>
                  {isQ ? null : (
                    <Button key={`bok-${k}`} variant={x.conf === 'H' ? 'primary' : undefined} label="Approve and post" onPress={() => stageBilag(k, { verb: 'ok', ...tagOf(x) })} />
                  )}
                  <Button key={`bfb-${k}`} variant={isQ ? 'primary' : undefined} label={isQ ? 'Answer' : 'Feedback'} onPress={() => toggleBox(k)} />
                  <Button key={`blt-${k}`} plain label="Later" onPress={() => stageBilag(k, { verb: 'later', ...tagOf(x) })} />
                </>
              )}
            </Box>
            {boxOpen && !c ? (
              <Input
                key={`bin-${k}`}
                label={isQ ? 'Your answer (Claude records it and the next run codes the voucher with it)' : 'What should change? (the voucher goes back to be coded again with your words)'}
                placeholder={isQ ? 'e.g. this is freight on PO-00165, code it like UPS' : 'e.g. department 2 Grünerløkka, not 1'}
                value=""
                rows={2}
                submitLabel={isQ ? 'Add answer' : 'Add feedback'}
                onSubmit={value =>
                  value.trim() ? stageBilag(k, { verb: isQ ? 'answer' : 'feedback', text: value.trim(), ...tagOf(x) }) : toggleBox(k)
                }
              />
            ) : null}
          </Box>
        )
      }
      const bilagEntity = BILAG_ENTITIES.some(x => x.id === desk.bilagEntity) ? desk.bilagEntity! : 'all'
      const shownBooks = books.filter(p => bilagEntity === 'all' || p.entity === bilagEntity)
      const shownBilag = shownBooks.flatMap(p => p.items)
      const highs = shownBilag.filter(x => x.status !== 'question' && x.conf === 'H' && !bilagStaged[bilagKey(x)] && !bilagSent[bilagKey(x)])
      const bilagGroups: { key: string; title: string; list: Bilag[] }[] = [
        { key: 'H', title: 'High — a stable rule names this and the checks agree', list: shownBilag.filter(x => x.status !== 'question' && x.conf === 'H') },
        { key: 'M', title: 'Medium — follows a rule, one test fails (see why)', list: shownBilag.filter(x => x.status !== 'question' && x.conf === 'M') },
        { key: 'L', title: 'Low — judgement call', list: shownBilag.filter(x => x.status !== 'question' && x.conf === 'L') },
        { key: 'Q', title: 'Questions — needs your answer before it can be coded', list: shownBilag.filter(x => x.status === 'question') },
      ]
      const booksView = (
        <Box key="books" flexDirection="column" gap={1}>
          <Box flexDirection="row" gap={1} flexWrap="wrap">
            {[{ id: 'all', label: 'Both' }, ...BILAG_ENTITIES].map(x => {
              const n = books.filter(p => x.id === 'all' || p.entity === x.id).reduce((s, p) => s + p.items.length, 0)
              return x.id === bilagEntity ? (
                <Button key={`be-${x.id}`} variant="primary" label={`${x.label} ${n}`} onPress={() => undefined} />
              ) : (
                <Button key={`be-${x.id}`} plain label={`${x.label} ${n}`} onPress={() => changeDesk(d => ({ ...d, bilagEntity: x.id }))} />
              )
            })}
          </Box>
          {shownBooks.map(p => (
            <Text key={`bs-${p.entity}`} dimColor wrap="wrap">
              {p.name ?? p.entity}: {p.counts?.proposed ?? 0} proposed · {p.counts?.question ?? 0} questions
              {p.counts?.approved_waiting_entry ? ` · ${p.counts.approved_waiting_entry} approved, waiting to be entered and posted` : ''}
              {p.generated ? ` · as of ${p.generated.replace('T', ' ')}` : ''}
            </Text>
          ))}
          {highs.length > 1 ? (
            <Button
              key="bilag-all-high"
              label={`Approve all High (${highs.length})`}
              onPress={() =>
                changeDesk(d => {
                  const staged = { ...(d.bilag ?? {}) }
                  for (const x of highs) staged[bilagKey(x)] = { verb: 'ok', ...tagOf(x) }
                  return { ...d, bilag: staged }
                })
              }
            />
          ) : null}
          {bilagGroups.map(g => section(`bg-${g.key}`, `${g.title} (${g.list.length})`, g.list.map(bilagCard)))}
          {books.length === 0 ? (
            <Text dimColor>No proposals yet. The bilagsmottak night run writes them (livid-kb data/bookkeeping/&lt;entity&gt;/proposals.json).</Text>
          ) : shownBilag.length === 0 ? (
            <Text dimColor>Nothing waits for you here.</Text>
          ) : null}
          <Text dimColor wrap="wrap">
            Approve and post: Claude enters these lines, checks the saved voucher and posts it. Any difference comes back to you.
          </Text>
        </Box>
      )
      const bilagText = composeBilagMessage(bilagStaged)
      const bilagCount = Object.keys(bilagStaged).length
      const sendBilag = async () => {
        if (!bilagText) return
        const before = desk
        await changeDesk(d => {
          const sent = { ...(d.bilagSent ?? {}) }
          for (const [k, c] of Object.entries(d.bilag ?? {})) sent[k] = c.verb === 'ok' ? 'approve' : c.verb
          return { ...d, bilag: {}, bilagSent: sent }
        })
        try {
          await $.prompt.submit({ text: bilagText, asUser: true, consent: 'Pressed "Send bookkeeping answers" on the Desk' })
        } catch {
          await changeDesk(() => before)
        }
      }
      const bilagTray =
        bilagCount > 0 ? (
          <Box key="bilag-tray" flexDirection="column" borderStyle="round" borderColor="suggestion" paddingX={1}>
            <Text bold>
              {bilagCount} bookkeeping answer{bilagCount === 1 ? '' : 's'} ready
            </Text>
            <Text dimColor mono wrap="wrap">
              {bilagText}
            </Text>
            <Box flexDirection="row" gap={1} flexWrap="wrap">
              <Button key="bilag-send" variant="primary" label={`Hand ${bilagCount} to Claude`} onPress={sendBilag} />
              <Button key="bilag-fill" label="Put in message box" onPress={async () => { await $.prompt.fill({ text: bilagText, mode: 'replace' }) }} />
              <Button key="bilag-clear" plain label="Clear" onPress={() => changeDesk(d => ({ ...d, bilag: {} }))} />
            </Box>
          </Box>
        ) : null

      // --- freshness (brief_pane.py freshness; desk.md rule 7) ---
      const freshList: Fresh[] = b?.freshness ?? []

      // --- header and section bar ---
      const invites = events.filter(ev => ev.needs_answer && !ev.busy && (ev.end ?? ev.start).slice(0, 10) >= today).length
      const SECTIONS = [
        { id: 'today', label: `Today ${todayCount}` },
        { id: 'week', label: 'This week' },
        { id: 'emails', label: `Emails ${items.length}` },
        { id: 'tasks', label: `Tasks ${open.length}` },
        { id: 'bookkeeping', label: `Bookkeeping ${toApprove + bilagQuestions}` },
      ]
      const sec = SECTIONS.some(x => x.id === desk.section) ? desk.section : 'today'
      return (
        <Box flexDirection="column" paddingX={1} gap={1}>
          <Box flexDirection="row" justifyContent="space-between" alignItems="center" flexWrap="wrap">
            <Text size="heading" bold>
              Desk · {dayLabel(today)}
            </Text>
            <Box flexDirection="row" gap={1} alignItems="center" flexWrap="wrap">
              {overdue.length > 0 ? pill('c-over', `${overdue.length} overdue`, 'error') : null}
              {dueToday.length > 0 ? pill('c-today', `${dueToday.length} due today`, 'warning') : null}
              {toApprove + bilagQuestions > 0 ? pill('c-bilag', `${toApprove} bilag to approve${bilagQuestions ? ` · ${bilagQuestions} questions` : ''}`, 'suggestion') : null}
              {invites > 0 ? pill('c-inv', `${invites} invitation${invites === 1 ? '' : 's'} to answer`, 'suggestion') : null}
              <Text dimColor>
                {dueWeek.length} this week · {toAnswer} to answer
                {b?.inbox !== undefined ? ` · inbox ${b.inbox}` : ''}
                {cal ? '' : ' · no calendar yet'}
              </Text>
              <Button
                key="desk-reload"
                plain
                label="reload"
                onPress={async () => {
                  cache = null
                  taskCache = null
                  bilagCache = {}
                  await update($, tick, n => n + 1)
                }}
              />
            </Box>
          </Box>
          <Box key="fresh" flexDirection="row" gap={1} flexWrap="wrap" alignItems="center">
            {freshList.length === 0 ? (
              <Text dimColor>No run times yet: the next Desk build or refresh writes them.</Text>
            ) : (
              freshList.map(f => (
                <Text
                  key={`fr-${f.key}`}
                  color={!f.ok ? 'error' : f.late ? 'warning' : undefined}
                  dimColor={f.ok && !f.late}
                >
                  {f.label} {hhmm(f.at, today)}
                  {!f.ok ? ' ✗' : f.late ? ' (late)' : ''} ·
                </Text>
              ))
            )}
            <Button key="desk-refresh" plain label="Refresh" onPress={() => askChat($, REFRESH_TEXT, 'Pressed "Refresh" on the Desk')} />
            <Button key="desk-build" plain label="Build now" onPress={() => askChat($, BUILD_TEXT, 'Pressed "Build now" on the Desk')} />
          </Box>
          {!b ? (
            <Text color="warning" wrap="wrap">
              No Desk file yet. Press Build now (a full build takes a few minutes).
            </Text>
          ) : b.date !== today ? (
            <Text color="error" wrap="wrap">
              This Desk was built on {b.date}. Press Build now before acting on it.
            </Text>
          ) : null}
          <Box key="sections" flexDirection="row" gap={1} flexWrap="wrap">
            {SECTIONS.map(x =>
              x.id === sec ? (
                <Button key={`sec-${x.id}`} variant="primary" label={x.label} onPress={() => undefined} />
              ) : (
                <Button key={`sec-${x.id}`} label={x.label} onPress={() => changeDesk(d => ({ ...d, section: x.id }))} />
              ),
            )}
          </Box>
          {sec !== 'emails' ? taskTray : null}
          {sec !== 'emails' ? bilagTray : null}
          {sec === 'today' ? todayView : sec === 'week' ? weekView : sec === 'tasks' ? tasksView : sec === 'bookkeeping' ? booksView : (emailView as any)}
        </Box>
      )
    }

    if (!brief) {
      if (isFull) {
        return deskView(
          <Text key="no-brief" dimColor>
            {problem ?? ''}
          </Text>,
          null,
        )
      }
      return (
        <Box flexDirection="column" padding={1}>
          <Text bold>Email brief</Text>
          <Text dimColor>{problem ?? ''}</Text>
        </Box>
      )
    }

    const briefId = brief.brief_id ?? brief.run_id
    const stored = await read($, uiAtom)
    const ui = stored.briefId === briefId ? stored : fresh(briefId)
    const change = (fn: (u: PaneUi) => PaneUi) =>
      update($, uiAtom, u => fn(u.briefId === briefId ? u : fresh(briefId)))

    const now = new Date()
    const isStale = brief.date !== iso(now)
    const isBound = (await read($, bound)).includes(briefId)
    // A preview is for practice in any chat: every button works and the
    // choices collect, but nothing can be sent or put in the message box.
    // A real brief acts only in the chat that wrote it.
    const canAct = !isStale && (isBound || brief.preview === true)
    const canSend = !isStale && isBound && !brief.preview
    const later = laterOptions(now)

    const toggle = (list: string[], k: string) =>
      list.includes(k) ? list.filter(x => x !== k) : [...list, k]
    const stage = (k: string, d: Decision | undefined) =>
      change(u => {
        const staged = { ...u.staged }
        if (d === undefined) delete staged[k]
        else staged[k] = d
        return { ...u, staged, selected: u.selected.filter(x => x !== k) }
      })

    const describe = (d: Decision) =>
      d.verb === 'later'
        ? `later ${d.date ?? ''}`
        : d.verb === 'more'
          ? 'more info'
          : d.verb === 'ok'
            ? 'do the proposed action'
            : d.verb === 'send'
              ? d.own
                ? 'put it in Gmail as your draft'
                : d.text
                  ? 'send the email, with your edits'
                  : 'send the email'
              : d.verb === 'keep'
                ? 'keep in inbox'
                : d.verb === 'done'
                  ? 'done, no action'
                  : d.verb

    // --- email content ---

    const message = (m: Msg, i: number, newest = false) => (
      <Box
        key={`m${i}`}
        flexDirection="column"
        marginTop={1}
        borderStyle="round"
        borderColor={newest ? 'suggestion' : undefined}
        borderDimColor={!newest}
        paddingX={1}
      >
        <Box flexDirection="row" gap={1} flexWrap="wrap">
          {newest ? (
            <Text color="suggestion" bold>
              NEWEST
            </Text>
          ) : null}
          <Text bold>{m.from}</Text>
          <Text dimColor>
            {m.date}
            {m.unread ? ' · unread' : ''}
          </Text>
        </Box>
        <Text dimColor wrap="wrap">
          To: {m.to}
          {m.cc ? ` · Cc: ${m.cc}` : ''}
        </Text>
        <Text wrap="wrap">{m.text || '(no text)'}</Text>
        {m.files.length > 0 && (
          <Text dimColor wrap="wrap">
            Attachments: {m.files.join(', ')} (open in Gmail)
          </Text>
        )}
      </Box>
    )

    /** Kriss's edited text for a draft, when it differs from the stored one. */
    const editOf = (k: string, d: Draft) => {
      const t = ui.edits?.[`${k}:${d.id}`] ?? (ui.staged[k]?.draft === d.id ? ui.staged[k]?.text : undefined)
      return t !== undefined && t.trim() !== d.text.trim() ? t : undefined
    }
    const sendDraft = (k: string, d: Draft, value: string) =>
      change(u => {
        const staged = { ...u.staged }
        staged[k] = value.trim() === d.text.trim() ? { verb: 'send', draft: d.id } : { verb: 'send', draft: d.id, text: value }
        return { ...u, staged, edits: { ...(u.edits ?? {}), [`${k}:${d.id}`]: value }, selected: u.selected.filter(x => x !== k) }
      })

    const draft = (k: string, label: string, d: Draft, i: number) => (
      <Box
        key={`d${i}`}
        flexDirection="column"
        marginTop={1}
        borderStyle="round"
        borderColor="suggestion"
        paddingX={1}
      >
        <Text bold>
          Draft reply · to {d.to}
          {d.cc ? ` · cc ${d.cc}` : ''}
        </Text>
        {canAct && d.id !== '' && !d.text.includes('[… cut') ? (
          <Input
            key={`edit-${k}-${i}`}
            label="Edit the draft here (Shift+Enter for a new line), then send it"
            value={editOf(k, d) ?? d.text}
            rows={Math.min(16, Math.max(6, d.text.split('\n').length + 1))}
            submitLabel="Send with my edits"
            onInput={value => change(u => ({ ...u, edits: { ...(u.edits ?? {}), [`${k}:${d.id}`]: value } }))}
            onSubmit={value => sendDraft(k, d, value)}
          />
        ) : (
          <Text wrap="wrap">{d.text || '(empty draft)'}</Text>
        )}
        {d.files.length > 0 && (
          <Text dimColor wrap="wrap">
            Attached: {d.files.join(', ')}
          </Text>
        )}
        {canAct && d.id !== '' && (
          <Box flexDirection="row" gap={1} marginTop={1} flexWrap="wrap">
            <Button
              key={`send-${k}-${i}`}
              variant="primary"
              label={editOf(k, d) !== undefined ? `Send with my edits (#${label})` : `Send this draft (#${label})`}
              onPress={() => sendDraft(k, d, editOf(k, d) ?? d.text)}
            />
            {editOf(k, d) !== undefined ? (
              <Button
                key={`unedit-${k}-${i}`}
                plain
                label="discard my edits"
                onPress={() =>
                  change(u => {
                    const edits = { ...(u.edits ?? {}) }
                    delete edits[`${k}:${d.id}`]
                    const staged = { ...u.staged }
                    if (staged[k]?.text) staged[k] = { verb: 'send', draft: d.id }
                    return { ...u, edits, staged }
                  })
                }
              />
            ) : null}
            {ui.staged[k]?.verb === 'send' && ui.staged[k]?.text ? <Text color="success">✓ your edits will be sent</Text> : null}
            <Text dimColor>Chosen emails go only when you hand your choices to Claude.</Text>
          </Box>
        )}
      </Box>
    )

    const content = (k: string, label: string, c: ThreadContent, withDrafts = true) => {
      if (c.hr) {
        return <Text dimColor>HR matter: the content is not shown here. Open it in Gmail.</Text>
      }
      if (c.error) return <Text color="error">{c.error}</Text>
      const msgs = c.messages ?? []
      return (
        <Box flexDirection="column">
          {c.subject ? <Text bold>Subject: {c.subject}</Text> : null}
          {(c.earlier ?? 0) > 0 && (
            <Text dimColor>{c.earlier} earlier messages are in Gmail.</Text>
          )}
          {msgs.length === 0 && !c.thread?.startsWith('tf:') && (
            <Text dimColor>No messages read for this row.</Text>
          )}
          {msgs.length > 1 ? <Text dimColor>Newest first.</Text> : null}
          {[...msgs].reverse().map((m, i) => message(m, i, i === 0 && msgs.length > 1))}
          {withDrafts && (c.drafts ?? []).map((d, i) => draft(k, label, d, i))}
        </Box>
      )
    }

    const gmail = (c: ThreadContent, k: string) =>
      c.link ? <Link key={`g-${k}`} href={c.link} label="Open in Gmail ↗" /> : null

    const status = (k: string) => {
      const d = ui.staged[k]
      const sent = ui.sent[k]
      const note = ui.notes[k]
      return (
        <Box flexDirection="column">
          {d !== undefined && (
            <Box flexDirection="row" gap={1}>
              <Text color="suggestion" bold>
                Chosen: {describe(d)}
              </Text>
              <Button key={`undo-${k}`} plain label="undo" onPress={() => stage(k, undefined)} />
            </Box>
          )}
          {note ? (
            <Box flexDirection="row" gap={1}>
              <Text color="suggestion" wrap="wrap">
                Feedback: {note}
              </Text>
              <Button
                key={`unnote-${k}`}
                plain
                label="remove"
                onPress={() =>
                  change(u => {
                    const notes = { ...u.notes }
                    delete notes[k]
                    return { ...u, notes }
                  })
                }
              />
            </Box>
          ) : null}
          {sent ? <Text dimColor wrap="wrap">Sent to Claude: {sent}</Text> : null}
        </Box>
      )
    }

    const feedback = (k: string) =>
      ui.feedbackOpen.includes(k) ? (
        <Input
          key={`fb-${k}`}
          label="Feedback on this email (goes to Claude with your decisions)"
          placeholder="e.g. this supplier always gets a nudge after 2 days, not 3"
          value={ui.notes[k] ?? ''}
          rows={3}
          submitLabel="Save feedback"
          onSubmit={value =>
            change(u => ({
              ...u,
              notes: { ...u.notes, [k]: value },
              feedbackOpen: u.feedbackOpen.filter(x => x !== k),
            }))
          }
        />
      ) : null

    const actions = (
      k: string,
      c: ThreadContent,
      opts: { approve: boolean; sendDraft?: boolean; inline?: boolean },
    ) => (
      <Box flexDirection="row" gap={1} flexWrap="wrap" marginTop={1}>
        {!opts.inline && (
          <Button
            key={`open-${k}`}
            label={ui.open.includes(k) ? '▾ Hide email' : `▸ Show email${c.messages?.length ? ` (${c.messages.length})` : ''}`}
            onPress={() => change(u => ({ ...u, open: toggle(u.open, k) }))}
          />
        )}
        {gmail(c, k)}
        {canAct && opts.approve && !opts.sendDraft && (
          <Button
            key={`ok-${k}`}
            variant="primary"
            label="Approve"
            onPress={() => stage(k, { verb: 'ok' })}
          />
        )}
        {canAct && (
          <Select
            key={`later-${k}`}
            label="Later"
            options={later}
            value={ui.staged[k]?.verb === 'later' ? ui.staged[k]?.date : undefined}
            onSelect={value => stage(k, { verb: 'later', date: value })}
          />
        )}
        {canAct && <Button key={`keep-${k}`} label="Keep" onPress={() => stage(k, { verb: 'keep' })} />}
        {canAct && <Button key={`done-${k}`} label="Done" onPress={() => stage(k, { verb: 'done' })} />}
        {canAct && <Button key={`more-${k}`} label="More info" onPress={() => stage(k, { verb: 'more' })} />}
        {canAct && !opts.inline && (
          <Button
            key={`fbt-${k}`}
            label="Feedback"
            onPress={() => change(u => ({ ...u, feedbackOpen: toggle(u.feedbackOpen, k) }))}
          />
        )}
      </Box>
    )

    // --- numbered items ---

    const item = (it: Item) => {
      const k = itemKey(it.n)
      const conf = CONF[it.conf ?? 'L']
      const isSelected = ui.selected.includes(k)
      return (
        <Box
          key={k}
          flexDirection="column"
          borderStyle="round"
          borderColor={ui.staged[k] ? 'suggestion' : ui.sent[k] ? 'inactive' : undefined}
          borderDimColor={!ui.staged[k]}
          paddingX={1}
          marginBottom={1}
        >
          <Box flexDirection="row" gap={1} flexWrap="wrap">
            {canAct && !it.send && (
              <Button
                key={`sel-${k}`}
                plain
                label={isSelected ? '☑' : '☐'}
                onPress={() => change(u => ({ ...u, selected: toggle(u.selected, k) }))}
              />
            )}
            <Text bold>#{it.n}</Text>
            <Text color={conf.color} bold>
              {conf.word}
            </Text>
            {it.urgent ? (
              <Text color="error" bold>
                ⚑ URGENT
              </Text>
            ) : null}
            <Text bold>{it.who ?? ''}</Text>
            {it.thread?.startsWith('tf:') ? <Text dimColor>Threadflow task</Text> : null}
          </Box>
          {it.urgent && it.urgent_why ? (
            <Text color="error" wrap="wrap">
              Urgent: {it.urgent_why}
            </Text>
          ) : null}
          {it.changed ? (
            <Text color="warning" wrap="wrap">
              ⚠ Changed since the recommendation: {it.changed}
            </Text>
          ) : null}
          {it.prepared === false ? (
            <Text dimColor wrap="wrap">
              Not prepared yet: the recommendation is the sort run's first guess; the next build checks it.
            </Text>
          ) : null}
          {it.ask ? <Text wrap="wrap">{it.ask}</Text> : null}
          {it.rec ? (
            <Text wrap="wrap">
              <Text bold>Recommendation: </Text>
              {it.rec}
            </Text>
          ) : null}
          {it.grounds ? <Text dimColor wrap="wrap">Grounds: {it.grounds}</Text> : null}
          {it.why && it.conf !== 'H' ? (
            <Text dimColor wrap="wrap">
              {it.conf === 'L' ? 'KB gap' : 'Why not High'}: {it.why}
            </Text>
          ) : null}
          {it.extra ? <Text wrap="wrap">{it.extra}</Text> : null}
          {status(k)}
          {it.send && canAct ? (
            <Text color="suggestion" wrap="wrap">
              Recommended: send the draft. Show the email, read the draft, then press Send this draft.
            </Text>
          ) : null}
          {actions(k, it, { approve: true, sendDraft: it.send === true })}
          {feedback(k)}
          {ui.open.includes(k) && content(k, String(it.n), it)}
        </Box>
      )
    }

    const group = (block: Block, title: string) => {
      const list = (brief.items ?? []).filter(it => it.block === block)
      if (list.length === 0) return null
      const isFolded = ui.folded.includes(block)
      const open = list.filter(
        it => !it.send && !ui.staged[itemKey(it.n)] && !ui.sent[itemKey(it.n)],
      )
      return (
        <Box key={`g-${block}`} flexDirection="column" marginTop={1}>
          <Box flexDirection="row" gap={1} alignItems="center">
            <Button
              key={`fold-${block}`}
              plain
              label={`${isFolded ? '▸' : '▾'} ${title} (${list.length})`}
              onPress={() => change(u => ({ ...u, folded: toggle(u.folded, block) }))}
            />
            {canAct && open.length > 0 && (
              <Button
                key={`all-${block}`}
                label={`Approve all ${open.length}`}
                onPress={() =>
                  change(u => {
                    const staged = { ...u.staged }
                    for (const it of open) staged[itemKey(it.n)] = { verb: 'ok' }
                    return { ...u, staged }
                  })
                }
              />
            )}
          </Box>
          {!isFolded && list.map(item)}
        </Box>
      )
    }

    // --- unnumbered lists ---

    const row = (kind: 's' | 'f' | 'r' | 'c', r: Row, i: number) => {
      const k = rowKey(kind, r)
      const isKeptFromRest = kind === 'r' && ui.restKeep.includes(k)
      return (
        <Box key={`${k}-${i}`} flexDirection="column" marginBottom={1}>
          <Box flexDirection="row" gap={1} flexWrap="wrap">
            {r.n !== undefined && <Text bold>#{r.n}</Text>}
            <Text bold>{r.who ?? ''}</Text>
            <Text wrap="wrap">{r.what ?? r.text ?? ''}</Text>
            {r.default ? <Text dimColor>default: {r.default}</Text> : null}
          </Box>
          {status(k)}
          <Box flexDirection="row" gap={1} flexWrap="wrap">
            {r.thread && !r.thread.startsWith('tf:') && kind !== 'c' && (
              <Button
                key={`open-${k}`}
                plain
                label={ui.open.includes(k) ? '▾ hide' : '▸ show'}
                onPress={() => change(u => ({ ...u, open: toggle(u.open, k) }))}
              />
            )}
            {gmail(r, k)}
            {canAct && kind === 'c' && (
              <Button key={`reopen-${k}`} label="Reopen" onPress={() => stage(k, { verb: 'reopen' })} />
            )}
            {canAct && kind !== 'c' && kind !== 'r' && (
              <Button key={`done-${k}`} label="Done" onPress={() => stage(k, { verb: 'done' })} />
            )}
            {canAct && kind === 's' && (
              <Select
                key={`later-${k}`}
                label="Later"
                options={later}
                onSelect={value => stage(k, { verb: 'later', date: value })}
              />
            )}
            {canAct && kind === 'r' && ui.restAll && (
              <Button
                key={`keep-${k}`}
                label={isKeptFromRest ? 'Kept out of archive · undo' : 'Keep out of archive'}
                onPress={() => change(u => ({ ...u, restKeep: toggle(u.restKeep, k) }))}
              />
            )}
            {canAct && kind !== 'c' && (
              <Button
                key={`fbt-${k}`}
                plain
                label="feedback"
                onPress={() => change(u => ({ ...u, feedbackOpen: toggle(u.feedbackOpen, k) }))}
              />
            )}
          </Box>
          {feedback(k)}
          {ui.open.includes(k) && content(k, ROW_NAME[kind] ?? '', r)}
        </Box>
      )
    }

    const list = (
      kind: 's' | 'f' | 'r' | 'c',
      title: string,
      rows: Row[] | undefined,
      extra?: unknown,
    ) => {
      if (!rows || rows.length === 0) return null
      const fold = `list-${kind}`
      const isFolded = ui.folded.includes(fold)
      return (
        <Box key={fold} flexDirection="column" marginTop={1}>
          <Box flexDirection="row" gap={1} alignItems="center">
            <Button
              key={`fold-${fold}`}
              plain
              label={`${isFolded ? '▸' : '▾'} ${title} (${rows.length})`}
              onPress={() => change(u => ({ ...u, folded: toggle(u.folded, fold) }))}
            />
            {extra as never}
          </Box>
          {!isFolded && (
            <Box flexDirection="column" paddingLeft={2}>
              {rows.map((r, i) => row(kind, r, i))}
            </Box>
          )}
        </Box>
      )
    }

    // --- header and footer ---

    const lines = composeLines(brief, ui)
    const text = composeMessage(brief, ui)
    const choiceCount = lines.size
    const items = brief.items ?? []
    const counts = GROUPS.map(g => [g.block, items.filter(it => it.block === g.block).length] as const)
      .filter(([, n]) => n > 0)
      .map(([b, n]) => `${b} ${n}`)
      .join(' · ')

    // Marked as sent before the message goes, so a second press while the
    // chat is busy finds nothing left to send; put back if the send fails.
    const send = async () => {
      if (!text) return
      const before = ui
      await change(u => {
        const sent = { ...u.sent }
        for (const [k, words] of lines) sent[k] = words
        return { ...u, sent, staged: {}, notes: {}, selected: [], feedbackOpen: [], restAll: false, restKeep: [] }
      })
      try {
        await $.prompt.submit({
          text,
          asUser: true,
          consent: 'Pressed "Send to Claude" in the Email brief pane',
        })
      } catch {
        await change(() => before)
      }
    }

    const approveSelected = () =>
      change(u => {
        const staged = { ...u.staged }
        for (const k of u.selected) staged[k] = { verb: 'ok' }
        return { ...u, staged, selected: [] }
      })

    const footer = (
      <Box
        key="footer"
        flexDirection="column"
        marginTop={1}
        borderStyle="round"
        borderColor={choiceCount > 0 ? 'suggestion' : undefined}
        borderDimColor={choiceCount === 0}
        paddingX={1}
      >
        {isStale && (
          <Text color="error" wrap="wrap">
            This Desk was built on {brief.date}, not today. Choices can't be sent from an old Desk: press Build now first.
          </Text>
        )}
        {!isStale && !isBound && !brief.preview && (
          <Text color="warning" wrap="wrap">
            View only: type /desk in this chat to act from here (the Desk acts in the chat where it was opened).
          </Text>
        )}
        {brief.preview && (
          <Text color="warning" wrap="wrap">
            Preview built from the thread state, not a brief run. Practice: try Approve, Later, Feedback and the rest; your choices collect here, but nothing is sent from a preview.
          </Text>
        )}
        {ui.selected.length > 0 && canAct && (
          <Button
            key="approve-selected"
            label={`Approve the ${ui.selected.length} ticked`}
            onPress={approveSelected}
          />
        )}
        <Text bold>
          {choiceCount === 0 ? 'No choices yet' : `${choiceCount} choice${choiceCount === 1 ? '' : 's'} ready`}
        </Text>
        {text ? (
          <Text dimColor mono wrap="wrap">
            {text}
          </Text>
        ) : (
          <Text dimColor wrap="wrap">
            Approve, Later, Keep, Done, Send this draft and Feedback collect here. Nothing happens until you send them.
          </Text>
        )}
        {canAct && text !== '' && (
          <Box flexDirection="row" gap={1} marginTop={1} flexWrap="wrap">
            {canSend && (
              <Button key="send-all" variant="primary" label={`Hand ${choiceCount} choice${choiceCount === 1 ? '' : 's'} to Claude`} onPress={send} />
            )}
            {canSend && (
              <Button
                key="fill"
                label="Put in message box"
                onPress={async () => {
                  await $.prompt.fill({ text, mode: 'replace' })
                }}
              />
            )}
            <Button
              key="clear"
              plain
              label="Clear choices"
              onPress={() => change(u => ({ ...u, staged: {}, notes: {}, selected: [], restAll: false, restKeep: [] }))}
            />
          </Box>
        )}
      </Box>
    )

    const written = brief.written_at ? brief.written_at.slice(11, 16) : ''
    const day = new Date(`${brief.date}T12:00:00`)
    const reload = (
      <Button
        key="reload"
        plain
        label="reload"
        onPress={async () => {
          cache = null
          await update($, tick, n => n + 1)
        }}
      />
    )

    // ---------- the full window: category tabs, list left, email right ----------

    if (isFull) {
      const badge = (key: string, text: string, color: string) => (
        <Box key={key} backgroundColor={color} paddingX={1}>
          <Text color="inverseText" bold>
            {text}
          </Text>
        </Box>
      )

      const hasAreas = items.some(it => it.area)
      type Tab = { id: string; label: string; title: string; list: Item[] }
      const tabs: Tab[] = [{ id: 'all', label: 'All', title: 'All emails', list: items }]
      for (const a of AREAS) {
        if (!hasAreas && a.id !== 'hr') continue
        const inArea = items.filter(it => areaOf(it) === a.id)
        if (inArea.length > 0) tabs.push({ id: a.id, label: a.tab, title: a.title, list: inArea })
      }
      const listRows =
        (brief.closed?.length ?? 0) + (brief.still_open?.length ?? 0) + (brief.fyi?.length ?? 0) + (brief.rest?.length ?? 0)
      if (listRows > 0) {
        tabs.push({ id: 'lists', label: `Closed · FYI · Rest ${listRows}`, title: 'Closed, still open, FYI and the rest', list: [] })
      }
      const tab = tabs.find(t => t.id === ui.tab) ?? tabs[0]!

      const byUrgency = (l: Item[]) =>
        [...l].sort((a, b) => Number(b.urgent === true) - Number(a.urgent === true) || a.n - b.n)
      const hasNeeds = items.some(it => it.need)
      const need = hasNeeds ? ui.need : 'all'
      const shown = need === 'all' ? tab.list : tab.list.filter(it => it.need === need)
      const ordered = GROUPS.flatMap(g => byUrgency(shown.filter(it => it.block === g.block)))
      const focused =
        ordered.find(it => itemKey(it.n) === ui.focus) ?? ordered.find(it => it.urgent) ?? ordered[0]

      const focus = async (it: Item, toTab?: string) => {
        await change(u => ({ ...u, focus: itemKey(it.n), tab: toTab ?? u.tab }))
        try {
          await $.ui.scroll({ in: PANE, to: { key: 'detail' }, block: 'nearest' })
        } catch {
          // Scrolling is a nicety: the item is focused either way.
        }
      }

      // --- summary tiles ---

      const urgentItems = byUrgency(items.filter(it => it.urgent))
      const decided = items.filter(it => ui.staged[itemKey(it.n)] || ui.sent[itemKey(it.n)]).length
      const tile = (key: string, n: number, word: string, color: string) =>
        n > 0 ? badge(key, `${n} ${word}`, color) : null
      const tiles = (
        <Box flexDirection="row" gap={1} alignItems="center" flexWrap="wrap">
          {tile('t-urgent', urgentItems.length, 'urgent', 'error')}
          {tile('t-h', items.filter(it => it.conf === 'H').length, 'high', 'success')}
          {tile('t-m', items.filter(it => it.conf === 'M').length, 'medium', 'warning')}
          {tile('t-l', items.filter(it => (it.conf ?? 'L') === 'L').length, 'low', 'inactive')}
          <Text dimColor>
            {decided}/{items.length} decided
            {brief.inbox !== undefined ? ` · inbox ${brief.inbox}` : ''}
          </Text>
        </Box>
      )

      // --- tabs ---

      const tabBar = (
        <Box key="tabs" flexDirection="row" gap={1} flexWrap="wrap" alignItems="center">
          {tabs.map(t => {
            const urgent = t.list.filter(it => it.urgent).length
            const open = t.list.filter(it => !ui.staged[itemKey(it.n)] && !ui.sent[itemKey(it.n)]).length
            const label =
              t.id === 'lists'
                ? t.label
                : `${t.label} ${open}${open !== t.list.length ? `/${t.list.length}` : ''}${urgent ? ` ⚑${urgent}` : ''}`
            return t.id === tab.id ? (
              <Button key={`tab-${t.id}`} variant="primary" label={label} onPress={() => undefined} />
            ) : (
              <Button
                key={`tab-${t.id}`}
                label={label}
                onPress={() => change(u => ({ ...u, tab: t.id, focus: '' }))}
              />
            )
          })}
        </Box>
      )

      // --- what to do: the second filter ---

      const isOpen = (it: Item) => !ui.staged[itemKey(it.n)] && !ui.sent[itemKey(it.n)]
      const closable = shown.filter(it => it.need === 'close' && !it.send && isOpen(it))
      const highOpen = shown.filter(it => it.block === 'high' && !it.send && isOpen(it))
      const needBar = hasNeeds || (canAct && highOpen.length > 0) ? (
        <Box key="needs" flexDirection="row" gap={1} flexWrap="wrap" alignItems="center">
          {(hasNeeds ? [{ id: 'all', label: 'Everything' }, ...NEEDS] : []).map(x => {
            const list = x.id === 'all' ? tab.list : tab.list.filter(it => it.need === x.id)
            const open = list.filter(isOpen).length
            const label = `${x.label} ${open}`
            return x.id === need ? (
              <Button key={`need-${x.id}`} variant="primary" label={label} onPress={() => undefined} />
            ) : (
              <Button
                key={`need-${x.id}`}
                plain
                label={label}
                onPress={() => change(u => ({ ...u, need: x.id, focus: '' }))}
              />
            )
          })}
          {canAct && need === 'close' && closable.length > 0 && (
            <Button
              key="close-all"
              label={`Close all ${closable.length}`}
              onPress={() =>
                change(u => {
                  const staged = { ...u.staged }
                  for (const it of closable) staged[itemKey(it.n)] = { verb: 'done' }
                  return { ...u, staged }
                })
              }
            />
          )}
          {canAct && highOpen.length > 0 && (
            <Button
              key="do-high"
              label={`Do all High (${highOpen.length}) · sends nothing`}
              onPress={() =>
                change(u => {
                  const staged = { ...u.staged }
                  for (const it of highOpen) staged[itemKey(it.n)] = { verb: 'ok' }
                  return { ...u, staged }
                })
              }
            />
          )}
        </Box>
      ) : null

      // --- the list on the left ---
      // Each card is ONE stop of the pane's focus ring and the list column holds nothing else, so the
      // arrow keys go card to card (Kriss, 2026-12-08); the ring landing on a card opens it on the
      // right (ui.focus hook). Bulk actions sit above the list, not between the cards.

      const rowCard = (it: Item) => {
        const k = itemKey(it.n)
        const conf = CONF[it.conf ?? 'L']
        const isFocus = focused?.n === it.n
        const d = ui.staged[k]
        const sentWords = ui.sent[k]
        const state = d
          ? `✓ ${describe(d)}${ui.notes[k] ? ' · note' : ''}`
          : sentWords
            ? 'handed to Claude'
            : ui.notes[k]
              ? '✎ note'
              : ''
        return (
          <Box
            key={`row-${k}`}
            flexDirection="row"
            borderStyle="round"
            borderColor={isFocus ? 'suggestion' : it.urgent ? 'error' : d ? 'success' : undefined}
            borderDimColor={!isFocus && !it.urgent && !d}
            paddingX={1}
            hover={{ borderColor: 'suggestion' }}
          >
            <Button key={`focus-${k}`} plain autoFocus={isFocus ? true : undefined} onPress={() => focus(it)}>
              <Text color={conf.color} bold>
                {'● '}
              </Text>
              {it.urgent ? (
                <Text color="error" bold>
                  {'⚑ '}
                </Text>
              ) : null}
              {it.changed ? (
                <Text color="warning" bold>
                  {'⚠ '}
                </Text>
              ) : null}
              <Text bold={isFocus}>{it.who ?? `#${it.n}`}</Text>
              {it.rec ? <Text dimColor={!isFocus}>{`\n→ ${clip(it.rec, 60)}`}</Text> : null}
              {state ? <Text color={d ? 'success' : undefined} dimColor={!!sentWords}>{`\n${state}`}</Text> : null}
            </Button>
          </Box>
        )
      }

      const subgroup = (block: Block, title: string) => {
        const list = byUrgency(shown.filter(it => it.block === block))
        if (list.length === 0) return null
        return (
          <Box key={`sg-${block}`} flexDirection="column" gap={0}>
            <Text dimColor>{`${title.split(' — ')[0]} (${list.length})`}</Text>
            {list.map(rowCard)}
          </Box>
        )
      }

      // --- the email on the right ---

      const replyBox = (it: Item, r: NonNullable<Item['reply']>) => {
        const k = itemKey(it.n)
        const ek = `${k}:reply`
        const typed = ui.edits?.[ek]
        const edited = typed !== undefined && typed.trim() !== r.text.trim() ? typed : undefined
        const staged = ui.staged[k]
        const stale = staged?.verb === 'send' && staged.reply !== undefined && staged.reply !== r.id
        const firstName = (r.to.split(/[<,]/)[0] ?? '').replace(/"/g, '').trim().split(' ')[0] || r.to
        const open = /\[KRISS/i.test(edited ?? r.text)
        const chooseSend = (value: string) =>
          /\[KRISS/i.test(value) ? undefined : change(u => {
            const s = { ...u.staged }
            const own = r.level === 'draft' ? { own: true } : {}
            s[k] = value.trim() === r.text.trim() ? { verb: 'send', reply: r.id, ...own } : { verb: 'send', reply: r.id, text: value, ...own }
            return { ...u, staged: s, edits: { ...(u.edits ?? {}), [ek]: value } }
          })
        return (
          <Box key={`p-reply-${k}`} flexDirection="column" borderStyle="round" borderColor="suggestion" paddingX={1}>
            <Text bold>{`Reply to ${firstName}`}</Text>
            <Text dimColor wrap="wrap">
              {`To ${r.to}${r.cc ? ` · cc ${r.cc}` : ''}`}
              {r.reply_to_who ? `\nAnswers ${r.reply_to_who}${r.reply_to_at ? `, ${r.reply_to_at}` : ''}` : ''}
            </Text>
            {it.changed ? (
              <Text color="warning" wrap="wrap">
                New mail came after this reply was written: read it first.
              </Text>
            ) : null}
            {stale ? (
              <Text color="warning" wrap="wrap">
                This reply was rewritten after you chose Send. Read it again; it is not sent until you choose Send again.
              </Text>
            ) : null}
            {canAct ? (
              <Input
                key={`reply-${k}`}
                label="Edit here if you like (Shift+Enter for a new line)"
                value={edited ?? r.text}
                rows={Math.min(14, Math.max(5, r.text.split('\n').length + 1))}
                submitLabel={r.level === 'draft' ? 'Put in Gmail as my draft' : `Send email to ${firstName}`}
                onInput={value => change(u => ({ ...u, edits: { ...(u.edits ?? {}), [ek]: value } }))}
                onSubmit={value => chooseSend(value)}
              />
            ) : (
              <Text wrap="wrap">{r.text}</Text>
            )}
            {(r.keep ?? []).length > 0 ? <Text dimColor wrap="wrap">{`Attached: ${(r.keep ?? []).join(', ')}`}</Text> : null}
            {canAct && open ? (
              <Text color="warning" wrap="wrap">
                Fill in the [KRISS: …] point above before this can be sent.
              </Text>
            ) : null}
            {canAct && !open ? (
              <Box flexDirection="row" gap={1} alignItems="center" flexWrap="wrap">
                <Button
                  key={`send-${k}`}
                  variant={it.send || (it.need === 'reply' && !it.act) ? 'primary' : undefined}
                  label={
                    r.level === 'draft'
                      ? 'Put in Gmail as my draft'
                      : edited !== undefined
                        ? `Send email to ${firstName}, with my edits`
                        : `Send email to ${firstName}`
                  }
                  onPress={() => chooseSend(edited ?? r.text)}
                />
                {edited !== undefined ? (
                  <Button
                    key={`unedit-${k}`}
                    plain
                    label="undo my edits"
                    onPress={() =>
                      change(u => {
                        const edits = { ...(u.edits ?? {}) }
                        delete edits[ek]
                        const s = { ...u.staged }
                        if (s[k]?.verb === 'send') s[k] = { verb: 'send', reply: r.id, ...(r.level === 'draft' ? { own: true } : {}) }
                        return { ...u, edits, staged: s }
                      })
                    }
                  />
                ) : null}
              </Box>
            ) : null}
            <Text dimColor wrap="wrap">
              {r.level === 'draft'
                ? staged?.verb === 'send' && !stale
                  ? 'Chosen: it goes to Gmail as your draft when you hand your choices to Claude. You send it from there.'
                  : 'You send this kind of email yourself: this button only puts it in Gmail as your draft.'
                : staged?.verb === 'send' && !stale
                  ? 'Chosen: this email goes when you hand your choices to Claude.'
                  : 'Only this button sends the email. Closing or approving the action never does.'}
            </Text>
          </Box>
        )
      }

      const detail = (it: Item | undefined) => {
        if (!it) {
          return (
            <Text dimColor>
              {need === 'all' ? 'Nothing in this tab.' : (NEEDS.find(x => x.id === need)?.empty ?? '')}
            </Text>
          )
        }
        const k = itemKey(it.n)
        const conf = CONF[it.conf ?? 'L']
        const at = ordered.indexOf(it)
        const prev = ordered[at - 1]
        const next = ordered[at + 1]
        const d = ui.staged[k]
        const reply = it.hr ? undefined : it.reply
        // Gmail drafts: before 2026-12-08 the runs left them in Gmail. A row with a Desk reply shows
        // only that; an older row shows its newest Gmail draft and says how many more there are.
        const gmailDrafts = it.hr ? [] : (it.drafts ?? [])
        const legacy = !reply && gmailDrafts.length > 0 ? gmailDrafts[gmailDrafts.length - 1] : undefined
        const replyish = !!reply || !!legacy
        // A row whose whole proposal is the reply (Reply, nothing else to do) has no action button:
        // Send is the decision. A build that wants something done besides the reply names it in `act`.
        const replyOnly = it.send === true || (replyish && it.need === 'reply' && !it.act)
        const why = plain(it.reason, 140)
        const confWhy = it.conf === 'H' ? '' : plain(it.why, 90)
        const srcOpen = ui.open.includes(`src-${k}`)
        const msgs = it.messages ?? []
        const newest = msgs[msgs.length - 1]
        const older = msgs.slice(0, -1).reverse()
        const olderOpen = ui.open.includes(`thr-${k}`)
        const earlierCount = older.length + (it.earlier ?? 0)
        return (
          <Box flexDirection="column" gap={1}>
            <Box flexDirection="row" justifyContent="space-between" alignItems="center" flexWrap="wrap">
              <Box flexDirection="row" gap={1} alignItems="center" flexWrap="wrap">
                {badge(`d-conf-${k}`, conf.word, conf.color)}
                {it.urgent ? badge(`d-urg-${k}`, '⚑ urgent', 'error') : null}
                {needLabel(it) ? <Text dimColor>{needLabel(it)}</Text> : null}
              </Box>
              <Box flexDirection="row" gap={1} alignItems="center">
                {prev ? <Button key="prev" plain label="◂" onPress={() => focus(prev)} /> : null}
                <Text dimColor>
                  {at + 1} of {ordered.length}
                </Text>
                {next ? <Button key="next" plain label="▸" onPress={() => focus(next)} /> : null}
              </Box>
            </Box>
            <Box flexDirection="column">
              <Text size="heading" bold wrap="wrap">
                {it.who ?? `#${it.n}`}
              </Text>
              {it.ask ? <Text wrap="wrap">{it.ask}</Text> : null}
              {it.urgent && it.urgent_why ? <Text color="error" wrap="wrap">{`Urgent: ${it.urgent_why}`}</Text> : null}
            </Box>
            {it.changed ? (
              <Text key={`p-chg-${k}`} color="warning" bold wrap="wrap">
                ⚠ New since the proposal: {it.changed}. Claude checks again before acting.
              </Text>
            ) : null}
            {it.prepared === false ? (
              <Text key={`p-prep-${k}`} dimColor wrap="wrap">
                Not checked yet: this is a first guess; the next build checks it.
              </Text>
            ) : null}
            <Box key={`p-dec-${k}`} flexDirection="column" borderStyle="round" borderColor={conf.color} paddingX={1}>
              <Text bold color={conf.color}>
                PROPOSED
              </Text>
              <Text bold wrap="wrap">
                {it.rec || '(no proposal)'}
              </Text>
              {it.detail ? <Text wrap="wrap">{it.detail}</Text> : null}
              {it.extra ? <Text wrap="wrap">{it.extra}</Text> : null}
              {why ? <Text wrap="wrap">{`Why: ${why}`}</Text> : null}
              {confWhy ? <Text color={conf.color} wrap="wrap">{`${CONF_NAME[it.conf ?? 'L']}, not High: ${confWhy}`}</Text> : null}
              {canAct ? (
                <Box flexDirection="row" gap={1} alignItems="center" flexWrap="wrap" marginTop={1}>
                  {d && d.verb !== 'send' ? (
                    <>
                      <Text color="success" bold>{`✓ ${describe(d)}`}</Text>
                      <Button key={`undo-${k}`} plain label="undo" onPress={() => stage(k, undefined)} />
                    </>
                  ) : (
                    <>
                      {!replyOnly ? (
                        <Button key={`ok-${k}`} variant="primary" label={actLabel(it)} onPress={() => stage(k, { verb: 'ok' })} />
                      ) : null}
                      <Select
                        key={`later-${k}`}
                        label="Later"
                        options={later}
                        value={d?.verb === 'later' ? d.date : undefined}
                        onSelect={value => stage(k, { verb: 'later', date: value })}
                      />
                      <Select
                        key={`other-${k}`}
                        label="Other"
                        options={[
                          { value: 'done', label: 'Done, no action' },
                          { value: 'keep', label: 'Keep in inbox' },
                          { value: 'more', label: 'Ask Claude for more' },
                        ]}
                        onSelect={value => stage(k, { verb: value as Verb })}
                      />
                    </>
                  )}
                </Box>
              ) : null}
              {canAct && replyish ? (
                <Text dimColor wrap="wrap">
                  {replyOnly
                    ? reply?.level === 'draft'
                      ? 'Proposed: put the reply below in Gmail as your draft. You send it.'
                      : 'Proposed: send the reply below. Read it, then press Send.'
                    : `${actLabel(it)} does not send the reply below.`}
                </Text>
              ) : null}
              {ui.sent[k] ? <Text dimColor wrap="wrap">{`Handed to Claude: ${ui.sent[k]}`}</Text> : null}
              <Box flexDirection="row" gap={1} alignItems="center" flexWrap="wrap">
                {it.grounds || it.why || it.reason ? (
                  <Button
                    key={`src-${k}`}
                    plain
                    label={srcOpen ? '▾ Sources' : '▸ Sources'}
                    onPress={() => change(u => ({ ...u, open: toggle(u.open, `src-${k}`) }))}
                  />
                ) : null}
                {gmail(it, k)}
              </Box>
              {srcOpen ? (
                <Box flexDirection="column">
                  {it.reason ? <Text dimColor wrap="wrap">{`Reason: ${it.reason}`}</Text> : null}
                  {it.why ? <Text dimColor wrap="wrap">{`${it.conf === 'L' ? 'KB gap' : 'Not High'}: ${it.why}`}</Text> : null}
                  {it.grounds ? <Text dimColor wrap="wrap">{`Grounds: ${it.grounds}`}</Text> : null}
                </Box>
              ) : null}
            </Box>
            {reply ? replyBox(it, reply) : null}
            {legacy ? (
              <Box key={`p-draft-${k}`} flexDirection="column">
                {draft(k, String(it.n), legacy, 0)}
                {gmailDrafts.length > 1 ? (
                  <Text color="warning" wrap="wrap">
                    {`${gmailDrafts.length - 1} older draft${gmailDrafts.length > 2 ? 's' : ''} in this thread in Gmail, not shown. Only the one above can be sent from here.`}
                  </Text>
                ) : null}
              </Box>
            ) : reply && gmailDrafts.length > 0 ? (
              <Text dimColor wrap="wrap">
                {`${gmailDrafts.length} old Gmail draft${gmailDrafts.length > 1 ? 's' : ''} in this thread ${gmailDrafts.length > 1 ? 'are' : 'is'} not used.`}
              </Text>
            ) : null}
            {canAct ? (
              <Input
                key={`fbi-${k}`}
                label="Note to Claude"
                placeholder="e.g. ask for a date instead"
                value={ui.notes[k] ?? ''}
                rows={1}
                submitLabel="Save note"
                onInput={value => change(u => ({ ...u, notes: { ...u.notes, [k]: value } }))}
                onSubmit={value => change(u => ({ ...u, notes: { ...u.notes, [k]: value } }))}
              />
            ) : null}
            {it.last_by ? (
              <Text key={`last-${k}`} dimColor wrap="wrap">
            {it.last_by === 'me'
              ? `You wrote last${it.last_at ? ` (${it.last_at})` : ''}: nothing new from them since.`
              : `They wrote last${it.last_at ? ` (${it.last_at})` : ''}.`}
              </Text>
            ) : null}
            {it.hr ? (
              <Text dimColor>HR matter: the content is not shown here. Open it in Gmail.</Text>
            ) : newest ? (
              <Box flexDirection="column">
                <Text bold>{it.subject ? `Thread · ${it.subject}` : 'Thread'}</Text>
                {message(newest, 0, true)}
                {earlierCount > 0 ? (
                  <Button
                    key={`thr-${k}`}
                    plain
                    label={olderOpen ? `▾ Hide ${earlierCount} earlier` : `▸ ${earlierCount} earlier message${earlierCount === 1 ? '' : 's'}`}
                    onPress={() => change(u => ({ ...u, open: toggle(u.open, `thr-${k}`) }))}
                  />
                ) : null}
                {olderOpen ? older.map((m, i) => message(m, i + 1)) : null}
                {olderOpen && (it.earlier ?? 0) > 0 ? <Text dimColor>{`${it.earlier} more are in Gmail.`}</Text> : null}
              </Box>
            ) : !it.thread?.startsWith('tf:') ? (
              <Text dimColor>No messages read for this row.</Text>
            ) : null}
          </Box>
        )
      }

      const body =
        tab.id === 'lists' ? (
          <Box key="lists" flexDirection="column">
            {list('c', 'Closed for you', brief.closed)}
            {list('s', 'Still open', brief.still_open)}
            {list('f', 'FYI', brief.fyi)}
            {list(
              'r',
              'Rest',
              brief.rest,
              canAct ? (
                <Button
                  key="rest-all"
                  label={ui.restAll ? 'Archive the rest · chosen (undo)' : 'Archive the rest'}
                  onPress={() => change(u => ({ ...u, restAll: !u.restAll, restKeep: [] }))}
                />
              ) : null,
            )}
          </Box>
        ) : (
          <Box key="columns" flexDirection="row" gap={2} alignItems="flex-start">
            <Box flexDirection="column" width="38%" flexShrink={0} gap={1}>
              <Text bold>{tab.title}</Text>
              {GROUPS.map(g => subgroup(g.block, g.title))}
            </Box>
            <Box
              key="detail"
              flexDirection="column"
              flexGrow={1}
              flexShrink={1}
              borderStyle="round"
              borderColor="suggestion"
              paddingX={1}
            >
              {detail(focused)}
            </Box>
          </Box>
        )

      return deskView(
        <Box key="emails" flexDirection="column" gap={1}>
          <Box flexDirection="row" justifyContent="space-between" alignItems="center" flexWrap="wrap">
            <Box flexDirection="row" gap={1} alignItems="center">
              <Text bold>
                Emails · brief of {DAY[day.getDay()]} {ddmm(day)}
              </Text>
              <Text dimColor>written {written}</Text>
              {brief.preview ? badge('t-preview', 'PREVIEW', 'warning') : null}
              {reload}
            </Box>
            {tiles}
          </Box>
          {brief.status || brief.summary || brief.headline ? (
            <Box flexDirection="column">
              {brief.headline ? <Text bold wrap="wrap">{brief.headline}</Text> : null}
              {brief.summary ? <Text wrap="wrap">{brief.summary}</Text> : null}
              {brief.status ? <Text dimColor wrap="wrap">{brief.status}</Text> : null}
            </Box>
          ) : null}
          {footer}
          {tabBar}
          {needBar}
          {body}
        </Box>,
        brief,
      )
    }


    return (
      <Box flexDirection="column" paddingX={1}>
        <Box flexDirection="row" gap={1} alignItems="center" flexWrap="wrap">
          <Text size="heading" bold>
            Email brief · {DAY[day.getDay()]} {ddmm(day)}
          </Text>
          <Text dimColor>
            written {written}
            {brief.preview ? ' · preview' : ''}
          </Text>
          {reload}
          <Button
            key="full"
            plain
            label="⤢ full window"
            onPress={async () => {
              await $.ui.open({ id: PANE, title: TITLE, placement: 'full' })
            }}
          />
        </Box>
        {brief.status ? <Text dimColor wrap="wrap">{brief.status}</Text> : null}
        {brief.summary ? <Text wrap="wrap">{brief.summary}</Text> : null}
        {brief.headline ? <Text bold wrap="wrap">{brief.headline}</Text> : null}
        <Text dimColor>
          {counts}
          {brief.inbox !== undefined ? ` · inbox ${brief.inbox}` : ''}
        </Text>
        {list('c', 'Closed for you', brief.closed)}
        {GROUPS.map(g => group(g.block, g.title))}
        {list('s', 'Still open', brief.still_open)}
        {list('f', 'FYI', brief.fyi)}
        {list(
          'r',
          'Rest',
          brief.rest,
          canAct ? (
            <Button
              key="rest-all"
              label={ui.restAll ? 'Archive the rest · chosen (undo)' : 'Archive the rest'}
              onPress={() => change(u => ({ ...u, restAll: !u.restAll, restKeep: [] }))}
            />
          ) : null,
        )}
        {footer}
      </Box>
    )
  }
}
