#!/usr/bin/env python3
"""Data file for the Email brief pane (a Claude Code mod beside the brief chat).

    brief_pane.py write <brief.json>   the brief as the chat composed it -> adds each thread's messages,
                                       draft and Gmail link -> writes the pane's file (below)
    brief_pane.py preview              a preview from the open thread state (ledger.py), for trying the
                                       pane outside a brief; the pane marks it as a preview and sends nothing
    brief_pane.py clear                remove the pane's file
    brief_pane.py refresh              between Desk builds, no model: drop rows whose thread is settled, mark rows
                                       whose thread has mail newer than its recommendation ("changed"), add new
                                       inbox threads as block "new" (not prepared), update the freshness line
    brief_pane.py check <n|thread>     before acting on a row: "unchanged" (exit 0) or "changed: …" (exit 2)
    brief_pane.py changed <n> <text>   mark a row as changed since its recommendation (a Desk session found it)
    brief_pane.py show                 the current rows without mail bodies (for an incremental build)
    brief_pane.py reply <n|thread> <file>
                                       a Desk session about to send row n's reply: writes its text to <file>
                                       and prints its id, the message it answers and the send-reply options
    brief_pane.py rewrite <n|thread> <file>
                                       a Desk session rewrote row n's reply on Kriss's word: the new text goes
                                       on the Desk with a new id (never a Gmail draft)

The pane only reads this file. It never calls Gmail or any script; its buttons send one message of
decisions ("ok 3 [thread]", "send email 4 [thread · reply <id>]") into the brief chat, which carries them out as
if Kriss had typed them.

The file holds email text, so it lives in the cache outside every repo (AGENTS.md §2.1), is overwritten
on every write, and is removed with `clear` when the brief finishes:
  ~/Library/Application Support/kb-kriss/cache/brief/brief.json

Added here: "built_at" (write), "refreshed_at" (write and refresh), "freshness" (one entry per source the
Desk depends on: Desk build, refresh, sort, KB sync, Mac agent, bilag night run, last bookkeeping run,
calendar; each with "at", "ok", "late"). Refresh adds "changed" (text) to rows with newer mail, block "new"
rows with "prepared": false, and "settled" (rows that dropped off since the build).

`brief_id` is "<date>-<kind>" (kind from the input, default "morning"; "preview" for a preview). It stays
the same when the chat writes the file again during one brief (after changing a draft), so the choices
Kriss has made in the pane survive the refresh; `run_id` changes on every write.

Input (written by the brief chat; every field optional unless named):
  {"kind": "desk" (a Desk build, docs/desk-build-run.md) | "morning" | "afternoon" (before 2026-12-08),
   "status": str, "summary": str, "headline": str, "inbox": int,
   "digest": [str] (KB written since the last build), "gaps": [str] (KB gaps that forced a Low),
   "closed":     [{"n": int, "thread": id, "text": str}],
   "items":      [{"n": int (required), "block": high|medium|low|payments|waiting|invoices|stale|kb,
                   "thread": Gmail thread id or "tf:<task id>", "who": str, "ask": str,
                   "rec": str (the recommended action, one line),
                   "detail": str (what exactly is recommended: steps, amounts, who, dates; 2-6 lines),
                   "reason": str (why it is recommended, 1-3 lines),
                   "conf": "H"|"M"|"L", "grounds": str, "why": str (why not High / KB gap),
                   "reply": the reply text (greeting to sign-off, no disclaimer or signature) or
                            {"text": str, "all": bool, "keep": [file names]}: the Desk holds it until Kriss
                            presses Send; no Gmail draft is made before that (Kriss, 2026-12-08). "level": "draft"
                            when the send policy has Kriss send that class himself (Send then makes his draft). This
                            script adds id, to, cc and the message it answers (reply_to, _who, _at),
                   "act": the action button's words, 1-3 ("Close thread", "Pay Friday"); leave it out when
                          the whole proposal is the reply,
                   "draft": a Gmail draft id (rows from before 2026-12-08 only),
                   "send": true when the recommendation is to send the reply,
                   "extra": str (task blocks, price control, as plain text), "hr": true,
                   "area": one of AREAS below (the item's category; the pane groups by it when set),
                   "need": one of NEEDS below (what Kriss has to do; the pane filters on it when set),
                   "urgent": true when it needs Kriss today (email/urgency.md), "urgent_why": str,
                   "rec_msg_at": ms of the newest mail the recommendation rests on (set here from the thread
                   when missing; an incremental build copies it with an unchanged row)}],
   "still_open": [{"thread": id, "who": str, "what": str, "default": str}],
   "fyi":        [{"thread": id, "who": str, "what": str}],
   "rest":       [{"thread": id, "who": str, "what": str}],
   "calendar":   {"as_of": "YYYY-MM-DDTHH:MM", "events": [{"start": "YYYY-MM-DD" or "YYYY-MM-DDTHH:MM",
                  "end": same, "all_day": bool, "title": str, "busy": true for a private calendar,
                  "link": str, "attendees": int, "needs_answer": bool,
                  "prep": str (one line: the open task or email with the same counterpart)}]},
   "task_recs":  {"<task id>": {"rec": str, "conf": "high" | "medium" | "low", "grounds": str}}}

The calendar is the Desk's snapshot of the next 7 days (kb/desk/calendar.md). Events marked "busy" (Kriss's
private calendars) keep only their times: any title, link or attendee count is removed here, so private
events never reach the Desk's file.

AREAS (the pane's category tabs): production, logistics, wholesale, stores, internal, finance,
authorities, systems, other. HR items always show under HR, whatever their area.

NEEDS (the pane's second filter): reply (they wrote, an answer is expected), todo (something to do
outside email: pay, log in, read, decide), followup (Kriss wrote last; waiting on them), close
(FYI or already handled; just confirm). This script adds "last_by" ("me" or "them") and "last_at"
from the thread's newest message, so the pane can say who wrote last.

Threads labelled AI/HR (or items with "hr": true) get no sender, ask or content: "HR matter" and the
Gmail link only (daily-run.md step 3c). Quoted history is cut from each message; at most the last
MAX_MSGS messages of a thread and MAX_CHARS characters of each are kept.
"""
from __future__ import annotations  # venv is Python 3.9

