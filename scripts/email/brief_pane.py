#!/usr/bin/env python3
"""Data file for the Email brief pane (a Claude Code mod beside the brief chat).

    brief_pane.py write <brief.json>   the brief as the chat composed it -> adds each thread's messages,
                                       draft and Gmail link -> writes the pane's file (below)
    brief_pane.py preview              a preview from the open thread state (ledger.py), for trying the
                                       pane outside a brief; the pane marks it as a preview and sends nothing
    brief_pane.py clear                remove the pane's file

The pane only reads this file. It never calls Gmail or any script; its buttons send one message of
decisions ("ok 3 [thread]", "send 4 [thread, draft]") into the brief chat, which carries them out as
if Kriss had typed them.

The file holds email text, so it lives in the cache outside every repo (AGENTS.md §2.1), is overwritten
on every write, and is removed with `clear` when the brief finishes:
  ~/Library/Application Support/kb-kriss/cache/brief/brief.json

`brief_id` is "<date>-<kind>" (kind from the input, default "morning"; "preview" for a preview). It stays
the same when the chat writes the file again during one brief (after changing a draft), so the choices
Kriss has made in the pane survive the refresh; `run_id` changes on every write.

Input (written by the brief chat; every field optional unless named):
  {"kind": "morning"|"afternoon", "status": str, "summary": str, "headline": str, "inbox": int,
   "closed":     [{"n": int, "thread": id, "text": str}],
   "items":      [{"n": int (required), "block": high|medium|low|payments|waiting|invoices|stale|kb,
                   "thread": Gmail thread id or "tf:<task id>", "who": str, "ask": str,
                   "rec": str (the recommended action, one line),
                   "detail": str (what exactly is recommended: steps, amounts, who, dates; 2-6 lines),
                   "reason": str (why it is recommended, 1-3 lines),
                   "conf": "H"|"M"|"L", "grounds": str, "why": str (why not High / KB gap),
                   "draft": draft id, "send": true when the recommendation is to send that draft,
                   "extra": str (task blocks, price control, as plain text), "hr": true,
                   "area": one of AREAS below (the item's category; the pane groups by it when set),
                   "need": one of NEEDS below (what Kriss has to do; the pane filters on it when set),
                   "urgent": true when it needs Kriss today (email/urgency.md), "urgent_why": str}],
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
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gmail_auth import APP_DIR, gmail_service  # noqa: E402
from gmail_tool import (addresses, attachments, body_text, headers, html_to_text,  # noqa: E402
                        label_map, my_address, new_text, with_backoff)

OUT_DIR = os.path.join(APP_DIR, "cache", "brief")
OUT = os.path.join(OUT_DIR, "brief.json")
MAX_MSGS = 8          # per numbered item
MAX_MSGS_LIST = 3     # per FYI / Rest / Still-open thread
MAX_CHARS = 4000
BLOCKS = ("high", "medium", "low", "payments", "waiting", "invoices", "stale", "kb")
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
        if it.get("hr"):
            for k in ("who", "ask", "subject", "messages", "drafts"):
                it.pop(k, None)
            it["who"] = "HR matter"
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


def save(brief: dict, preview: bool = False):
    today = dt.date.today().isoformat()
    kind = "preview" if preview else (brief.get("kind") or "morning")
    brief.update({
        "version": 1,
        "date": today,
        "brief_id": f"{today}-{kind}",
        "run_id": dt.datetime.now().strftime("%Y%m%d-%H%M%S"),
        "written_at": now(),
        "preview": preview,
    })
    os.makedirs(OUT_DIR, exist_ok=True)
    tmp = OUT + ".tmp"
    with open(tmp, "w") as fh:
        json.dump(brief, fh, ensure_ascii=False)
    os.replace(tmp, OUT)
    n = len(brief.get("items", []))
    size = os.path.getsize(OUT) // 1024
    print(f"brief pane: {n} items, {size} KB, brief {brief['brief_id']}, run {brief['run_id']}{' (preview)' if preview else ''} -> {OUT}")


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
    if len(sys.argv) < 2 or sys.argv[1] not in ("write", "preview", "clear"):
        sys.exit(__doc__)
    cmd = sys.argv[1]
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
