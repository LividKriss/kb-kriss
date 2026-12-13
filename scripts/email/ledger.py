#!/usr/bin/env python3
"""Thread state and decision ledger for the email assistant (livid-kb AGENTS.md §7a, §8).

Plain Python 3, standard library only, so the cloud run and the Mac use the same script.
Both files are append-only JSON lines in the repo (merge=union, .gitattributes):

  data/threads.jsonl    one distilled line per open thread, written by part A and the brief
  data/decisions.jsonl  every recommendation shown to Kriss and his answer

Threads
  ledger.py thread-set                 read JSON objects (one per line) on stdin and append them
  ledger.py thread-get <id>...         latest merged state per thread (JSON lines)
  ledger.py thread-get --open          every thread whose latest state is not closed
  ledger.py thread-close <id>...       mark threads closed (after `gmail_tool.py done`, a send, a task done)

Decisions
  ledger.py decision-add               read JSON objects on stdin and append them
  ledger.py stats [--days N]           agreement per kind and per confidence level (default 28 days)
  ledger.py repeats [--min N]          (kind, decision_key) pairs decided N+ times (default 2), with counter-cases
  ledger.py uses <doc-path>...         how often recommendations resting on these docs were accepted unchanged

Tasks (Kriss's own to-do list, kb/desk/tasks.md)
  ledger.py task-add                   read task objects on stdin (title required) and add them; a task whose
                                       source already has a task updates that task instead (prints the ids)
  ledger.py task-set                   read objects with id on stdin; each changes only the fields it names
  ledger.py task-get <id>...           current state per task (JSON lines); --open: open and later tasks;
                                       --all: every task
  ledger.py task-close <id>... [--dropped] [--note TEXT]   done (or dropped), with the evidence as note
  ledger.py task-later <id> <YYYY-MM-DD>                   hide until that date
  ledger.py task-due                   later tasks whose date has come become open again
  ledger.py task-for <thread>...       the open task id for each email thread (thread, then id or "-")
  ledger.py task-missing <thread>...   the threads among these with no open task (one per line)
  ledger.py task-merge <keep> <id>...  drop the others as duplicates; their threads join <keep> (field `also`)

Housekeeping (weekly KB review)
  ledger.py compact                    rewrite threads.jsonl to one line per thread; drop threads closed > 30 days;
                                       rewrite tasks.jsonl to one line per task; drop tasks done or dropped > 60 days

Thread fields (all optional except thread): thread, last_msg_at, label, who, ask (<=12 words), state,
deadline, draft, handled (evidence it is already settled), kind, rec, conf (H|M|L), grounds, closed, by.
Decision fields: thread, kind, decision_key (short slug, e.g. close-handled, hold-payment, send-draft),
counterpart, rec, conf, answer (agree|changed|rejected|later|none), decision, reason, docs (list of KB
paths the recommendation rested on), by. No email body text in either file.
Task fields: id, title, area, due, due_kind (hard|soft), status (open|later|done|dropped), later_until,
source (email:<thread> | tf:<task> | meeting:<event> | calendar:<event> | chat:<date> | kriss), waiting_on,
created, changed, by, note. Every line is the whole task; the line with the latest `changed` wins, since
merge=union does not keep line order. An id comes from the source (email:<thread> → e-<thread>), so two
runs adding the same task meet on one id; a task with no source id gets t-<date>-<random>.
"""
from __future__ import annotations

import collections
import datetime as dt
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DATA = os.path.join(ROOT, "data")
THREADS = os.path.join(DATA, "threads.jsonl")
DECISIONS = os.path.join(DATA, "decisions.jsonl")
TASKS = os.path.join(DATA, "tasks.jsonl")
TASK_STATUS = {"open", "later", "done", "dropped"}
TASK_FIELDS = {"id", "title", "area", "due", "due_kind", "status", "later_until", "source", "waiting_on",
               "created", "changed", "by", "note", "also", "details"}
ANSWERS = {"agree", "changed", "rejected", "later", "none"}


