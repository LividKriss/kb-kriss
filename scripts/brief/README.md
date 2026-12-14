# Brief screen

A local full-screen display for the morning brief. Kriss talks with the brief chat in Claude's voice mode; the chat drives this screen with `scripts/brief/deck`. The page has no buttons and takes no input: it only shows. What goes on the screen and in what order is in `kb/email/brief.md` (*Screen*); how the run uses it is in `docs/brief-run.md`.

- Server: `deck.py serve`, stdlib Python on `127.0.0.1:8791`. It pushes every change to the page at once (server-sent events, about 20–60 ms from command to screen).
- Window: its own Chrome instance (separate profile in Application Support), app mode, full screen. `deck start` opens it only if no window is connected.
- Data: `~/Library/Application Support/kb-kriss/brief/` (`deck.json`, `state.json`, `files/`, `server.log`). Never in the repo: it holds raw mail, and `deck stop` deletes it after each brief.
- `/cmd` refuses requests from web pages (any `Origin` header), so only the `deck` command drives the screen.
- **Pilot from 2026-12-14:** voice mode with the screen in front is not yet tested on a real brief.
- PDFs are rendered to page images at `deck load` by `pdfpages.swift` (PDFKit; compiled to `brief/bin/` on first use), images by `sips`, other files by Quick Look's first-page picture. The page preloads every image, so showing one has no wait.
- After a change to `viewer.html` the open window reloads by itself on the next command. After a change to `deck.py`, run `deck restart`.

## Commands

```
deck start [--no-window] | restart | status
deck stop [--keep]                           also deletes the deck and attachments unless --keep
deck load FILE.json
deck go N|next|prev|first|last|overview      N = the row number Kriss hears; a group row goes to its group slide
deck show slide|message|reply|thread|sources|attachment [K [PAGE]]
deck page N|next|prev · deck zoom in|out|fit · deck scroll down|up|top
deck mark N[,N|N-M] done|sent|later|task|skip|open [NOTE]
deck update N FILE.json                      merge fields into slide N (a rewritten reply, a new fact)
deck job ID "label" [--done|--failed] [--note TEXT]
deck note "text"                             one short line at the bottom ("" clears)
```

## Deck format

```json
{"title": "Morning brief", "slides": [
  {"kind": "cover", "section": "Morning brief", "who": "Tuesday 15 December", "title": "Good morning",
   "subtitle": "one sentence: the most important thing today",
   "stats": [{"value": "17", "label": "Items"}, {"value": "6", "label": "High"}]},
  {"kind": "group", "section": "Quick approvals", "title": "Shipping updates", "subtitle": "4 items, all High. Say **ok all** or name the ones to hold.",
   "items": [{"n": 1, "who": "Stork", "what": "MO-SS27-06 ships 18.12", "rec": "Note new date, close", "conf": "high"}]},
  {"kind": "item", "n": 5, "section": "Replies", "who": "Walter Manfroi · Blue.Men", "title": "What it is, in one line",
   "meta": "11 Dec · 8 messages", "link": "https://mail.google.com/mail/u/0/#all/<thread>",
   "rec": {"conf": "Medium", "short": "what keeps it from High", "text": "The recommendation, starting with a verb", "why": "One or two plain sentences."},
   "points": ["at most 3 key facts"],
   "attachments": [{"src": "/absolute/path/file.pdf", "name": "file.pdf"}],
   "message": {"from": "Walter Manfroi", "date": "11 Dec 19:51", "body": "newest message from a person, plain text"},
   "thread": [{"from": "", "date": "", "body": ""}],
   "reply": {"to": "Walter", "note": "", "body": "full reply text with [KRISS: …] points"},
   "sources": [{"label": "KB", "text": "organizations/suppliers/blue-men.md (draft)"}]},
  {"kind": "text", "section": "Wrap-up", "title": "That's everything", "points": ["…"]}
]}
```

Only `title` is required. `id` defaults to `s<position>`; `n` must be unique across the deck (slides and group rows). `**bold**` works in titles, recommendations and points. `src` paths are read at `deck load` and never reach the page.
