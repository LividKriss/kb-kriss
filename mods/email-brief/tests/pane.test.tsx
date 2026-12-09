import { expect, test } from 'claude-code/testing'

import { actLabel, plain } from '../hooks/register'
import type { Brief } from '../types'

const pad = (n: number) => String(n).padStart(2, '0')
const day = (offset: number) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const brief = (over: Partial<Brief> = {}): Brief => ({
  version: 1,
  date: day(0),
  brief_id: `${day(0)}-morning`,
  run_id: 'run-1',
  written_at: `${day(0)}T07:31:00+01:00`,
  status: 'Part A ran 06:47',
  items: [
    {
      n: 1,
      block: 'high',
      thread: 't-one',
      who: 'Supplier A',
      ask: 'Confirm the shipment',
      rec: 'close: answered',
      conf: 'H',
      grounds: 'sent 03.12',
      area: 'production',
      urgent: true,
      urgent_why: 'shipment waits for payment',
      link: 'https://mail.google.com/mail/u/0/#all/t-one',
      messages: [
        { from: 'A <a@x.com>', to: 'k@livid.no', cc: '', date: 'Thu 03.12 12:45', text: 'Body of the first email', files: ['pi.pdf'] },
      ],
      drafts: [],
    },
    {
      n: 2,
      block: 'medium',
      thread: 't-two',
      who: 'Supplier B',
      ask: 'Price question',
      rec: 'send the draft',
      send: true,
      conf: 'M',
      area: 'wholesale',
      why: 'rule is draft',
      link: 'https://mail.google.com/mail/u/0/#all/t-two',
      messages: [],
      drafts: [{ id: 'r-77', to: 'b@y.com', cc: '', subject: 'Re: price', text: 'Draft text', files: [] }],
    },
    { n: 3, block: 'low', thread: 'tf:task-9', who: 'Threadflow', ask: 'Late task', conf: 'L', why: 'no policy' },
  ],
  rest: [{ thread: 't-rest', who: 'News', what: 'newsletter', link: 'https://mail.google.com/mail/u/0/#all/t-rest' }],
  ...over,
})

const PANE = {
  plugin: 'email-brief',
  component: 'Pane',
  requestId: 'email-brief',
  props: {
    title: 'Email brief',
    isFocused: false,
    bodyColumns: 100,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 60 },
    view: {},
  },
} as const

const withBrief = (on: any, b: Brief, tasks: object[] = [], books: Record<string, object> = {}) => {
  on('fs.stat', () => ({ value: { kind: 'file', size: 1, mtimeMs: Math.random(), isLink: false } }))
  on('fs.read', (_: any, e: any) => {
    const path = String(e.path)
    const book = /data\/bookkeeping\/(\w+)\/proposals\.json$/.exec(path)
    return {
      value: book
        ? JSON.stringify(books[book[1]!] ?? {})
        : path.endsWith('tasks.jsonl')
          ? tasks.map(t => JSON.stringify(t)).join('\n')
          : JSON.stringify(b),
    }
  })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('tool.call', () => ({ result: {} }))
}

// The brief chat writes the file: that binds the brief to this session.
const writeHere = ($: any) => $.tool.call({ tool: 'Bash', command: 'scripts/email/bp write /tmp/b.json' })

for (const surface of ['desktop', 'terminal'] as const) {
  test(`an unfolded item shows its email and Gmail link (${surface})`, async ($, on) => {
    withBrief(on, brief())
    const ui = await $.ui.mount({ ...PANE, surface })

    expect(await ui.find({ type: 'Text', text: /Body of the first email/ })).toBeUndefined()
    await ui.press({ key: 'open-i1' })
    expect((await ui.find({ type: 'Text', text: /Body of the first email/ }))?.text).toContain('Body of the first email')
    expect(await ui.find({ type: 'Text', text: /pi\.pdf/ })).toBeDefined()
    await ui.unmount()
  })
}

test('mixed choices make one message with numbers and thread ids only', async ($, on) => {
  withBrief(on, brief())
  const sent: string[] = []
  on('prompt.submit', (_, e) => {
    sent.push(e.text)
    return { text: e.text }
  })
  await writeHere($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  await ui.press({ key: 'ok-i1' })
  await ui.press({ key: 'open-i2' })
  await ui.press({ key: 'send-i2-0' })
  await ui.press({ key: 'fbt-i3' })
  await ui.input({ key: 'fb-i3', text: 'pay these on Fridays' })
  await ui.press({ key: 'rest-all' })
  await ui.press({ key: 'send-all' })

  expect(sent.length).toBe(1)
  const text = sent[0] ?? ''
  expect(text).toContain(`${day(0)}-morning`)
  expect(text).toContain('ok 1 [t-one]')
  expect(text).toContain('send email 2 [t-two · draft r-77]')
  expect(text).toContain('3 feedback: pay these on Fridays [tf:task-9]')
  expect(text).toContain('ok rest')
  // Email text never travels in the message.
  expect(text).not.toContain('Supplier')
  expect(text).not.toContain('Body of the first email')
  await ui.unmount()
})

test('approve all in a group stages ok for each item, never a send', async ($, on) => {
  withBrief(on, brief())
  await writeHere($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'all-high' })
  expect((await ui.find({ type: 'Text', text: /ok 1 \[t-one\]/ }))?.text).toContain('ok 1')
  // Item 2's recommendation is to send its draft: no Approve, no bulk.
  expect(await ui.find({ type: 'Button', key: 'ok-i2' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'all-medium' })).toBeUndefined()
  await ui.unmount()
})