import datetime as dt
import hashlib
import html
import json
import os
import re
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gmail_auth import APP_DIR, gmail_service  # noqa: E402
from gmail_tool import (addresses, attachments, body_text, headers, html_to_text,  # noqa: E402
                        label_map, my_address, new_text, reply_recipients, with_backoff)

OUT_DIR = os.path.join(APP_DIR, "cache", "brief")
OUT = os.environ.get("BRIEF_PANE_OUT") or os.path.join(OUT_DIR, "brief.json")  # env: tests only
MAX_MSGS = 8          # per numbered item
MAX_MSGS_LIST = 3     # per FYI / Rest / Still-open thread
NEW_CAP = 15          # refresh: at most this many new rows between builds; the rest go on Rest
MAX_CHARS = 4000
BLOCKS = ("high", "medium", "low", "payments", "waiting", "invoices", "stale", "kb", "new")
LINK = "https://mail.google.com/mail/u/0/#all/{}"
AREAS = ("production", "logistics", "wholesale", "stores", "internal", "finance", "authorities", "systems", "other")
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
LIVID_KB = os.path.join(os.path.dirname(REPO), "livid-kb", "kb")

# Preview only: a first guess at each thread's area from what the KBs already record (the
# counterpart's Person note `category`, its Organization doc `kind`). The brief chat sets `area`
# itself; this is not the category rule, which is still Kriss's to confirm.
PREVIEW_AREA = {
    "manufacturer": "production", "wholesale-customer": "wholesale", "customer": "wholesale",
    "sales-agent": "wholesale", "3pl-client": "wholesale", "colleague": "internal",
    "board-owner": "internal", "advisor": "authorities", "authority": "authorities",
    "landlord": "stores",
}
NEEDS = ("reply", "todo", "followup", "close")


def now() -> str:
    return dt.datetime.now(dt.timezone.utc).astimezone().isoformat(timespec="seconds")


def clip(text: str, n: int = MAX_CHARS) -> str:
    text = "\n".join(line.rstrip() for line in text.replace("\r\n", "\n").splitlines())
    while "\n\n\n" in text:
        text = text.replace("\n\n\n", "\n\n")
    text = text.strip()
    return text if len(text) <= n else text[:n].rstrip() + "\n[… cut — open in Gmail for the rest]"


def message_text(svc, msg) -> str:
    plain = body_text(svc, msg["id"], msg, "text/plain")
    if plain.strip():
        return new_text(plain)
    return new_text(html_to_text(body_text(svc, msg["id"], msg, "text/html")))


def when(msg) -> str:
    return dt.datetime.fromtimestamp(int(msg["internalDate"]) / 1000).strftime("%a %d.%m %H:%M")


def frontmatter(path: str) -> dict:
    out = {}
    try:
        with open(path, encoding="utf-8", errors="replace") as fh:
            if fh.readline().strip() != "---":
                return out
            for line in fh:
                if line.strip() == "---":
                    break
                if ":" in line and not line.startswith(" "):
                    k, v = line.split(":", 1)
                    out[k.strip()] = v.strip()
    except OSError:
        pass
    return out


def listed(value: str) -> list:
    return [x.strip().strip("'\"").lower() for x in value.strip("[]").split(",") if x.strip()]


def counterpart_index() -> tuple[dict, dict]:
    """email -> Person category (kb-kriss), domain -> Organization kind (livid-kb)."""
    people, orgs = {}, {}
    pdir = os.path.join(REPO, "kb", "people")
    for name in os.listdir(pdir) if os.path.isdir(pdir) else []:
        fm = frontmatter(os.path.join(pdir, name))
        for e in listed(fm.get("emails", "")):
            people[e] = fm.get("category", "")
    odir = os.path.join(LIVID_KB, "organizations")
    for root, _, files in os.walk(odir):
        for name in files:
            if not name.endswith(".md"):
                continue
            fm = frontmatter(os.path.join(root, name))
            for d in listed(fm.get("email_domains", "")):
                orgs[d] = fm.get("kind", "")
    return people, orgs