def now() -> str:
    return dt.datetime.now(dt.timezone.utc).astimezone().isoformat(timespec="seconds")


def read(path: str) -> list[dict]:
    out = []
    try:
        with open(path) as f:
            for line in f:
                line = line.strip()
                if line:
                    try:
                        out.append(json.loads(line))
                    except json.JSONDecodeError:
                        pass  # a half-merged line; skip it
    except FileNotFoundError:
        pass
    return out


def append(path: str, rows: list[dict]) -> None:
    os.makedirs(DATA, exist_ok=True)
    with open(path, "a") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False, sort_keys=True) + "\n")


def stdin_rows(required: str) -> list[dict]:
    rows = []
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        r = json.loads(line)
        if required not in r:
            sys.exit(f"missing '{required}': {line[:80]}")
        r.setdefault("at", now())
        rows.append(r)
    return rows


def merged_threads() -> dict[str, dict]:
    state: dict[str, dict] = {}
    for r in sorted(read(THREADS), key=lambda r: r.get("at", "")):
        cur = state.setdefault(r["thread"], {})
        if r.get("closed") is False or (r.get("last_msg_at") and r.get("last_msg_at") > cur.get("last_msg_at", "")):
            cur.pop("closed", None)  # new mail reopens a closed thread
        cur.update({k: v for k, v in r.items() if v is not None})
    return state


def cmd_thread_set(_args):
    rows = stdin_rows("thread")
    append(THREADS, rows)
    print(f"{len(rows)} thread lines written")


def with_link(row: dict) -> dict:
    """Add the Gmail thread link (computed, never stored) so every list shown to Kriss can carry it."""
    tid = row.get("thread") or ""
    src = row.get("source") or ""
    if not tid and src.split(":", 1)[0] in ("gmail", "email"):
        tid = src.split(":", 1)[1]
    if tid:
        row = {**row, "link": f"https://mail.google.com/mail/u/0/#all/{tid}"}
    return row


def cmd_thread_get(args):
    state = merged_threads()
    if args == ["--open"]:
        sel = [s for s in state.values() if not s.get("closed")]
    else:
        sel = [state[t] for t in args if t in state]
        for t in args:
            if t not in state:
                print(json.dumps({"thread": t, "unknown": True}))
    for s in sel:
        print(json.dumps(with_link(s), ensure_ascii=False, sort_keys=True))


def cmd_thread_close(args):
    append(THREADS, [{"thread": t, "closed": True, "at": now()} for t in args])
    print(f"{len(args)} closed")


def cmd_decision_add(_args):
    rows = stdin_rows("kind")
    for r in rows:
        if r.get("answer") and r["answer"] not in ANSWERS:
            sys.exit(f"answer must be one of {sorted(ANSWERS)}")
    append(DECISIONS, rows)
    print(f"{len(rows)} decisions written")


def since(days: int) -> list[dict]:
    cut = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=days)).isoformat()
    return [r for r in read(DECISIONS) if r.get("at", "") >= cut[:19]]


def pct(a: int, n: int) -> str:
    return f"{100 * a // n}%" if n else "-"


# Old ledger kinds counted as one kind of decision (Kriss, second confirmation 2026-12-13).
# New decisions use the canonical kind directly.
KIND_ALIASES = {
    "close-handled": "housekeeping-close",
    "close-handled-colleague": "housekeeping-close",
    "archive-fyi": "housekeeping-close",
    "thread-close": "housekeeping-close",
    "waiting-supplier-reply": "housekeeping-close",
    "hr-archive": "housekeeping-close",
}


def kind_of(r: dict) -> str:
    k = r.get("kind") or "?"
    return KIND_ALIASES.get(k, k)