test('a second press while the chat is busy sends nothing more', async ($, on) => {
  withBrief(on, brief())
  const sent: string[] = []
  on('prompt.submit', (_, e) => {
    sent.push(e.text)
    return { text: e.text }
  })
  await writeHere($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'ok-i1' })
  await ui.press({ key: 'send-all' })
  expect(await ui.find({ type: 'Button', key: 'send-all' })).toBeUndefined()
  expect(sent.length).toBe(1)
  await ui.unmount()
})

test('in a chat that did not write the brief the pane is view only', async ($, on) => {
  withBrief(on, brief())
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /View only/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'ok-i1' })).toBeUndefined()
  await ui.press({ key: 'open-i1' })
  expect(await ui.find({ type: 'Text', text: /Body of the first email/ })).toBeDefined()
  await ui.unmount()
})

test('a brief from another day cannot send', async ($, on) => {
  withBrief(on, brief({ date: day(-1) }))
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /not today/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'ok-i1' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'send-all' })).toBeUndefined()
  await ui.unmount()
})

test('a preview cannot send', async ($, on) => {
  withBrief(on, brief({ preview: true }))
  const sent: string[] = []
  on('prompt.submit', (_, e) => {
    sent.push(e.text)
    return { text: e.text }
  })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Preview built/ })).toBeDefined()
  await ui.press({ key: 'ok-i1' })
  expect(await ui.find({ type: 'Button', key: 'send-all' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'fill' })).toBeUndefined()
  expect(sent.length).toBe(0)
  await ui.unmount()
})

test('without a brief file the pane says how to get one', async ($, on) => {
  on('fs.stat', () => {
    throw new Error('ENOENT')
  })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /No brief yet/ })).toBeDefined()
  await ui.unmount()
})

// ---------- the full window ----------

const FULL = { ...PANE, props: { ...PANE.props, placement: 'full', bodyColumns: 160 } } as const

test('full window: the urgent item shows on the right, another one on a press', async ($, on) => {
  withBrief(on, brief())
  await writeHere($)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-emails' })
  expect(await ui.find({ type: 'Text', text: /Needs you today/ })).toBeUndefined()
  // Item 1 is urgent: it is focused first, its email shown without a press.
  expect(await ui.find({ type: 'Text', text: /Body of the first email/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'send-i2-0' })).toBeUndefined()
  await ui.press({ key: 'focus-i2' })
  expect(await ui.find({ type: 'Text', text: /Body of the first email/ })).toBeUndefined()
  expect(await ui.find({ type: 'Input', key: 'edit-i2-0' })).toBeDefined()
  await ui.press({ key: 'send-i2-0' })
  expect((await ui.find({ type: 'Text', text: /send email 2 \[t-two · draft r-77\]/ }))?.text).toContain('send email 2')
  await ui.unmount()
})

test('full window: a tab per category, each with its own items', async ($, on) => {
  withBrief(on, brief())
  await writeHere($)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-emails' })
  expect(await ui.find({ type: 'Button', key: 'tab-production' })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'tab-other' })).toBeDefined()
  await ui.press({ key: 'tab-wholesale' })
  expect(await ui.find({ type: 'Button', key: 'focus-i1' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'focus-i2' })).toBeDefined()
  expect(await ui.find({ type: 'Input', key: 'edit-i2-0' })).toBeDefined()
  await ui.press({ key: 'tab-all' })
  await ui.press({ key: 'do-high' })
  expect((await ui.find({ type: 'Text', text: /ok 1 \[t-one\]/ }))?.text).toContain('ok 1')
  await ui.unmount()
})

test('full window: a stale brief shows the email but no actions', async ($, on) => {
  withBrief(on, brief({ date: day(-1) }))
  await writeHere($)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-emails' })
  expect(await ui.find({ type: 'Text', text: /Body of the first email/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'ok-i1' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'do-high' })).toBeUndefined()
  await ui.press({ key: 'focus-i2' })
  expect(await ui.find({ type: 'Button', key: 'send-i2-0' })).toBeUndefined()
  await ui.unmount()
})

test('full window too narrow for two columns draws the one-column list', async ($, on) => {
  withBrief(on, brief())
  const ui = await $.ui.mount({ ...FULL, props: { ...FULL.props, bodyColumns: 80 }, surface: 'desktop' })
  expect(await ui.find({ type: 'Button', key: 'open-i1' })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'tab-all' })).toBeUndefined()
  await ui.unmount()
})

test('full window: in a chat that did not write the brief nothing can be chosen', async ($, on) => {
  withBrief(on, brief())
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-emails' })
  expect(await ui.find({ type: 'Text', text: /View only/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'ok-i1' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'sel-i1' })).toBeUndefined()
  await ui.unmount()
})

test('full window: a preview written here is practice, its choices never sent', async ($, on) => {
  withBrief(on, brief({ preview: true }))
  const sent: string[] = []
  on('prompt.submit', (_, e) => {
    sent.push(e.text)
    return { text: e.text }
  })
  await writeHere($)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-emails' })
  expect(await ui.find({ type: 'Text', text: /Practice/ })).toBeDefined()
  await ui.press({ key: 'ok-i1' })
  await ui.press({ key: 'focus-i2' })
  await ui.press({ key: 'send-i2-0' })
  expect((await ui.find({ type: 'Text', text: /ok 1 \[t-one\]/ }))?.text).toContain('ok 1')
  expect(await ui.find({ type: 'Button', key: 'send-all' })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'fill' })).toBeUndefined()
  expect(sent.length).toBe(0)
  await ui.unmount()
})