class Fetcher:
    def __init__(self):
        self.svc = gmail_service()
        self.me = my_address(self.svc)
        self.hr_label = label_map(self.svc).get("AI/HR")
        self.drafts = {}  # message id -> draft id
        page = None
        while True:
            r = with_backoff(self.svc.users().drafts().list(userId="me", maxResults=500, pageToken=page))
            for d in r.get("drafts", []):
                self.drafts[d["message"]["id"]] = d["id"]
            page = r.get("nextPageToken")
            if not page:
                break

    def thread(self, tid: str, max_msgs: int, hr: bool = False) -> dict:
        out = {"link": LINK.format(tid)}
        try:
            t = with_backoff(self.svc.users().threads().get(userId="me", id=tid, format="full"))
        except Exception as exc:  # noqa: BLE001 — a missing thread must not stop the brief
            out["error"] = f"could not read the thread ({type(exc).__name__})"
            return out
        msgs = t.get("messages", [])
        if hr or any(self.hr_label and self.hr_label in m.get("labelIds", []) for m in msgs):
            out["hr"] = True
            return out
        real = [m for m in msgs if "DRAFT" not in m.get("labelIds", [])]
        drafts = [m for m in msgs if "DRAFT" in m.get("labelIds", [])]
        if real:
            out["subject"] = headers(real[0]).get("subject", "")
            out["last_ts"] = int(real[-1]["internalDate"])
            # What a Desk reply answers: the newest real message (removed again before the file is saved).
            out["_newest"] = [{"id": m["id"], "h": headers(m), "date": when(m)} for m in reversed(real[-12:])]
        if max_msgs <= 0:  # link and subject only (Closed for you)
            return out
        out["earlier"] = max(0, len(real) - max_msgs)
        out["messages"] = []
        for m in real[-max_msgs:]:
            h = headers(m)
            out["messages"].append({
                "from": h.get("from", ""), "to": h.get("to", ""), "cc": h.get("cc", ""),
                "date": when(m), "text": clip(message_text(self.svc, m)),
                "files": [p["filename"] for p in attachments(m)],
                "unread": "UNREAD" in m.get("labelIds", []),
            })
        out["drafts"] = []
        for m in drafts:
            h = headers(m)
            out["drafts"].append({
                "id": self.drafts.get(m["id"], ""), "to": h.get("to", ""), "cc": h.get("cc", ""),
                "subject": h.get("subject", ""), "text": clip(message_text(self.svc, m)),
                "files": [p["filename"] for p in attachments(m)],
            })
        return out

    def latest(self, tid: str) -> dict:
        """The thread's newest real message, cheaply (metadata only): ts (ms), who, snippet, labels."""
        try:
            t = with_backoff(self.svc.users().threads().get(
                userId="me", id=tid, format="metadata", metadataHeaders=["From", "Subject"]))
        except Exception as exc:  # noqa: BLE001
            return {"error": type(exc).__name__}
        real = [m for m in t.get("messages", []) if "DRAFT" not in m.get("labelIds", [])]
        if not real:
            return {"ts": 0, "labels": []}
        m = real[-1]
        h = headers(m)
        labels = sorted({lab for x in real for lab in x.get("labelIds", [])})
        return {"ts": int(m["internalDate"]), "who": h.get("from", ""), "date": when(m),
                "snippet": html.unescape(m.get("snippet", ""))[:140], "labels": labels,
                "subject": headers(real[0]).get("subject", ""),
                "mine": any(a.lower() == self.me for _, a in addresses(h.get("from", "")))}

    def inbox(self) -> list:
        ids, page = [], None
        while True:
            r = with_backoff(self.svc.users().threads().list(userId="me", q="in:inbox", maxResults=500, pageToken=page))
            ids += [t["id"] for t in r.get("threads", [])]
            page = r.get("nextPageToken")
            if not page:
                return ids


AUTOMATED = re.compile(r"no-?reply|do-?not-?reply|notifications?@|notify@|sharing@superhuman|mailer-daemon|postmaster|"
                       r"calendar-notification|@docs\.google\.com", re.I)


def name_of(header: str) -> str:
    pairs = addresses(header)
    return (pairs[0][0] or pairs[0][1]) if pairs else header