def cmd_stats(args):
    days = int(args[1]) if args[:1] == ["--days"] else 28
    rows = [r for r in since(days) if r.get("answer") not in (None, "none", "later")]
    by_kind = collections.defaultdict(list)
    by_conf = collections.defaultdict(list)
    for r in rows:
        by_kind[kind_of(r)].append(r)
        by_conf[r.get("conf", "?")].append(r)
    print(f"Decisions answered, last {days} days: {len(rows)}")
    print("By confidence: " + " · ".join(
        f"{c} {pct(sum(x['answer'] == 'agree' for x in v), len(v))} of {len(v)}" for c, v in sorted(by_conf.items())))
    print("kind · n · agree · changed · rejected · first · last")
    for k, v in sorted(by_kind.items(), key=lambda kv: -len(kv[1])):
        c = collections.Counter(x["answer"] for x in v)
        ats = sorted(x["at"][:10] for x in v)
        print(f"{k} · {len(v)} · {pct(c['agree'], len(v))} · {c['changed']} · {c['rejected']} · {ats[0]} · {ats[-1]}")


def cmd_repeats(args):
    m = int(args[1]) if args[:1] == ["--min"] else 2
    groups = collections.defaultdict(list)
    for r in read(DECISIONS):
        if r.get("decision_key") and r.get("answer") in ("agree", "changed"):
            groups[(kind_of(r), r["decision_key"])].append(r)
    for (kind, key), v in sorted(groups.items(), key=lambda kv: -len(kv[1])):
        if len(v) < m:
            continue
        against = [x for x in read(DECISIONS) if kind_of(x) == kind and x.get("decision_key") not in (key, None)
                   and x.get("answer") in ("agree", "changed")]
        cases = "; ".join(f"{x['at'][:10]} {x.get('counterpart', '')}".strip() for x in v[-5:])
        print(f"{kind} → {key} · {len(v)}x · against {len(against)} · {cases}")


KRISS_TOP = {"people", "voice", "email", "notes", "desk", "areas"}


def norm_doc(doc: str) -> str:
    """One spelling per KB doc (livid-kb AGENTS.md §8): kb://livid/<path>.md or kb://kriss/<path>.md.
    The ledger holds kb://…, livid-kb/kb/…, kb-kriss/kb/…, kb/… and bare bundle paths for the same doc."""
    d = (doc or "").strip()
    for pre, kb in (("kb://livid/", "livid"), ("kb://kriss/", "kriss"),
                    ("livid-kb/kb/", "livid"), ("kb-kriss/kb/", "kriss")):
        if d.startswith(pre):
            rest = d[len(pre):]
            break
    else:
        rest = d[3:] if d.startswith("kb/") else d.lstrip("/")
        kb = "kriss" if rest.split("/")[0] in KRISS_TOP else "livid"
    rest = rest.lstrip("/")
    if rest and not rest.endswith(".md"):
        rest += ".md"
    return f"kb://{kb}/{rest}"


# Ledger kinds about changing the KB itself, not using a doc for a case.
NOT_USES = {"kb-instruction", "kb-review", "kb-governance"}


def cmd_uses(args):
    """Uses of a doc and its stage (AGENTS.md §8): new (0), tried (1-2), established (3+) counted as
    unchanged acceptances since the last correction (an answer `changed` or `rejected` citing the doc)."""
    rows = sorted(read(DECISIONS), key=lambda r: r.get("at", ""))
    for doc in args:
        key = norm_doc(doc)
        used = [r for r in rows if key in {norm_doc(x) for x in (r.get("docs") or [])}
                and r.get("kind") not in NOT_USES]
        c = collections.Counter(r.get("answer") for r in used)
        since = 0
        for r in used:
            if r.get("answer") in ("changed", "rejected"):
                since = 0
            elif r.get("answer") == "agree":
                since += 1
        stage = "established" if since >= 3 else "tried" if since else "new"
        dates = ",".join(r.get("at", "")[:10] for r in used if r.get("answer") == "agree")
        print(f"{key} · used {len(used)} · unchanged {c['agree']} · changed {c['changed']} · "
              f"rejected {c['rejected']} · since last correction {since} · stage {stage} · agree dates {dates}")


# --- tasks (kb/desk/tasks.md) ---

def tstamp() -> str:
    """UTC with milliseconds, so lines from the cloud run (UTC) and the Mac (Oslo) sort as strings, and
    two changes to one task in the same second still sort."""
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="milliseconds")