test('a preview opened in any chat shows the practice buttons', async ($, on) => {
  withBrief(on, brief({ preview: true }))
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-emails' })
  expect(await ui.find({ type: 'Text', text: /View only/ })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'ok-i1' })).toBeDefined()
  expect(await ui.find({ type: 'Input', key: 'fbi-i1' })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'do-high' })).toBeDefined()
  await ui.press({ key: 'ok-i1' })
  expect(await ui.find({ type: 'Button', key: 'send-all' })).toBeUndefined()
  await ui.unmount()
  const dock = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await dock.press({ key: 'open-i1' })
  expect(await dock.find({ type: 'Button', key: 'fbt-i1' })).toBeDefined()
  await dock.unmount()
})

test('full window: filter by what to do, see who wrote last, close in bulk', async ($, on) => {
  const b = brief()
  b.items = [
    { ...b.items![0]!, need: 'followup', last_by: 'me', last_at: 'Thu 03.12 12:45' },
    { ...b.items![1]!, need: 'reply', last_by: 'them', last_at: 'Fri 04.12 09:00' },
    { ...b.items![2]!, need: 'close' },
    { n: 4, block: 'high', thread: 't-four', who: 'Newsletter', ask: 'FYI', conf: 'H', need: 'close', messages: [] },
  ]
  withBrief(on, b)
  await writeHere($)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-emails' })
  // Everything: the urgent follow-up is focused and says you wrote last.
  expect(await ui.find({ type: 'Text', text: /You wrote last \(Thu 03\.12 12:45\): nothing new/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'need-reply' })).toBeDefined()
  // Reply: only Supplier B.
  await ui.press({ key: 'need-reply' })
  expect(await ui.find({ type: 'Button', key: 'focus-i2' })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'focus-i1' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /They wrote last \(Fri 04\.12 09:00\)/ })).toBeDefined()
  // Close: two items, one button closes both.
  await ui.press({ key: 'need-close' })
  expect(await ui.find({ type: 'Button', key: 'focus-i2' })).toBeUndefined()
  await ui.press({ key: 'close-all' })
  expect((await ui.find({ type: 'Text', text: /done 3/ }))?.text).toContain('done 3')
  expect((await ui.find({ type: 'Text', text: /done 3/ }))?.text).toContain('done 4')
  // Follow up with nothing in the Wholesale tab says so.
  await ui.press({ key: 'tab-wholesale' })
  await ui.press({ key: 'need-followup' })
  expect(await ui.find({ type: 'Text', text: /waiting on no one/ })).toBeDefined()
  await ui.unmount()
})

test('a brief without need fields shows no what-to-do filter', async ($, on) => {
  withBrief(on, brief())
  await writeHere($)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-emails' })
  expect(await ui.find({ type: 'Button', key: 'need-all' })).toBeUndefined()
  await ui.unmount()
})

test('full window: an HR item sits under HR with its link and no content', async ($, on) => {
  const b = brief()
  b.items = [
    ...(b.items ?? []),
    {
      n: 4,
      block: 'low',
      thread: 't-hr',
      who: 'HR matter',
      hr: true,
      conf: 'L',
      area: 'internal',
      link: 'https://mail.google.com/mail/u/0/#all/t-hr',
    },
  ]
  withBrief(on, b)
  await writeHere($)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-emails' })
  await ui.press({ key: 'tab-hr' })
  expect(await ui.find({ type: 'Button', key: 'focus-i1' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /content is not shown/ })).toBeDefined()
  const links = await ui.findAll({ type: 'Link' })
  expect(links.map(l => (l as { href?: string }).href ?? JSON.stringify(l)).join(' ')).toContain('t-hr')
  // Its area said internal; HR wins, so there is no Internal tab.
  expect(await ui.find({ type: 'Button', key: 'tab-internal' })).toBeUndefined()
  await ui.unmount()
})

// ---------- the Desk ----------

const TASKS = [
  { id: 'e-t1', title: 'Pay Cervotessile', due: day(-3), due_kind: 'hard', status: 'open', source: 'email:t1', area: 'production', changed: '2026-12-07T10:00:00.000+00:00' },
  { id: 't-own', title: 'Call Siluete', due: day(-1), due_kind: 'soft', status: 'open', source: 'chat:2026-12-07', changed: '2026-12-07T10:00:00.000+00:00' },
  { id: 't-today', title: 'Sign the lease', due: day(0), due_kind: 'hard', status: 'open', changed: '2026-12-07T10:00:00.000+00:00' },
  { id: 't-hidden', title: 'Read the price list', due: day(2), status: 'later', later_until: day(5), changed: '2026-12-07T10:00:00.000+00:00' },
  { id: 't-hardlater', title: 'File the VAT return', due: day(-1), due_kind: 'hard', status: 'later', later_until: day(5), changed: '2026-12-07T10:00:00.000+00:00' },
  // An older line for e-t1 after a newer one: the newer (open) state must win.
  { id: 'e-t1', title: 'Pay Cervotessile', status: 'done', changed: '2026-12-01T10:00:00.000+00:00' },
  { id: 't-done', title: 'Old', status: 'done', changed: '2026-12-07T10:00:00.000+00:00' },
]

const withCalendar = (b: Brief): Brief => ({
  ...b,
  calendar: {
    as_of: `${day(0)}T07:31`,
    events: [
      { start: `${day(0)}T09:00`, end: `${day(0)}T10:00`, title: 'Board meeting', attendees: 4, link: 'https://calendar.google.com/x' },
      { start: `${day(0)}T17:00`, end: `${day(0)}T19:00`, busy: true },
      { start: day(1), end: day(2), all_day: true, title: 'Invoice Deadline: INV-0001', needs_answer: true },
    ],
  },
})