def desk_reply(given, newest: dict | None, me: str, item: dict) -> dict:
    """The reply the Desk holds for a row (Kriss, 2026-12-08: no Gmail draft before Send).

    `given` is the build's text, or a reply object copied from the current Desk (incremental build,
    `show`), with optional `all` and `keep`. Who it goes to and which message it answers come from the
    thread's newest message, worked out as gmail_tool.py send-reply will (reply_recipients). `id` is a
    hash of the text and that message: it changes when either does, so a Send Kriss chose for an older
    text is not carried out."""
    if isinstance(given, str):
        given = {"text": given}
    if not isinstance(given, dict):
        return {}
    text = (given.get("text") or "").strip()
    if not text or not newest:
        return {}
    # The message answered: the build's `reply_to` when it names one in the thread, else the newest
    # message from a person (not a no-reply or notification sender such as Superhuman's sharing note).
    # `seen` is the newest message of all: send-reply refuses if anything arrives after it.
    picked = next((m for m in newest if m["id"] == given.get("reply_to")), None) \
        or next((m for m in newest if not AUTOMATED.search(m["h"].get("from", ""))), None)
    if not picked:
        return {}
    everyone = bool(given.get("all"))
    to, cc = reply_recipients(picked["h"], me, everyone)
    if not to:
        return {}
    fmt = lambda pairs: ", ".join(f"{n} <{a}>" if n else a for n, a in pairs)  # noqa: E731
    seen = newest[0]["id"]
    out = {
        "id": "",
        "text": text, "to": fmt(to), "reply_to": picked["id"], "seen": seen,
        "reply_to_who": name_of(picked["h"].get("from", "")), "reply_to_at": picked.get("date", ""),
    }
    out["id"] = reply_id({**out, "all": everyone, "keep": given.get("keep")})
    if cc:
        out["cc"] = fmt(cc)
    if everyone:
        out["all"] = True
    if given.get("keep"):
        out["keep"] = list(given["keep"])
    if given.get("level") == "draft":
        out["level"] = "draft"
        out["id"] = reply_id(out)
    return out


def reply_id(r: dict) -> str:
    """The reply's id: changes with its text, the message it answers, the newest message seen, reply-all,
    the files kept and whether Kriss sends it himself, so a Send chosen for another version is refused."""
    lvl = "\ndraft" if r.get("level") == "draft" else ""
    return hashlib.sha256(f"{r['reply_to']}\n{r['seen']}\n{bool(r.get('all'))}\n{r.get('keep') or []}\n{r['text']}{lvl}".encode()).hexdigest()[:10]


def guess_area(item: dict, me: str, people: dict, orgs: dict) -> str:
    """Preview only: the area the KBs suggest for the newest counterpart in the thread."""
    if (item.get("kind") or "").startswith("tf-") or item.get("thread", "").startswith("tf:"):
        return "production"
    outside = False
    for m in reversed(item.get("messages", [])):
        for _, addr in addresses(m.get("from", ""), m.get("to", ""), m.get("cc", "")):
            addr = addr.lower()
            if addr == me:
                continue
            cat = people.get(addr) or orgs.get(addr.split("@")[-1], "")
            area = PREVIEW_AREA.get(cat, "")
            if area and area != "internal":
                return area
            if area != "internal":
                outside = True  # someone outside the team the KBs can't place
    # Internal only when everyone in the thread is a colleague.
    return "other" if outside or not item.get("messages") else "internal"


def guess_need(item: dict) -> str:
    """Preview only: a first guess at what Kriss has to do, from the ledger label and kind, the
    recommendation's first word and who wrote last. The brief chat sets `need` itself once the
    brief format says so; this is not that rule."""
    label = (item.get("label") or "").replace("AI/", "")
    kind = (item.get("kind") or "").lower()
    rec = (item.get("rec") or "").strip().lower()
    if label in ("FYI", "Noise") or kind.startswith(("close", "fyi", "noise")) or rec.startswith(("close", "archive")):
        return "close"
    if label == "Waiting" or item.get("block") == "waiting":
        return "followup"
    if label in ("Action", "Task", "Invoice", "Payments") or item.get("block") == "payments" \
            or any(w in kind for w in ("authority", "payment", "collection", "alert", "task")) \
            or rec.startswith(("pay", "open altinn", "log in", "read", "file", "forward")):
        return "todo"
    return "followup" if item.get("last_by") == "me" else "reply"


def clean_calendar(brief: dict) -> None:
    """Private calendars are busy/free only (kb/desk/calendar.md rule 2): keep the times, drop the rest."""
    cal = brief.get("calendar")
    if not isinstance(cal, dict):
        brief.pop("calendar", None)
        return
    events = []
    for ev in cal.get("events", []):
        if not isinstance(ev, dict) or not ev.get("start"):
            continue
        if ev.get("busy"):
            ev = {**{k: ev[k] for k in ("start", "end", "all_day") if k in ev}, "busy": True}
        events.append(ev)
    brief["calendar"] = {"as_of": cal.get("as_of") or now()[:16], "events": events}