def task_id(source: str) -> str:
    kind, _, ref = (source or "").partition(":")
    prefix = {"email": "e", "tf": "tf", "meeting": "c", "calendar": "c"}.get(kind)
    if prefix and ref:
        return f"{prefix}-{ref}"
    return f"t-{dt.date.today():%Y%m%d}-{os.urandom(2).hex()}"


def tasks() -> dict[str, dict]:
    state: dict[str, dict] = {}
    rows = read(TASKS)
    for i, r in sorted(enumerate(rows), key=lambda x: (x[1].get("changed", ""), x[0])):
        if r.get("id"):
            state[r["id"]] = r
    return state


def write_tasks(rows: list[dict]) -> None:
    for r in rows:
        if r.get("status") not in TASK_STATUS:
            sys.exit(f"status must be one of {sorted(TASK_STATUS)}: {r.get('id')}")
        bad = set(r) - TASK_FIELDS
        if bad:
            sys.exit(f"unknown task fields {sorted(bad)}: {r.get('id')}")
    append(TASKS, rows)


def is_open(t: dict) -> bool:
    return t.get("status") in ("open", "later")


def cmd_task_add(_args):
    state = tasks()
    out = []
    covered = open_task_by_thread()  # threads merged into another task (`also`) count as that task's
    for r in stdin_rows("title"):
        r.pop("at", None)
        tid = r.get("id") or task_id(r.get("source", ""))
        src = r.get("source") or ""
        stamp = tstamp()
        owner = covered.get(src[6:]) if src.startswith("email:") else None
        if not r.get("id") and owner and owner != tid:
            # The thread belongs to a merged task: keep its title and source; take only what it lacks.
            cur = state[owner]
            row = {**cur, "changed": stamp}
            for k in ("due", "due_kind", "waiting_on"):
                if r.get(k) and not cur.get(k):
                    row[k] = r[k]
            if r.get("note"):
                row["note"] = r["note"]
            row.setdefault("by", "agent")
            state[owner] = row
            out.append(row)
            continue
        cur = state.get(tid)
        if cur and is_open(cur):
            row = {**cur, **{k: v for k, v in r.items() if v is not None}, "id": tid, "changed": stamp}
        else:  # new, or the same source again after the old task was closed: a fresh task
            row = {"status": "open", **r, "id": tid, "created": stamp, "changed": stamp}
        row.setdefault("by", "agent")
        state[tid] = row
        out.append(row)
    write_tasks(out)
    for row in out:
        print(row["id"])


def cmd_task_set(_args):
    state = tasks()
    out = []
    for r in stdin_rows("id"):
        r.pop("at", None)
        cur = state.get(r["id"])
        if not cur:
            sys.exit(f"no task {r['id']}")
        row = {**cur, **{k: v for k, v in r.items() if v is not None}, "changed": tstamp()}
        state[r["id"]] = row
        out.append(row)
    write_tasks(out)
    print(f"{len(out)} tasks changed")


def cmd_task_get(args):
    state = tasks()
    if args == ["--open"]:
        sel = [t for t in state.values() if is_open(t)]
    elif args == ["--all"]:
        sel = list(state.values())
    else:
        sel = [state[i] for i in args if i in state]
        for i in args:
            if i not in state:
                print(json.dumps({"id": i, "unknown": True}))
    for t in sorted(sel, key=lambda t: (t.get("due") or "9999", t.get("created", ""))):
        print(json.dumps(with_link(t), ensure_ascii=False, sort_keys=True))


def change_tasks(ids: list[str], **fields) -> None:
    state = tasks()
    missing = [i for i in ids if i not in state]
    if missing:
        sys.exit(f"no task {', '.join(missing)}")
    stamp = tstamp()
    write_tasks([{**state[i], **fields, "changed": stamp} for i in ids])