test('the Desk opens on Today: overdue, meetings, due today, urgent email', async ($, on) => {
  withBrief(on, withCalendar(brief()), TASKS)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Desk ·/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^Pay Cervotessile$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /3 days late/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Board meeting/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Sign the lease/ })).toBeDefined()
  // A hard date is never hidden by later; a soft later task is.
  expect(await ui.find({ type: 'Text', text: /File the VAT return/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Read the price list/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /new date or drop/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'go-1' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^Old$/ })).toBeUndefined()
  await ui.unmount()
})

test('task choices collect and go to the chat from any chat', async ($, on) => {
  withBrief(on, brief({ preview: true }), TASKS)
  const sent: string[] = []
  on('prompt.submit', (_: any, e: any) => {
    sent.push(e.text)
    return { text: e.text }
  })
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'td-e-t1' })
  await ui.press({ key: 'tx-t-own' })
  expect((await ui.find({ type: 'Text', text: /done e-t1/ }))?.text).toContain('drop t-own')
  await ui.press({ key: 'task-send' })
  expect(sent.length).toBe(1)
  expect(sent[0]).toContain('done e-t1 · Pay Cervotessile')
  expect(sent[0]).toContain('drop t-own')
  expect(await ui.find({ type: 'Button', key: 'task-send' })).toBeUndefined()
  await ui.unmount()
})

test('This week shows the days, private time as busy only; Tasks filters', async ($, on) => {
  withBrief(on, withCalendar(brief()), TASKS)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-week' })
  expect(await ui.find({ type: 'Text', text: /Invoice Deadline/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /busy/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /invitation not answered/ })).toBeDefined()
  await ui.press({ key: 'sec-tasks' })
  expect(await ui.find({ type: 'Button', key: 'tf-overdue' })).toBeDefined()
  await ui.press({ key: 'tf-later' })
  expect(await ui.find({ type: 'Text', text: /Read the price list/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^Pay Cervotessile$/ })).toBeUndefined()
  await ui.unmount()
})

test('Today links an urgent email to the Emails section', async ($, on) => {
  withBrief(on, brief(), TASKS)
  await writeHere($)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'go-1' })
  expect(await ui.find({ type: 'Text', text: /Body of the first email/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'ok-i1' })).toBeDefined()
  await ui.unmount()
})

test('with no brief the Desk still shows the tasks', async ($, on) => {
  on('fs.stat', (_: any, e: any) => {
    if (!String(e.path).endsWith('tasks.jsonl')) throw new Error('ENOENT')
    return { value: { kind: 'file', size: 1, mtimeMs: Math.random(), isLink: false } }
  })
  on('fs.read', () => ({ value: TASKS.map(t => JSON.stringify(t)).join('\n') }))
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^Pay Cervotessile$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /no calendar yet/ })).toBeDefined()
  await ui.press({ key: 'sec-emails' })
  expect(await ui.find({ type: 'Text', text: /No brief yet/ })).toBeDefined()
  await ui.unmount()
})

test('Today shows at most 10 rows, then "+n more" and show all', async ($, on) => {
  const many = Array.from({ length: 13 }, (_, i) => ({
    id: `t-m${i}`, title: `Overdue job ${i}`, due: day(-2), due_kind: 'hard', status: 'open', changed: '2026-12-07T10:00:00.000+00:00',
  }))
  withBrief(on, brief(), many)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^Overdue job 9$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^Overdue job 10$/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /^\+\d+ more$/ })).toBeDefined()
  await ui.press({ key: 'today-all' })
  expect(await ui.find({ type: 'Text', text: /^Overdue job 12$/ })).toBeDefined()
  await ui.unmount()
})

test('Tasks filter by area; a task with a recommendation gets OK, confidence and grounds', async ($, on) => {
  const tasks = [
    { id: 'e-a', title: 'Pay Nilorn', status: 'open', area: 'production', changed: '2026-12-07T10:00:00.000+00:00' },
    { id: 'e-b', title: 'Approve AutoStore voucher', status: 'open', area: 'systems', changed: '2026-12-07T10:00:00.000+00:00' },
  ]
  withBrief(on, { ...brief({ preview: true }), task_recs: { 'e-a': { rec: 'pay Friday', conf: 'medium', grounds: 'draft rule' } } }, tasks)
  const sent: string[] = []
  on('prompt.submit', (_: any, e: any) => {
    sent.push(e.text)
    return { text: e.text }
  })
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-tasks' })
  await ui.press({ key: 'tf-all' })
  await ui.press({ key: 'ta-systems' })
  expect(await ui.find({ type: 'Text', text: /^Approve AutoStore voucher$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^Pay Nilorn$/ })).toBeUndefined()
  await ui.press({ key: 'ta-all' })
  expect(await ui.find({ type: 'Text', text: /MEDIUM/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /draft rule/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'tok-e-b' })).toBeUndefined()
  await ui.press({ key: 'tok-e-a' })
  await ui.press({ key: 'task-send' })
  expect(sent[0]).toContain('ok e-a · Pay Nilorn → pay Friday')
  await ui.unmount()
})