def enrich(brief: dict, preview: bool = False) -> dict:
    clean_calendar(brief)
    f = Fetcher()
    people, orgs = counterpart_index() if preview else ({}, {})
    for it in brief.get("items", []):
        if it.get("block") not in BLOCKS:
            it["block"] = {"H": "high", "M": "medium"}.get(it.get("conf"), "low")
        tid = it.get("thread", "")
        if tid and not tid.startswith("tf:"):
            it.update(f.thread(tid, MAX_MSGS, hr=bool(it.get("hr"))))
        newest = it.pop("_newest", None)
        if it.get("hr"):
            for k in ("who", "ask", "subject", "messages", "drafts", "reply"):
                it.pop(k, None)
            it["who"] = "HR matter"
        elif it.get("reply"):
            it["reply"] = desk_reply(it["reply"], newest, f.me, it)
            if not it["reply"]:
                it.pop("reply")
        if it.get("last_ts") and not it.get("rec_msg_at"):
            it["rec_msg_at"] = it["last_ts"]   # the mail the recommendation rests on
        if it.get("messages"):
            last = it["messages"][-1]
            mine = any(a.lower() == f.me for _, a in addresses(last.get("from", "")))
            it["last_by"], it["last_at"] = ("me" if mine else "them"), last.get("date", "")
        if preview and not it.get("area"):
            it["area"] = guess_area(it, f.me, people, orgs)
        if it.get("area") and it["area"] not in AREAS:
            it["area"] = "other"
        if preview and not it.get("need") and not it.get("hr"):
            it["need"] = guess_need(it)
        if it.get("need") and it["need"] not in NEEDS:
            it.pop("need")
        it.pop("kind", None)
        it.pop("label", None)
    for key in ("still_open", "fyi", "rest", "closed"):
        for row in brief.get(key, []):
            tid = row.get("thread", "")
            if tid and not tid.startswith("tf:"):
                row.update(f.thread(tid, MAX_MSGS_LIST if key != "closed" else 0))
                if row.get("hr"):
                    row["who"], row["what"], row["text"] = "HR matter", "", ""
    return brief


def save(brief: dict, preview: bool = False, refreshed: bool = False):
    for key in ("items", "still_open", "fyi", "rest", "closed"):
        for row in brief.get(key, []) or []:
            if isinstance(row, dict):
                row.pop("_newest", None)  # internal to one write, never in the file
    today = dt.date.today().isoformat()
    kind = "preview" if preview else (brief.get("kind") or "morning")
    stamp = now()
    if refreshed:
        brief["refreshed_at"] = stamp
    else:
        brief.update({"built_at": stamp, "refreshed_at": stamp, "date": today, "brief_id": f"{today}-{kind}"})
    brief.update({
        "version": 1,
        "run_id": dt.datetime.now().strftime("%Y%m%d-%H%M%S"),
        "written_at": brief.get("built_at") or brief.get("written_at") or stamp,
        "preview": preview,
    })
    brief["freshness"] = freshness(brief)
    os.makedirs(OUT_DIR, exist_ok=True)
    tmp = OUT + ".tmp"
    with open(tmp, "w") as fh:
        json.dump(brief, fh, ensure_ascii=False)
    os.replace(tmp, OUT)
    n = len(brief.get("items", []))
    size = os.path.getsize(OUT) // 1024
    print(f"brief pane: {n} items, {size} KB, brief {brief['brief_id']}, run {brief['run_id']}{' (preview)' if preview else ''} -> {OUT}")


# ---------- Desk: refresh between builds, check before acting, freshness (docs/desk-session.md) ----------

KB_LOG = os.path.join(REPO, "kb", "log.md")
BOOK_DATA = os.path.join(os.path.dirname(REPO), "livid-kb", "data", "bookkeeping")
BOOK_LOG = os.path.expanduser("~/livid-bookkeeping/reports/log.md")


def _local(ts: dt.datetime) -> str:
    return ts.astimezone().isoformat(timespec="minutes")


def _age_late(at: str, hours: float, office_only: bool = True) -> bool:
    """Late when older than `hours`; office_only: only judged on weekdays 07-18 (runs are weekday)."""
    try:
        t = dt.datetime.fromisoformat(at)
    except ValueError:
        return False
    n = dt.datetime.now().astimezone()
    if t.tzinfo is None:
        t = t.astimezone()
    if office_only and (n.weekday() > 4 or not 7 <= n.hour < 18):
        return False
    return (n - t).total_seconds() > hours * 3600