def cmd_task_close(args):
    status, note, ids = "done", None, []
    it = iter(args)
    for a in it:
        if a == "--dropped":
            status = "dropped"
        elif a == "--note":
            note = next(it, "")
        else:
            ids.append(a)
    fields = {"status": status, "later_until": None}
    if note:
        fields["note"] = note
    change_tasks(ids, **fields)
    print(f"{len(ids)} {status}")


def cmd_task_later(args):
    if len(args) != 2:
        sys.exit("task-later <id> <YYYY-MM-DD>")
    dt.date.fromisoformat(args[1])
    change_tasks([args[0]], status="later", later_until=args[1])
    print(f"{args[0]} later until {args[1]}")


def cmd_task_due(_args):
    today = dt.date.today().isoformat()
    due = [t["id"] for t in tasks().values()
           if t.get("status") == "later" and (t.get("later_until") or "") <= today]
    if due:
        change_tasks(due, status="open", later_until=None)
    print(f"{len(due)} back from later")


def task_threads(t: dict) -> list[str]:
    """The email threads a task covers: its source thread plus any merged in (`also`)."""
    src = t.get("source") or ""
    return ([src[6:]] if src.startswith("email:") else []) + list(t.get("also") or [])


def open_task_by_thread() -> dict[str, str]:
    return {th: t["id"] for t in tasks().values() if is_open(t) for th in task_threads(t)}


def cmd_task_merge(args):
    """task-merge <keep id> <id>...: the others are dropped as duplicates; their email threads join `keep`."""
    if len(args) < 2:
        sys.exit("task-merge <keep id> <id>...")
    state = tasks()
    keep, others = args[0], args[1:]
    if keep not in state or any(o not in state for o in others):
        sys.exit("unknown task id")
    also = list(state[keep].get("also") or [])
    for o in others:
        for th in task_threads(state[o]):
            if th not in also and th not in task_threads({**state[keep], "also": []}):
                also.append(th)
    now = tstamp()
    rows = [{**state[keep], "also": also, "changed": now}]
    rows += [{**state[o], "status": "dropped", "later_until": None, "note": f"merged into {keep}", "changed": now}
             for o in others]
    write_tasks(rows)
    print(f"{keep} now covers {len(also) + 1} threads; {len(others)} dropped as duplicates")


def cmd_task_for(args):
    by = open_task_by_thread()
    for th in args:
        print(f"{th} {by.get(th, '-')}")


def cmd_task_missing(args):
    by = open_task_by_thread()
    for th in args:
        if th not in by:
            print(th)


def cmd_compact(_args):
    state = merged_threads()
    cut = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=30)).isoformat()[:19]
    keep = [s for s in state.values() if not (s.get("closed") and s.get("at", "") < cut)]
    with open(THREADS, "w") as f:
        for s in sorted(keep, key=lambda s: s.get("at", "")):
            f.write(json.dumps(s, ensure_ascii=False, sort_keys=True) + "\n")
    print(f"threads: {len(state)} → {len(keep)}")
    ts = tasks()
    cut60 = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=60)).isoformat()[:19]
    keep_t = [t for t in ts.values() if is_open(t) or t.get("changed", "") >= cut60]
    with open(TASKS, "w") as f:
        for t in sorted(keep_t, key=lambda t: t.get("changed", "")):
            f.write(json.dumps(t, ensure_ascii=False, sort_keys=True) + "\n")
    print(f"tasks: {len(ts)} → {len(keep_t)}")


CMDS = {"thread-set": cmd_thread_set, "thread-get": cmd_thread_get, "thread-close": cmd_thread_close,
        "decision-add": cmd_decision_add, "stats": cmd_stats, "repeats": cmd_repeats, "uses": cmd_uses,
        "compact": cmd_compact, "task-add": cmd_task_add, "task-set": cmd_task_set, "task-get": cmd_task_get,
        "task-close": cmd_task_close, "task-later": cmd_task_later, "task-due": cmd_task_due,
        "task-for": cmd_task_for, "task-missing": cmd_task_missing, "task-merge": cmd_task_merge}

if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1] not in CMDS:
        sys.exit(__doc__)
    CMDS[sys.argv[1]](sys.argv[2:])