test('invitations are counted and a meeting shows its prep line', async ($, on) => {
  const b = withCalendar(brief())
  b.calendar!.events[0]!.prep = 'open task: Pay Cervotessile'
  withBrief(on, b, TASKS)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /1 invitation to answer/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /prep: open task: Pay Cervotessile/ })).toBeDefined()
  await ui.unmount()
})

test('the brief writing its file opens the Desk', async ($, on) => {
  const opened: any[] = []
  on('fs.stat', () => ({ value: { kind: 'file', size: 1, mtimeMs: Math.random(), isLink: false } }))
  on('fs.read', () => ({ value: JSON.stringify(brief()) }))
  on('tool.call', () => ({ result: {} }))
  on('ui.open', (_: any, e: any) => {
    opened.push(e)
    return { value: { isPlaced: true } }
  })
  await writeHere($)
  // The ui.open event carries id and title only; the placement ('full') is the engine's to apply.
  expect(opened.some(o => o.id === 'email-brief' && o.title === 'Desk')).toBe(true)
})

test('the email shows action, detail, reason and confidence apart; newest message first', async ($, on) => {
  const b = brief()
  b.items![0] = {
    ...b.items![0]!,
    rec: 'Pay the proforma today',
    detail: 'Pay EUR 1,200 on PI 55 from Livid Jeans AS; then tell them it is paid.',
    reason: 'The shipment waits for payment and the rule says pay before shipping.',
    conf: 'M',
    why: 'first time',
    messages: [
      { from: 'A <a@x.com>', to: 'k@livid.no', cc: '', date: 'Tue 01.12 09:00', text: 'Older message', files: [] },
      { from: 'A <a@x.com>', to: 'k@livid.no', cc: '', date: 'Thu 03.12 12:45', text: 'Newer message', files: [] },
    ],
  }
  withBrief(on, b)
  await writeHere($)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-emails' })
  expect(await ui.find({ type: 'Text', text: /^PROPOSED$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^Pay the proforma today$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Pay EUR 1,200 on PI 55/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /waits for payment and the rule/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Medium, not High: first time/ })).toBeDefined()
  // Only the newest message is open; the older one folds out on a press.
  expect(await ui.find({ type: 'Text', text: /Newer message/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Older message/ })).toBeUndefined()
  await ui.press({ key: 'thr-i1' })
  expect(await ui.find({ type: 'Text', text: /Older message/ })).toBeDefined()
  await ui.unmount()
})

test('an edited draft goes to Claude with the edits', async ($, on) => {
  withBrief(on, brief())
  await writeHere($)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-emails' })
  await ui.press({ key: 'focus-i2' })
  await ui.input({ key: 'edit-i2-0', text: 'Draft text, with my change', kind: 'submit' })
  const tray = (await ui.findAll({ type: 'Text' })).map(t => (t as { text?: string }).text ?? '').join('\n')
  expect(tray).toContain('send email 2 with my edits [t-two · draft r-77]')
  expect(tray).toContain('Draft text, with my change')
  await ui.unmount()
})

test('a task card folds open to show its details', async ($, on) => {
  const tasks = [
    { id: 'e-d', title: 'Pay Nilorn', status: 'open', details: 'EUR 1,915.62 on EUC108908; statement of 30.11.', changed: '2026-12-07T10:00:00.000+00:00' },
  ]
  withBrief(on, brief(), tasks)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-tasks' })
  await ui.press({ key: 'tf-all' })
  expect(await ui.find({ type: 'Text', text: /EUC108908/ })).toBeUndefined()
  await ui.press({ key: 'tt-e-d' })
  expect(await ui.find({ type: 'Text', text: /EUC108908/ })).toBeDefined()
  await ui.unmount()
})

test('typing in the draft and pressing Send carries the edits', async ($, on) => {
  withBrief(on, brief())
  await writeHere($)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-emails' })
  await ui.press({ key: 'focus-i2' })
  await ui.input({ key: 'edit-i2-0', text: 'Typed but not submitted', kind: 'change' })
  expect(await ui.find({ type: 'Button', key: 'unedit-i2-0' })).toBeDefined()
  await ui.press({ key: 'send-i2-0' })
  const tray = (await ui.findAll({ type: 'Text' })).map(t => (t as { text?: string }).text ?? '').join('\n')
  expect(tray).toContain('send email 2 with my edits')
  expect(tray).toContain('Typed but not submitted')
  await ui.unmount()
})

// ---------- Bookkeeping ----------

const BOOKS = {
  jeans: {
    entity: 'jeans',
    name: 'Livid Jeans AS',
    generated: '2026-12-09T02:41',
    counts: { proposed: 2, question: 1, approved_waiting_entry: 0 },
    items: [
      {
        entity: 'jeans', voucher_id: 'aaaa1111-0000-0000-0000-000000000001', short: 'aaaa1111', status: 'proposed',
        supplier: 'Telia', invoice_no: '123', amount: 1234.5, currency: 'NOK', bucket: 'telia', rule_file: 'finance/bookkeeping/rules/suppliers/telia.md',
        rule_status: 'stable', conf: 'H', grounds: 'telia.md stable; PDF read, total and VAT match', why: '',
        lines: [{ account: '6900', vat: '1', amount: 1234.5, description: 'Telefon oktober 2026' }],
        link: 'https://go.poweroffice.net/x',
      },
      {
        entity: 'jeans', voucher_id: 'bbbb2222-0000-0000-0000-000000000002', short: 'bbbb2222', status: 'proposed',
        supplier: 'UPS', amount: 800, currency: 'NOK', rule_status: 'draft', conf: 'M', why: 'rule is draft: first use',
        lines: [{ account: '4300', vat: '1', amount: 800, description: 'Frakt' }],
      },
      {
        entity: 'jeans', voucher_id: 'cccc3333-0000-0000-0000-000000000003', short: 'cccc3333', status: 'question',
        supplier: 'Unknown AS', amount: 50, currency: 'EUR', conf: 'L', question: 'No rule for this supplier; lean: 6800',
      },
    ],
  },
}