def freshness(brief: dict) -> list:
    """One entry per source the Desk depends on: when it last ran, whether it was ok, whether it is late."""
    out = []

    def add(key, label, at, ok=True, late_h=None, office=True, note=""):
        if not at:
            out.append({"key": key, "label": label, "at": "", "ok": False, "late": True, "note": note or "never seen"})
            return
        out.append({"key": key, "label": label, "at": at, "ok": ok,
                    "late": bool(late_h) and _age_late(at, late_h, office), "note": note})

    add("build", "Desk built", brief.get("built_at") or brief.get("written_at", ""), late_h=6)
    add("refresh", "refreshed", brief.get("refreshed_at", ""), late_h=1)
    sort = sync = None
    try:
        with open(KB_LOG, encoding="utf-8") as fh:
            for line in fh:
                if sort is None:
                    m = re.search(r"Email sort \(cloud (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})\)", line)
                    if m:
                        sort = (f"{m[1]}T{m[2]}", "✗" not in line.split(":", 2)[-1][:400])
                if sync is None:
                    m = re.search(r"Email KB sync(?: and drafts)? \(cloud (\d{4}-\d{2}-\d{2})(?: (\d{2}:\d{2}))?\)", line)
                    if m:
                        sync = (f"{m[1]}T{m[2] or '07:02'}", "✗" not in line[:600])
                if sort and sync:
                    break
    except OSError:
        pass
    add("sort", "sort", (sort or ("", False))[0], ok=bool(sort and sort[1]), late_h=4)
    add("sync", "KB sync", (sync or ("", False))[0], ok=bool(sync and sync[1]), late_h=8)
    app = APP_DIR
    try:
        with open(os.path.join(app, "mac-agent-last-run")) as fh:
            at = _local(dt.datetime.fromtimestamp(int(fh.read().strip())))
        alert = os.path.exists(os.path.join(app, "mac-agent-alert"))
        add("mac", "Mac agent", at, ok=not alert, late_h=3, note="alert" if alert else "")
    except (OSError, ValueError):
        add("mac", "Mac agent", "")
    gen = []
    for ent in ("jeans", "retail"):
        try:
            with open(os.path.join(BOOK_DATA, ent, "proposals.json")) as fh:
                g = json.load(fh).get("generated", "")
            if g:
                gen.append(g if "+" in g[10:] else _local(dt.datetime.fromisoformat(g)))
        except (OSError, ValueError):
            pass
    add("bilag", "bilag proposals", min(gen) if gen else "", late_h=30, office=False)
    try:
        with open(BOOK_LOG, encoding="utf-8") as fh:
            last = [ln for ln in fh if re.match(r"-? ?\d{4}-\d{2}-\d{2} \d{2}:\d{2} ", ln.strip())]
        if last:
            m = re.match(r"-? ?(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) ([^:]+):\s*(\S+)", last[-1].strip())
            if m and (dt.date.today() - dt.date.fromisoformat(m[1])).days <= 7:
                add("books", m[3].strip(), _local(dt.datetime.fromisoformat(f"{m[1]}T{m[2]}")),
                    ok=m[4].lower().startswith(("finished", "done", "ok")), note=m[4])
    except OSError:
        pass
    cal = brief.get("calendar") or {}
    if cal.get("as_of"):
        add("calendar", "calendar", cal["as_of"], late_h=8)
    return out


def load_current() -> dict:
    if not os.path.exists(OUT):
        sys.exit("no Desk file yet: run a Desk build (docs/desk-build-run.md)")
    with open(OUT) as fh:
        return json.load(fh)


def current_run_id():
    try:
        with open(OUT) as fh:
            return json.load(fh).get("run_id")
    except (OSError, ValueError):
        return None


def open_ledger() -> dict:
    ledger = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ledger.py")
    r = subprocess.run([sys.executable, ledger, "thread-get", "--open"], capture_output=True, text=True, check=True)
    rows = [json.loads(line) for line in r.stdout.splitlines() if line.strip()]
    return {s["thread"]: s for s in rows if s.get("thread")}


def short_who(frm: str) -> str:
    name = re.sub(r"\s*<.*>", "", frm).strip('" ')
    return name or frm.strip("<> ")


def find_item(brief: dict, ref: str) -> dict:
    for it in brief.get("items", []):
        if str(it.get("n")) == ref or it.get("thread") == ref:
            return it
    sys.exit(f"no row {ref} on the Desk")