test('Bookkeeping: proposals with confidence, lines and grounds; answers go to the chat', async ($, on) => {
  withBrief(on, brief({ preview: true }), [], BOOKS)
  const sent: string[] = []
  on('prompt.submit', (_: any, e: any) => {
    sent.push(e.text)
    return { text: e.text }
  })
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /2 bilag to approve · 1 questions/ })).toBeDefined()
  await ui.press({ key: 'sec-bookkeeping' })
  expect(await ui.find({ type: 'Text', text: /^HIGH$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /6900 .*1 234,50 .*Telefon oktober 2026/ })).toBeDefined()
  // The grounds are folded under Sources; the card says the reason short.
  expect(await ui.find({ type: 'Text', text: /Grounds: telia\.md stable/ })).toBeUndefined()
  await ui.press({ key: 'bsrc-jeans:aaaa1111-0000-0000-0000-000000000001' })
  expect(await ui.find({ type: 'Text', text: /Grounds: telia\.md stable/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Medium, not High: rule is draft: first use/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /No rule for this supplier/ })).toBeDefined()
  // A question has no Approve, only Answer and Later.
  expect(await ui.find({ type: 'Button', key: 'bok-jeans:cccc3333-0000-0000-0000-000000000003' })).toBeUndefined()
  await ui.press({ key: 'bok-jeans:aaaa1111-0000-0000-0000-000000000001' })
  await ui.press({ key: 'blt-jeans:bbbb2222-0000-0000-0000-000000000002' })
  await ui.press({ key: 'bilag-send' })
  expect(sent.length).toBe(1)
  expect(sent[0]).toContain('bilag ok jeans aaaa1111-0000-0000-0000-000000000001 (H · 1 234,50 NOK)')
  expect(sent[0]).toContain('bilag later jeans bbbb2222-0000-0000-0000-000000000002')
  expect(sent[0]).not.toContain('Telia')
  expect(await ui.find({ type: 'Button', key: 'bilag-send' })).toBeUndefined()
  await ui.unmount()
})

test('Bookkeeping: feedback on a proposal and an answer to a question carry Kriss\'s words; Approve all High', async ($, on) => {
  withBrief(on, brief({ preview: true }), [], BOOKS)
  const sent: string[] = []
  on('prompt.submit', (_: any, e: any) => {
    sent.push(e.text)
    return { text: e.text }
  })
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-bookkeeping' })
  await ui.press({ key: 'bfb-jeans:bbbb2222-0000-0000-0000-000000000002' })
  await ui.input({ key: 'bin-jeans:bbbb2222-0000-0000-0000-000000000002', text: 'use 4310 not 4300', kind: 'submit' })
  await ui.press({ key: 'bfb-jeans:cccc3333-0000-0000-0000-000000000003' })
  await ui.input({ key: 'bin-jeans:cccc3333-0000-0000-0000-000000000003', text: 'code to 6800, it is office supplies', kind: 'submit' })
  await ui.press({ key: 'bilag-send' })
  expect(sent[0]).toContain('bilag feedback jeans bbbb2222-0000-0000-0000-000000000002 (M · 800,00 NOK): use 4310 not 4300')
  expect(sent[0]).toContain('bilag answer jeans cccc3333-0000-0000-0000-000000000003 (L · 50,00 EUR): code to 6800, it is office supplies')
  await ui.unmount()
})

test('Bookkeeping: a plain reason shows first; a question with a reason folds its full text under Sources', async ($, on) => {
  const items = BOOKS.jeans.items
  const books = {
    jeans: {
      ...BOOKS.jeans,
      items: [
        { ...items[1], reason: 'Freight on a supplier delivery, coded to freight like the last UPS invoices.', why: 'rule not yet verified' },
        { ...items[2], reason: 'Office paper from a new supplier: office supplies? I lean yes.', question: 'No rule for this supplier; lean: 6800 (long detail)' },
        { ...items[0], entity: 'jeans', voucher_id: 'dddd4444-0000-0000-0000-000000000004', short: 'dddd4444', status: 'question', reason: '', question: 'Old question without a reason' },
      ],
    },
  }
  withBrief(on, brief({ preview: true }), [], books)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-bookkeeping' })
  expect(await ui.find({ type: 'Text', text: /^Freight on a supplier delivery, coded to freight/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Medium, not High: rule not yet verified/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^\? Office paper from a new supplier/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /No rule for this supplier/ })).toBeUndefined()
  // Without a reason the question stays in full, as before.
  expect(await ui.find({ type: 'Text', text: /Old question without a reason/ })).toBeDefined()
  await ui.press({ key: 'bsrc-jeans:cccc3333-0000-0000-0000-000000000003' })
  expect(await ui.find({ type: 'Text', text: /Question: No rule for this supplier/ })).toBeDefined()
  await ui.unmount()
})

// ---------- Desk-first (2026-12-08): any chat that opens /desk acts; freshness; changed rows ----------

test('opening /desk in a new chat lets it act on today\'s Desk', async ($, on) => {
  withBrief(on, brief({ brief_id: `${day(0)}-desk`, kind: 'desk' }))
  await $.command.run({ command: 'desk' })
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-emails' })
  expect(await ui.find({ type: 'Text', text: /View only/ })).toBeUndefined()
  expect(await ui.find({ type: 'Button', key: 'ok-i1' })).toBeDefined()
  await ui.unmount()
})

test('the Desk shows when each run last ran, late and failed runs marked', async ($, on) => {
  withBrief(
    on,
    brief({
      freshness: [
        { key: 'build', label: 'Desk built', at: `${day(0)}T07:31:00+01:00`, ok: true, late: false },
        { key: 'sort', label: 'sort', at: `${day(0)}T06:47`, ok: true, late: true },
        { key: 'sync', label: 'KB sync', at: `${day(-1)}T07:02`, ok: false, late: true },
      ],
    }),
  )
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Desk built 07:31/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /sort 06:47.*\(late\)/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /KB sync .*✗/ })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'desk-refresh' })).toBeDefined()
  await ui.unmount()
})

test('Refresh and Build now ask the chat, naming the session doc', async ($, on) => {
  withBrief(on, brief())
  const sent: string[] = []
  on('prompt.submit', (_, e) => {
    sent.push(e.text)
    return { text: e.text }
  })
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'desk-refresh' })
  await ui.press({ key: 'desk-build' })
  expect(sent[0]).toContain('Desk · refresh')
  expect(sent[0]).toContain('desk-session.md')
  expect(sent[1]).toContain('desk-build-run.md')
  await ui.unmount()
})

test('a row with newer mail is marked changed', async ($, on) => {
  const b = brief()
  b.items![0] = { ...b.items![0]!, changed: 'new mail Tue 08.12 10:55 from Abel: still not paid' }
  withBrief(on, b)
  await writeHere($)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-emails' })
  expect(await ui.find({ type: 'Text', text: /New since the proposal: new mail/ })).toBeDefined()
  await ui.unmount()
})

test('a Desk from another day asks for a build', async ($, on) => {
  withBrief(on, brief({ date: day(-1) }))
  const old = await $.ui.mount({ ...FULL, surface: 'desktop' })
  expect(await old.find({ type: 'Text', text: /Press Build now before acting/ })).toBeDefined()
  await old.unmount()
})

test('a proposal whose lines are one line of text still draws, on Today and under Bookkeeping', async ($, on) => {
  withBrief(on, brief(), [], {
    retail: {
      entity: 'retail',
      generated: `${day(0)}T03:10:00+01:00`,
      items: [
        {
          entity: 'retail',
          voucher_id: 'dddd4444-0000-0000-0000-000000000004',
          status: 'proposed',
          supplier: 'Landlord',
          amount: '91541.08',
          currency: 'NOK',
          conf: 'M',
          rule_file: null,
          rule_status: null,
          lines: 'D6300/0 K6100/ 91541.08 d1 «Reposting rent April»',
        },
      ],
    },
  })
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /could not draw/ })).toBeUndefined()
  await ui.press({ key: 'sec-bookkeeping' })
  expect(await ui.find({ type: 'Text', text: /D6300\/0 K6100\/ 91541\.08/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^Landlord$/ })).toBeDefined()
  await ui.unmount()
})

// ---------- Layout B and Desk-held replies (Kriss, 2026-12-08) ----------

const withReply = (over: Partial<Brief> = {}) => {
  const b = brief(over)
  b.items![1] = {
    ...b.items![1]!,
    rec: 'Reply with the pay date',
    send: false,
    need: 'reply',
    reason: 'She asked when invoice 026959 is paid; daily-run.md step 2 (draft) | prec 2×',
    drafts: [
      { id: 'r-old', to: 'b@y.com', cc: '', subject: 'Re: price', text: 'An old draft to someone else', files: [] },
    ],
    reply: {
      id: 'rp-1', text: 'Hello Kiki,\n\nIt is paid on Friday.\n\nAll the best,\nKristoffer', to: 'Kiki Suzhou <kiki@c.it>',
      reply_to: 'm-9', reply_to_who: 'Kiki Suzhou', reply_to_at: 'Tue 08.12 02:39',
    },
    messages: [
      { from: 'Angel <a@c.it>', to: 'k@livid.no', cc: '', date: 'Tue 01.12 09:00', text: 'Older message', files: [] },
      { from: 'Kiki Suzhou <kiki@c.it>', to: 'k@livid.no', cc: '', date: 'Tue 08.12 02:39', text: 'When is it paid?', files: [] },
    ],
  }
  return b
}

const tray = async (ui: any) => (await ui.findAll({ type: 'Text' })).map((t: any) => t.text ?? '').join('\n')

test('the list column holds only the cards, so the arrows go card to card; the open card takes the ring', async ($, on) => {
  withBrief(on, withReply())
  await writeHere($)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-emails' })
  const keys = (await ui.findAll({ type: 'Button' })).map((b: any) => String(b.key ?? b.props?.key ?? ''))
  const first = keys.findIndex(k => k.startsWith('focus-'))
  const last = keys.length - 1 - [...keys].reverse().findIndex(k => k.startsWith('focus-'))
  expect(first).toBeGreaterThan(-1)
  expect(keys.slice(first, last + 1).every(k => k.startsWith('focus-'))).toBe(true)
  await ui.unmount()
})