def refresh() -> None:
    """Between builds, no model: drop settled rows, mark rows with newer mail, add new inbox threads."""
    brief = load_current()
    run_id = brief.get("run_id")
    if brief.get("date") != dt.date.today().isoformat():
        print("the Desk file is from an earlier day: run a Desk build first; only the freshness line is updated")
        save(brief, refreshed=True)
        return
    f = Fetcher()
    state = open_ledger()
    try:  # rows from a file written before rec_msg_at existed: the build time is the baseline
        built_ms = int(dt.datetime.fromisoformat(brief.get("built_at") or brief.get("written_at")).timestamp() * 1000)
    except (TypeError, ValueError):
        built_ms = 0
    inbox = set(f.inbox())
    gone, changed, added = [], [], []
    keep = []
    for it in brief.get("items", []):
        tid = it.get("thread", "")
        if tid.startswith("tf:"):
            if tid in state:
                keep.append(it)
            else:
                gone.append(it)
            continue
        if not tid:
            keep.append(it)
            continue
        if tid not in state and tid not in inbox:
            gone.append(it)
            continue
        lt = f.latest(tid)
        if lt.get("ts") and lt["ts"] > int(it.get("rec_msg_at") or built_ms) and not it.get("hr"):
            who = short_who(lt.get("who", ""))
            it["changed"] = f"new mail {lt['date']} from {'you' if lt.get('mine') else who}: {lt.get('snippet', '')[:90]}"
            for k in ("messages", "drafts"):
                it.pop(k, None)
            it.update(f.thread(tid, MAX_MSGS))
            it.pop("_newest", None)  # the reply keeps the message it was written for; the card warns
            mine = lt.get("mine")
            it["last_by"], it["last_at"] = ("me" if mine else "them"), lt.get("date", "")
            changed.append(it)
        keep.append(it)
    for key in ("still_open", "rest", "fyi"):
        brief[key] = [r for r in brief.get(key, []) if not r.get("thread") or r["thread"] in inbox or r["thread"] in state]
    for row in gone:
        brief.setdefault("settled", []).append({"thread": row.get("thread", ""), "who": row.get("who", ""),
                                                "text": row.get("rec", ""), "at": now()[11:16]})
    on_desk = {x.get("thread") for k in ("items", "still_open", "rest", "fyi") for x in brief.get(k, [])}
    on_desk |= {x.get("thread") for x in keep}
    people, orgs = counterpart_index()
    # New rows: only inbox threads with mail after the build (the build left the others out on purpose:
    # hidden, later, kept or on Rest). A thread the sort has not classified yet (no state line) shows
    # sender, subject and link only: its content may be private or HR until the sort labels it.
    work = ("Urgent", "Reply", "Action", "Task", "Payments", "Invoice")
    n = max([int(x.get("n", 0)) for x in keep + gone] + [int(brief.get("n_max", 0))])
    for tid in sorted(inbox - on_desk):
        lt = f.latest(tid)
        if not lt.get("ts") or lt["ts"] <= built_ms:
            continue
        s = state.get(tid, {})
        cls = (s.get("label") or s.get("class") or "").replace("AI/", "")
        if cls == "HR" or (f.hr_label and f.hr_label in lt.get("labels", [])):
            continue
        who = s.get("who") or short_who(lt.get("who", ""))
        if not s:
            brief.setdefault("rest", []).append({"thread": tid, "who": who, "what": lt.get("subject", ""),
                                                 "link": LINK.format(tid), "unsorted": True})
            continue
        if cls not in work or len(added) >= NEW_CAP:
            row = {"thread": tid, "who": who, "what": s.get("ask") or lt.get("subject", "")}
            row.update(f.thread(tid, MAX_MSGS_LIST))
            brief.setdefault("rest", []).append(row)
            continue
        n += 1
        it = {"n": n, "block": "new", "thread": tid, "who": who,
              "ask": s.get("ask") or lt.get("subject", ""), "rec": s.get("rec", ""),
              "conf": s.get("conf", "L"), "grounds": s.get("grounds", ""),
              "why": "not prepared yet: the next Desk build checks it", "prepared": False,
              "kind": s.get("kind", ""), "label": cls, "urgent": cls == "Urgent"}
        it.update(f.thread(tid, MAX_MSGS))
        it["rec_msg_at"] = it.get("last_ts", 0)
        if it.get("messages"):
            last = it["messages"][-1]
            mine = any(a.lower() == f.me for _, a in addresses(last.get("from", "")))
            it["last_by"], it["last_at"] = ("me" if mine else "them"), last.get("date", "")
        it["area"] = guess_area(it, f.me, people, orgs)
        it["need"] = guess_need(it)
        it.pop("kind", None)
        it.pop("label", None)
        added.append(it)
    brief["n_max"] = n
    brief["items"] = keep + added
    brief["inbox"] = len(inbox)
    if current_run_id() != run_id:
        print("refresh: skipped, the Desk was written meanwhile (a build or a Desk session); the next refresh runs on it")
        return
    save(brief, refreshed=True)
    print(f"refresh: {len(gone)} settled, {len(changed)} changed, {len(added)} new, inbox {len(inbox)}")
    for it in changed:
        print(f"  changed {it['n']}: {it['changed']}")


def check(ref: str) -> None:
    """Before acting on a row: has its thread had mail since the recommendation?"""
    brief = load_current()
    it = find_item(brief, ref)
    tid = it.get("thread", "")
    if not tid or tid.startswith("tf:"):
        print("unchanged (no Gmail thread: check its system)")
        return
    lt = Fetcher().latest(tid)
    if lt.get("error"):
        print(f"unknown: could not read the thread ({lt['error']})")
        sys.exit(3)
    try:
        built_ms = int(dt.datetime.fromisoformat(brief.get("built_at") or brief.get("written_at")).timestamp() * 1000)
    except (TypeError, ValueError):
        built_ms = 0
    base = int(it.get("rec_msg_at") or built_ms)
    if lt.get("ts", 0) > base:
        who = "you" if lt.get("mine") else short_who(lt.get("who", ""))
        print(f"changed: {lt['date']} {who}: {lt.get('snippet', '')[:120]}")
        sys.exit(2)
    print("unchanged")


def reply_out(ref: str, out_file: str) -> None:
    """For a Desk session about to send row <ref>'s reply: write the text to <out_file> and print the
    reply's id, the message it answers and the send-reply options as one JSON line."""
    it = find_item(load_current(), ref)
    r = it.get("reply")
    if not r or it.get("hr"):
        sys.exit(f"row {ref} has no Desk reply")
    with open(out_file, "w") as fh:
        fh.write(r["text"].rstrip() + "\n")
    print(json.dumps({"n": it.get("n"), "thread": it.get("thread"), "id": r["id"], "reply_to": r.get("reply_to"),
                      "seen": r.get("seen"), "level": r.get("level", "send"),
                      "to": r.get("to"), "cc": r.get("cc", ""), "all": bool(r.get("all")), "keep": r.get("keep") or [],
                      "file": out_file}, ensure_ascii=False))