test('a Desk reply: the action never sends it; Send is its own choice, bound to the reply id', async ($, on) => {
  withBrief(on, withReply())
  await writeHere($)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-emails' })
  await ui.press({ key: 'focus-i2' })
  // A reply-only row: no action button, Send is the decision; a plain reason without file names.
  expect(await ui.find({ type: 'Button', key: 'ok-i2' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /^Why: She asked when invoice 026959 is paid$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Proposed: send the reply below/ })).toBeDefined()
  // Replying to the newest message; only it is open; the old Gmail draft is not offered.
  expect(await ui.find({ type: 'Text', text: /Answers Kiki Suzhou, Tue 08\.12 02:39/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /When is it paid\?/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Older message/ })).toBeUndefined()
  expect(await ui.find({ type: 'Input', key: 'edit-i2-0' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /1 old Gmail draft in this thread is not used/ })).toBeDefined()
  // Send is its own choice, carrying the reply's id.
  await ui.press({ key: 'send-i2' })
  const t = await tray(ui)
  expect(t).toContain('send email 2 [t-two · reply rp-1]')
  expect(t).not.toContain('ok 2')
  await ui.unmount()
})

test('a row with a reply and something else to do: the action is named and never sends', async ($, on) => {
  const b = withReply()
  b.items![1] = { ...b.items![1]!, rec: 'Pay Friday: EUR 1 200 on PI 55, then tell her', act: 'Pay Friday' }
  withBrief(on, b)
  await writeHere($)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-emails' })
  await ui.press({ key: 'focus-i2' })
  expect(await ui.find({ type: 'Button', key: 'ok-i2', label: 'Pay Friday' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Pay Friday does not send the reply below/ })).toBeDefined()
  await ui.press({ key: 'ok-i2' })
  const t = await tray(ui)
  expect(t).toContain('ok 2 [t-two]')
  expect(t).not.toContain('send email 2')
  await ui.unmount()
})

test('an edited Desk reply goes with the edits; a rewritten reply drops the chosen send', async ($, on) => {
  let b = withReply()
  on('fs.stat', () => ({ value: { kind: 'file', size: 1, mtimeMs: Math.random(), isLink: false } }))
  on('fs.read', (_: any, e: any) => ({ value: String(e.path).endsWith('tasks.jsonl') ? '' : String(e.path).includes('bookkeeping') ? '{}' : JSON.stringify(b) }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('tool.call', () => ({ result: {} }))
  await writeHere($)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-emails' })
  await ui.press({ key: 'focus-i2' })
  await ui.input({ key: 'reply-i2', text: 'Hello Kiki,\n\nPaid Friday 11.12.\n\nKristoffer', kind: 'change' })
  await ui.press({ key: 'send-i2' })
  let t = await tray(ui)
  expect(t).toContain('send email 2 with my edits [t-two · reply rp-1]')
  expect(t).toContain('Paid Friday 11.12.')
  // A build rewrites the reply: the chosen send no longer goes, and the card says why.
  b = withReply()
  b.items![1]!.reply = { ...b.items![1]!.reply!, id: 'rp-2', text: 'Hello Kiki, new text' }
  await writeHere($)
  t = await tray(ui)
  expect(t).not.toContain('send email 2')
  expect(t).toContain('rewritten after you chose Send')
  await ui.unmount()
})

test('plain() keeps a reason human: first part, no parentheses or file names', async () => {
  expect(plain('rule is draft: first use under KB rule (old-skill import, not yet verified by the CFO) | Loom not read')).toBe(
    'rule is draft: first use under KB rule',
  )
  expect(plain('daily-run.md 2c rule 3.')).toBe('2c rule 3.')
  expect(actLabel({ rec: 'Close: call booked Wed 09.12 11:00 Oslo' })).toBe('Close thread')
  expect(actLabel({ rec: 'Pay Friday: EUR 1 200 on PI 55' })).toBe('Pay Friday')
  expect(actLabel({ rec: 'Log both as change requests, close both threads', act: 'Log and close' })).toBe('Log and close')
})

test('a reply with an open [KRISS: …] point cannot be sent until it is filled in', async ($, on) => {
  const b = withReply()
  b.items![1] = { ...b.items![1]!, reply: { ...b.items![1]!.reply!, text: 'Hello Kiki,\n\nIt is paid [KRISS: which day?].\n\nKristoffer' } }
  withBrief(on, b)
  await writeHere($)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-emails' })
  await ui.press({ key: 'focus-i2' })
  expect(await ui.find({ type: 'Button', key: 'send-i2' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /Fill in the \[KRISS: …\] point/ })).toBeDefined()
  await ui.input({ key: 'reply-i2', text: 'Hello Kiki,\n\nIt is paid on Friday.\n\nKristoffer', kind: 'change' })
  await ui.press({ key: 'send-i2' })
  expect(await tray(ui)).toContain('send email 2 with my edits [t-two · reply rp-1]')
  await ui.unmount()
})

test('a reply Kriss sends himself (send policy draft): the button only puts it in Gmail as his draft', async ($, on) => {
  const b = withReply()
  b.items![1] = { ...b.items![1]!, reply: { ...b.items![1]!.reply!, level: 'draft' } }
  withBrief(on, b)
  await writeHere($)
  const ui = await $.ui.mount({ ...FULL, surface: 'desktop' })
  await ui.press({ key: 'sec-emails' })
  await ui.press({ key: 'focus-i2' })
  expect(await ui.find({ type: 'Button', key: 'send-i2', label: 'Put in Gmail as my draft' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /You send this kind of email yourself/ })).toBeDefined()
  await ui.press({ key: 'send-i2' })
  const t = await tray(ui)
  expect(t).toContain('put email 2 in Gmail as my draft [t-two · reply rp-1]')
  expect(t).not.toContain('send email 2')
  await ui.unmount()
})