def rewrite(ref: str, text_file: str) -> None:
    """A Desk session rewrote row <ref>'s reply (Kriss asked for changes): put the new text on the Desk,
    with a new id, so a Send he chose for the old text is not carried out. Never a Gmail draft."""
    brief = load_current()
    it = find_item(brief, ref)
    r = it.get("reply")
    if not r or it.get("hr"):
        sys.exit(f"row {ref} has no Desk reply to rewrite")
    text = open(text_file).read().strip()
    if not text:
        sys.exit("the new text is empty")
    r["text"] = text
    r["id"] = reply_id(r)
    save(brief, refreshed=True)
    print(json.dumps({"n": it.get("n"), "id": r["id"]}))


def mark_changed(ref: str, text: str) -> None:
    brief = load_current()
    find_item(brief, ref)["changed"] = text
    save(brief, refreshed=True)


def show() -> None:
    """The current rows without mail bodies, for an incremental build."""
    brief = load_current()
    slim = {k: v for k, v in brief.items() if k not in ("items", "still_open", "rest", "fyi", "closed", "settled")}
    print(json.dumps(slim, ensure_ascii=False))
    for it in brief.get("items", []):
        print(json.dumps({k: v for k, v in it.items() if k not in ("messages", "drafts")}, ensure_ascii=False))


def from_ledger() -> dict:
    """A preview brief from the open thread state: blocks by confidence, numbered in order."""
    ledger = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ledger.py")
    r = subprocess.run([sys.executable, ledger, "thread-get", "--open"], capture_output=True, text=True, check=True)
    rows = [json.loads(line) for line in r.stdout.splitlines() if line.strip()]
    order = {"H": 0, "M": 1, "L": 2}
    urgent = lambda s: s.get("class") == "Urgent" or (s.get("label") or "").endswith("Urgent")  # noqa: E731
    rows.sort(key=lambda s: (not urgent(s), order.get(s.get("conf"), 3), s.get("last_msg_at", "")))
    items = []
    for s in rows:
        label = (s.get("label") or "").replace("AI/", "")
        block = {"Payments": "payments", "Waiting": "waiting", "Invoice": "invoices"}.get(label) \
            or {"H": "high", "M": "medium"}.get(s.get("conf"), "low")
        items.append({
            "n": len(items) + 1, "block": block, "thread": s["thread"],
            "who": s.get("who", ""), "ask": s.get("ask", "") or s.get("state", ""),
            "rec": s.get("rec", ""), "conf": s.get("conf", "L"), "grounds": s.get("grounds", ""),
            "why": "" if s.get("conf") == "H" else ("needs a check" if s.get("conf") == "M" else "no recommendation yet"),
            "draft": s.get("draft", ""), "hr": label == "HR", "kind": s.get("kind", ""), "label": label,
            "urgent": label == "Urgent" or s.get("class") == "Urgent",
            "urgent_why": s.get("deadline") or ("labelled AI/Urgent" if label == "Urgent" or s.get("class") == "Urgent" else ""),
        })
        if len(items) >= 25:
            break
    return {
        "status": "Preview built from the open thread state (ledger.py) — not a brief run.",
        "summary": f"{len(items)} open threads with a state line",
        "items": items,
    }


def main():
    if len(sys.argv) < 2 or sys.argv[1] not in ("write", "preview", "clear", "refresh", "check", "changed", "show", "reply", "rewrite"):
        sys.exit(__doc__)
    cmd = sys.argv[1]
    if cmd == "refresh":
        return refresh()
    if cmd == "show":
        return show()
    if cmd == "check":
        if len(sys.argv) < 3:
            sys.exit("usage: brief_pane.py check <n|thread>")
        return check(sys.argv[2])
    if cmd == "rewrite":
        if len(sys.argv) != 4:
            sys.exit("usage: brief_pane.py rewrite <n|thread> <text file>")
        return rewrite(sys.argv[2], sys.argv[3])
    if cmd == "reply":
        if len(sys.argv) < 4:
            sys.exit("usage: brief_pane.py reply <n|thread> <out-file>")
        return reply_out(sys.argv[2], sys.argv[3])
    if cmd == "changed":
        if len(sys.argv) < 4:
            sys.exit("usage: brief_pane.py changed <n|thread> <what changed>")
        return mark_changed(sys.argv[2], " ".join(sys.argv[3:]))
    if cmd == "clear":
        if os.path.exists(OUT):
            os.remove(OUT)
        print("brief pane: cleared")
        return
    if cmd == "write":
        if len(sys.argv) < 3:
            sys.exit("usage: brief_pane.py write <brief.json>")
        with open(sys.argv[2]) as fh:
            brief = json.load(fh)
        missing = [i for i, it in enumerate(brief.get("items", [])) if "n" not in it]
        if missing:
            sys.exit(f"items without 'n': {missing}")
        save(enrich(brief))
    else:
        save(enrich(from_ledger(), preview=True), preview=True)


if __name__ == "__main__":
    main()
