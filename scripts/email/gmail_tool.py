#!/usr/bin/env python3
"""Small Gmail CLI for the Mac attachment agent (docs/mac-agent.md).

    gmail_tool.py list <query> [--max N]          one JSON line per message (no bodies)
    gmail_tool.py attachments <msg_id> <dir> [--pdf]
                                                  download all attachments (or only PDFs), print path,
                                                  type and size; `pdfs <msg_id> <dir>` = --pdf
    gmail_tool.py text <file>                     print the text of a PDF, Excel, Word or CSV/text file
    gmail_tool.py fetch <url> <dir>               download a public link (no login): WeTransfer, Google
                                                  Drive/Docs, Dropbox, or a direct file URL; exit 4 if the
                                                  link is a web page or needs a login (nothing saved)
    gmail_tool.py forward <msg_id> <to> [--note F] [--only NAME ...] [--force]
                                                  forward with the original PDFs (or only the named ones);
                                                  note above the quote
    gmail_tool.py label <msg_id> +A -B ...        add/remove labels by name (missing ones are created)
    gmail_tool.py archive <msg_id>                archive + mark read the message's whole thread, unless it still needs
                                                  Kriss (a KEEP_IN_INBOX label on any message in it; a work label
                                                  in TASKABLE does not count once the thread has an open task)
    gmail_tool.py draft <thread_id> <subject> <body-file>
                                                  [Doc] summary draft, no recipient; the thread link is
                                                  appended; replaces an earlier [Doc] draft for the thread
    gmail_tool.py reply-draft <msg_id> <body-file> [--all] [--keep NAME ...] [--attach FILE ...]
                                                  draft a reply in the thread (sender, or everyone with --all),
                                                  body + signature above the quote; --keep re-attaches named
                                                  files from the message, --attach adds local files. Not sent.
                                                  Refused when <msg_id> is not the latest message in its
                                                  thread (lists the newer ones; --allow-older overrides).
    gmail_tool.py send-reply <msg_id> <body-file> [--seen MSG_ID] [--all] [--keep NAME ...] [--attach FILE ...] [--own-draft]
                         [--lang no|en]
                                                  send a reply Kriss approved in the chat: his text (greeting to
                                                  sign-off) + the reviewed AI disclaimer if missing, as a reply to
                                                  <msg_id>; refused (exit 6) when the thread has mail newer than
                                                  --seen (the newest message the brief showed; default <msg_id>);
                                                  then sent through send-draft and its other checks (stop switch,
                                                  disclaimer, stray images); a refused send deletes the draft it
                                                  made. No Gmail draft exists before this. --own-draft (send
                                                  policy `draft`: Kriss sends that class himself): no disclaimer,
                                                  the reply is left as his Gmail draft, nothing is sent.
    gmail_tool.py forward-draft <msg_id> <body-file> --to ADDR ... [--only NAME ...] [--attach FILE ...]
                                                  draft a forward to anyone with all attachments (or only the
                                                  named ones) plus local files. Not sent.
    gmail_tool.py send-draft <draft_id>           send a draft Kriss approved in the chat; refused in an
                                                  unattended run (KB_AGENT_UNATTENDED=1), while [STOP-SENDING]
                                                  exists, or while the draft has stray inline images.
                                                  Refused (exit 6) when the thread has mail newer than the
                                                  message the draft answers (or than the draft itself):
                                                  read it, then redraft or pass --ignore-newer.
                                                  Then closes the thread: removes Urgent/Reply/Action/
                                                  Payments/HR/FYI/Noise, adds AI/Waiting if the new text asks
                                                  something (override: --waiting / --no-waiting), archives
                                                  and marks read unless AI/Task, AI/Invoice or AI/Docs is
                                                  left; a voucher forward swaps AI/Invoice for AI/PO-forwarded.
                                                  --keep-open skips this.
    gmail_tool.py done <thread_or_msg_id> ... [--waiting]
                                                  Kriss says it is handled: remove every open and work label
                                                  (incl. Task/Invoice/Docs and Waiting unless --waiting),
                                                  archive and mark read
    gmail_tool.py inbox-cleanup                   hourly from mac_agent.sh, no Claude: close threads whose
                                                  latest message is Kriss's, fix conflicting class labels,
                                                  archive threads left with only FYI/Noise/Waiting/HR, and
                                                  archive work threads (Action/Task/Payments/Invoice/Docs) that
                                                  have an open task in data/tasks.jsonl (kb/desk/tasks.md)
    gmail_tool.py clean-draft <draft_id> ... | --all [--dry]
                                                  remove stray inline images (quoted signature logos/screenshots
                                                  whose cid: is not in the body) that would go out as attachments;
                                                  real attachments are kept
    gmail_tool.py drafts                          list the [Doc] drafts (JSON lines)
    gmail_tool.py delete-draft <draft_id>         delete one [Doc] draft (other drafts are refused)
    gmail_tool.py housekeep [--days 14]           delete docs/<threadId> folders and [Doc] drafts older than
                                                  --days, and [Doc] drafts whose thread is archived

Documents for a thread live in DOCS_DIR/<threadId>/ (outside any repo) until housekeep removes them.
With KB_AGENT_DRY=1 (or --dry), forward, label, archive, draft, delete-draft and housekeep print what they
would do and change nothing.
The duplicate checks still run, so a dry run shows what a real run would skip.

Guards that live here, not only in the agent's instructions:
  - forward sends only to ALLOWED_TO (the two PowerOffice voucher addresses, Ole Eivind, Patrícia at HK),
    and sends nothing while a [STOP-SENDING] draft exists (exit 5; the send policy's kill switch);
  - forward refuses (exit 3) when the message already went to that address: the AI/PO-forwarded
    label for a voucher address, a sent message to it in the same thread, or a sent message to it
    carrying an attachment with the same file name. --force skips the last two, never the allowlist.
  - forward sends PDFs only, always named *.pdf: a PDF whose name has no .pdf (by type, or an
    extension-less octet-stream file starting with %PDF-) is sent as <name>.pdf, because PowerOffice's
    email intake silently ignores it otherwise; no PDF at all → refused (body-only, images).
  - attachments and fetch refuse a target folder inside a Git repo (raw mail never goes in a repo);
  - fetch is GET-only over https to public hosts and sends no cookies or credentials;
  - delete-draft and housekeep only touch drafts whose subject starts with "[Doc]".

Note file (--note): .html is used as-is, anything else is plain text (paragraphs on blank lines).
Kriss's Gmail signature is appended after the note. The note should already hold the sign-off
and the AI disclaimer (kb/email/signature.md); a forward with no note has no text above the quote.

Run with the venv outside the repo:
  "~/Library/Application Support/kb-kriss/venv/bin/python" scripts/email/gmail_tool.py list "label:AI/Invoice"
"""
from __future__ import annotations  # venv is Python 3.9

import argparse
import base64
import datetime as dt
import html
import io
import json
import ipaddress
import mimetypes
import os
import re
import shutil
import socket
import subprocess
import sys
import time
from email.message import EmailMessage
from email.utils import getaddresses
from urllib.parse import parse_qs, unquote, urlparse
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gmail_auth import APP_DIR, gmail_service  # noqa: E402

VOUCHER_TO = {"livid@faktura.poweroffice.net", "lividretail@faktura.poweroffice.net"}  # livid-kb systems/poweroffice-go.md
ALLOWED_TO = VOUCHER_TO | {"oleeivind@livid.no",      # external brands (invoice routing 7b)
                           "pfaisca@hkconsulting.pt"}  # Unipessoal invoices (7c); kb/email/send-policy.md
FORWARDED_LABEL = "AI/PO-forwarded"
DOCS_DIR = Path(APP_DIR) / "docs"
DOC_PREFIX = "[Doc]"
# Threads with any of these stay in the inbox (kb/email/labels.md); AI/Docs-read too, since housekeep
# deletes a [Doc] draft as soon as its thread is archived.
# AI/HR is archived once labelled (counted in the brief; Kriss, 2026-11-17), so it is not here.
KEEP_IN_INBOX = {"AI/Urgent", "AI/Reply", "AI/Action", "AI/Invoice", "AI/Payments",
                 "AI/Task", "AI/Docs", "AI/Docs-read"}
# Close-out (send-draft, done, inbox-cleanup): labels that mean "Kriss still has to act". Removed when
# the thread is handled. WORK_LABELS are work the assistant still has to do on the thread (a task, a
# voucher not yet forwarded, a document not yet read): a reply alone does not end them, so a thread
# carrying one stays in the inbox; `done` (Kriss's explicit word) removes them too.
OPEN_LABELS = {"AI/Urgent", "AI/Reply", "AI/Action", "AI/Payments", "AI/HR", "AI/FYI", "AI/Noise"}
WORK_LABELS = {"AI/Task", "AI/Invoice", "AI/Docs"}
WAITING = "AI/Waiting"
# Inbox zero with tasks kept apart (kb/desk/tasks.md; Kriss, 2026-12-07): work under these labels may leave
# the inbox once the thread has an open task in data/tasks.jsonl, because the task list then holds it. Without
# one it stays, as before, so a task that failed to be written never loses the thread. The label stays on
# the archived thread as a marker; Urgent and Reply always stay in the inbox.
TASKABLE = {"AI/Action", "AI/Invoice", "AI/Payments", "AI/Task", "AI/Docs", "AI/Docs-read"}


def tasked_threads() -> set:
    """Email threads with an open (or later) task. Unreadable task file → none (keep everything)."""
    try:
        import ledger  # same folder; standard library only
        return set(ledger.open_task_by_thread())
    except Exception:  # noqa: BLE001
        return set()
def task_changed_ms() -> dict:
    """Email thread → when its open task last changed (epoch ms). Unreadable → {} (part D then archives nothing)."""
    try:
        import ledger
        out = {}
        for t in ledger.tasks().values():
            if ledger.is_open(t):
                for th in ledger.task_threads(t):
                    out[th] = int(dt.datetime.fromisoformat(t["changed"]).timestamp() * 1000)
        return out
    except Exception:  # noqa: BLE001
        return {}


# One of these per thread (kb/email/labels.md); on a conflict the first in this order wins.
EXCLUSIVE_ORDER = ["AI/Urgent", "AI/Reply", "AI/Action", "AI/Waiting", "AI/FYI", "AI/Noise"]
QUOTE_START = re.compile(r"^\s*(>|On .{0,200}wrote:|.{0,120}\bskrev\b.{0,200}:\s*$|-{2,} ?(Original|Opprinnelig|"
                         r"Forwarded|Videresendt)|(From|Fra|Sent|Sendt|De|Von):\s)", re.I)
KILL_SWITCH = "[STOP-SENDING]"  # kb/email/send-policy.md: while this draft exists, nothing is forwarded
MAX_FETCH = 200 * 1024 * 1024
DISCLAIMER_KEYS = ("AI-assistent", "AI assistent", "AI assistant")  # kb/email/signature.md, all variants


def dry_mode(args) -> bool:
    return getattr(args, "dry", False) or os.environ.get("KB_AGENT_DRY") == "1"


def headers(msg) -> dict:
    return {h["name"].lower(): h["value"] for h in msg["payload"].get("headers", [])}


def addresses(*values) -> list:
    """(name, address) pairs from header values. Empty values are left out before parsing: on
    patched Pythons (3.9.6 here) getaddresses(["x@y", "", ""]) rejects the whole input and returns
    [('', '')], which broke the voucher exemption in send-draft (2026-11-17)."""
    return [(n, a) for n, a in getaddresses([v for v in values if v]) if a]


def recipients(h) -> set:
    return {a.lower() for _, a in addresses(h.get("to", ""), h.get("cc", ""), h.get("bcc", ""))}


def walk(payload):
    stack = [payload]
    while stack:
        p = stack.pop(0)
        yield p
        stack += p.get("parts", []) or []


def attachments(msg):
    """Parts that are files (have a file name), in message order."""
    return [p for p in walk(msg["payload"]) if p.get("filename")]


def part_headers(part) -> dict:
    return {h["name"].lower(): h["value"] for h in part.get("headers", [])}


def content_id(part) -> str:
    return part_headers(part).get("content-id", "").strip().strip("<>")


def is_inline(part) -> bool:
    """An embedded body image (signature logo, pasted screenshot): has a Content-ID and is not
    explicitly a file attachment. These are never real attachments to pass on."""
    disp = part_headers(part).get("content-disposition", "").lower()
    return bool(content_id(part)) and not disp.startswith("attachment")


CID_IMG = re.compile(r"<img\b[^>]*\bsrc\s*=\s*[\"']?cid:[^>]*>", re.I)


def strip_cid_images(html_text: str) -> str:
    """Drop <img src="cid:..."> from a quoted body: the images are not carried over, so they'd show broken."""
    return CID_IMG.sub("", html_text)


def is_pdf(part) -> bool:
    return part["filename"].lower().endswith(".pdf") or part.get("mimeType") == "application/pdf"


def has_extension(name: str) -> bool:
    return bool(Path(name).suffix) and len(Path(name).suffix) <= 6


def pdf_filename(name: str) -> str:
    """The name a PDF is sent under: PowerOffice's email intake ignores a PDF whose name has no .pdf
    (Billie's extension-less 'df5bbc97-…', 2026-11-06; livid-kb systems/poweroffice-go.md)."""
    return name if name.lower().endswith(".pdf") else f"{name}.pdf"


def is_unnamed_pdf(svc, msg_id, part) -> bool:
    """A file with no extension and a generic type whose bytes are a PDF."""
    if is_pdf(part) or has_extension(part["filename"]):
        return False
    if part.get("mimeType") not in (None, "", "application/octet-stream", "binary/octet-stream"):
        return False
    return part_bytes(svc, msg_id, part)[:5] == b"%PDF-"


def part_bytes(svc, msg_id, part) -> bytes:
    body = part.get("body", {})
    data = body.get("data")
    if not data and body.get("attachmentId"):
        data = svc.users().messages().attachments().get(
            userId="me", messageId=msg_id, id=body["attachmentId"]).execute()["data"]
    return base64.urlsafe_b64decode(data or "")


def body_text(svc, msg_id, msg, mime) -> str:
    for p in walk(msg["payload"]):
        if p.get("mimeType") == mime and not p.get("filename"):
            return part_bytes(svc, msg_id, p).decode("utf-8", errors="replace")
    return ""


def label_map(svc) -> dict:
    return {l["name"]: l["id"] for l in svc.users().labels().list(userId="me").execute()["labels"]}


def cmd_list(svc, args):
    names = {v: k for k, v in label_map(svc).items()}
    resp = svc.users().messages().list(userId="me", q=args.query, maxResults=args.max).execute()
    for ref in resp.get("messages", []):
        msg = svc.users().messages().get(userId="me", id=ref["id"]).execute()
        h = headers(msg)
        print(json.dumps({
            "id": msg["id"], "thread": msg["threadId"],
            "date": dt.datetime.fromtimestamp(int(msg["internalDate"]) / 1000).isoformat(timespec="minutes"),
            "from": h.get("from", ""), "to": h.get("to", ""), "subject": h.get("subject", ""),
            "labels": sorted(names.get(i, i) for i in msg.get("labelIds", [])),
            "pdfs": [p["filename"] for p in attachments(msg) if is_pdf(p)],
            "files": [p["filename"] for p in attachments(msg) if not is_pdf(p)],
            "link": f"https://mail.google.com/mail/u/0/#all/{msg['threadId']}",
        }, ensure_ascii=False))


def inside_git_repo(folder: Path) -> bool:
    """True inside a project repo. A repo at $HOME itself (Kriss's Mac has ~/.git) doesn't count."""
    r = subprocess.run(["git", "-C", str(folder), "rev-parse", "--show-toplevel"],
                       capture_output=True, text=True)
    top = r.stdout.strip()
    return bool(top) and Path(top).resolve() != Path.home().resolve()


def target_dir(path: str) -> Path:
    folder = Path(path).expanduser().resolve()
    folder.mkdir(parents=True, exist_ok=True)
    if inside_git_repo(folder):
        sys.exit(f"Refusing to write mail attachments inside a Git repo: {folder}")
    return folder


def safe_name(name: str) -> str:
    return re.sub(r"[/\\\x00]", "_", Path(name).name) or "file"


def cmd_attachments(svc, args):
    folder = target_dir(args.dir)
    msg = svc.users().messages().get(userId="me", id=args.msg_id).execute()
    for i, p in enumerate(a for a in attachments(msg) if is_pdf(a) or not args.pdf):
        name = f"{args.msg_id}_{i}_{safe_name(p['filename'])}"
        data = part_bytes(svc, args.msg_id, p)
        (folder / name).write_bytes(data)
        inline = any(h["name"].lower() == "content-id" for h in p.get("headers", []))
        print(f"{folder / name}\t{p.get('mimeType', '')}\t{len(data)} bytes{chr(9) + 'inline' if inline else ''}")


def cmd_text(_svc, args):
    path = Path(args.file)
    ext = path.suffix.lower()
    if ext == ".pdf":
        from pypdf import PdfReader
        print("\n".join(p.extract_text() or "" for p in PdfReader(io.BytesIO(path.read_bytes())).pages))
    elif ext in (".xlsx", ".xlsm"):
        from openpyxl import load_workbook
        wb = load_workbook(path, read_only=True, data_only=True)
        for ws in wb.worksheets:
            print(f"## sheet: {ws.title}")
            for row in ws.iter_rows(values_only=True):
                if any(v is not None for v in row):
                    print("\t".join("" if v is None else str(v) for v in row))
    elif ext == ".docx":
        from docx import Document
        doc = Document(str(path))
        for para in doc.paragraphs:
            if para.text.strip():
                print(para.text)
        for t in doc.tables:
            for row in t.rows:
                print("\t".join(c.text.strip() for c in row.cells))
    elif ext in (".csv", ".txt", ".tsv"):
        print(path.read_text(errors="replace"))
    else:
        sys.exit(f"No text reader for {ext}; open images with Read instead")


def public_host(host: str) -> bool:
    try:
        return all(ipaddress.ip_address(a[4][0]).is_global for a in socket.getaddrinfo(host, 443))
    except (socket.gaierror, ValueError):
        return False


def resolve_link(url: str, session) -> str:
    """Turn a share link into a direct download URL where the service allows it without a login."""
    u = urlparse(url)
    host = u.netloc.lower()
    if host in ("we.tl", "wetransfer.com") or host.endswith(".wetransfer.com"):
        page = session.get(url, timeout=30, allow_redirects=True).url  # we.tl/t-… → …/downloads/<id>/[<rcpt>/]<hash>
        parts = [x for x in urlparse(page).path.split("/") if x]
        if "downloads" not in parts:
            raise RuntimeError("not a WeTransfer download link")
        rest = parts[parts.index("downloads") + 1:]
        body = {"security_hash": rest[-1], "intent": "entire_transfer"}
        if len(rest) == 3:
            body["recipient_id"] = rest[1]
        r = session.post(f"https://wetransfer.com/api/v4/transfers/{rest[0]}/download", json=body, timeout=30)
        link = r.json().get("direct_link") if r.ok else None
        if not link:
            raise RuntimeError(f"WeTransfer gave no download link ({r.status_code}; expired or needs a login)")
        return link
    m = re.search(r"/(?:file/d|open\?id=|uc\?id=)/?([\w-]{20,})", url) or re.search(r"[?&]id=([\w-]{20,})", url)
    if host == "drive.google.com" and m:
        return f"https://drive.usercontent.google.com/download?id={m.group(1)}&export=download&confirm=t"
    m = re.search(r"docs\.google\.com/(spreadsheets|document|presentation)/d/([\w-]+)", url)
    if m:
        fmt = {"spreadsheets": "xlsx", "document": "docx", "presentation": "pptx"}[m.group(1)]
        return f"https://docs.google.com/{m.group(1)}/d/{m.group(2)}/export?format={fmt}"
    if host.endswith("dropbox.com"):
        q = parse_qs(u.query)
        q["dl"] = ["1"]
        return u._replace(query="&".join(f"{k}={v[0]}" for k, v in q.items())).geturl()
    return url


def cmd_fetch(_svc, args):
    import requests
    if urlparse(args.url).scheme != "https":
        sys.exit("Refusing: only https links")
    folder = target_dir(args.dir)
    session = requests.Session()
    session.headers["User-Agent"] = "Mozilla/5.0 (Macintosh) kb-kriss-mac-agent"
    try:
        url = resolve_link(args.url, session)
    except Exception as e:  # noqa: BLE001 - any failure means "can't get it without a login"
        print(f"NOFILE {args.url}: {e}")
        sys.exit(4)
    host = urlparse(url).hostname or ""
    if not public_host(host):
        sys.exit(f"Refusing: {host} is not a public host")
    with session.get(url, stream=True, timeout=60, allow_redirects=True) as r:
        ctype = r.headers.get("content-type", "").split(";")[0].strip()
        if not r.ok or ctype == "text/html":
            title = re.search(r"<title>(.*?)</title>", r.text[:20000], re.S | re.I) if r.ok else None
            print(f"NOFILE {args.url}: HTTP {r.status_code}, {ctype or 'no type'}"
                  f"{' - page: ' + title.group(1).strip() if title else ''} (a web page or a login, nothing saved)")
            sys.exit(4)
        cd = r.headers.get("content-disposition", "")
        m = re.search(r"filename\*=UTF-8''([^;]+)", cd) or re.search(r'filename="?([^";]+)"?', cd)
        name = safe_name(unquote(m.group(1)) if m else Path(urlparse(r.url).path).name)
        target = folder / name
        size = 0
        with open(target, "wb") as f:
            for chunk in r.iter_content(1 << 20):
                size += len(chunk)
                if size > MAX_FETCH:
                    f.close(); target.unlink()
                    sys.exit(f"Refusing: {args.url} is larger than {MAX_FETCH >> 20} MB")
                f.write(chunk)
    print(f"{target}\t{ctype}\t{size} bytes")


def already_sent(svc, msg, to, files) -> str:
    """Why this message must not go to `to` again, or '' if it may."""
    thread = svc.users().threads().get(userId="me", id=msg["threadId"], format="metadata",
                                       metadataHeaders=["To", "Cc", "Bcc"]).execute()
    for m in thread["messages"]:
        if "SENT" in m.get("labelIds", []):
            h = headers(m)
            rcpts = recipients(h)
            if to in rcpts:
                return f"a sent message to {to} is already in this thread"
    for p in files:
        for name in {p["filename"], pdf_filename(p["filename"])}:
            q = f'in:sent to:{to} filename:"{name}"'
            if svc.users().messages().list(userId="me", q=q, maxResults=1).execute().get("messages"):
                return f"{name} was already sent to {to}"
    return ""


def signature(svc) -> str:
    for s in svc.users().settings().sendAs().list(userId="me").execute().get("sendAs", []):
        if s.get("isDefault"):
            return s.get("signature", "")
    return ""


def note_html(path: str) -> str:
    text = Path(path).read_text()
    if path.lower().endswith(".html"):
        return text
    paras = [p.strip() for p in text.split("\n\n") if p.strip()]

    def para(p: str) -> str:
        body = html.escape(p).replace(chr(10), '<br>')
        # kb/email/signature.md rule 2: the AI disclaimer is always small grey text, never normal formatting
        if any(k in p for k in DISCLAIMER_KEYS):
            return f'<p style="font-size:11px;color:#888">{body}</p>'
        return f"<p>{body}</p>"

    return "".join(para(p) for p in paras)


def kill_switch_on(svc) -> bool:
    resp = svc.users().drafts().list(userId="me", q='subject:"STOP-SENDING"', maxResults=20).execute()
    for d in resp.get("drafts", []):
        m = svc.users().drafts().get(userId="me", id=d["id"], format="metadata").execute()["message"]
        if headers(m).get("subject", "").strip().startswith(KILL_SWITCH):
            return True
    return False


def cmd_forward(svc, args):
    to = args.to.strip().lower()
    if to not in ALLOWED_TO:
        sys.exit(f"Refusing: {to} is not an allowed recipient ({', '.join(sorted(ALLOWED_TO))})")
    if kill_switch_on(svc):
        print(f"STOP {args.msg_id}: a {KILL_SWITCH} draft exists (kb/email/send-policy.md), nothing forwarded")
        sys.exit(5)
    msg = svc.users().messages().get(userId="me", id=args.msg_id).execute()
    h = headers(msg)
    labels = label_map(svc)
    if to in VOUCHER_TO and labels.get(FORWARDED_LABEL) in msg.get("labelIds", []):
        print(f"SKIP {args.msg_id}: already labelled {FORWARDED_LABEL}")
        sys.exit(3)
    files = [p for p in attachments(msg)
             if (is_pdf(p) or is_unnamed_pdf(svc, args.msg_id, p)) and (not args.only or p["filename"] in args.only)]
    missing = set(args.only or []) - {p["filename"] for p in files}
    if missing or not files:
        # PowerOffice reads PDF attachments only and gives no error: never send a voucher address
        # a body-only email or an image (livid-kb invoice-routing step 7).
        sys.exit(f"No such PDF attachment(s) on {args.msg_id}: {sorted(missing) or 'none at all'}"
                 " (an email-only receipt or an image must be made into a PDF first)")
    if not args.force:
        why = already_sent(svc, msg, to, files)
        if why:
            print(f"SKIP {args.msg_id}: {why}")
            sys.exit(3)

    subject = h.get("subject", "")
    fwd = EmailMessage()
    fwd["To"] = to
    fwd["Subject"] = subject if subject.lower().startswith(("fwd:", "fw:")) else f"Fwd: {subject}"
    if h.get("message-id"):
        fwd["In-Reply-To"] = h["message-id"]
        fwd["References"] = (h.get("references", "") + " " + h["message-id"]).strip()

    quote_head = [("From", h.get("from", "")), ("Date", h.get("date", "")),
                  ("Subject", subject), ("To", h.get("to", ""))]
    orig_text = body_text(svc, args.msg_id, msg, "text/plain")
    orig_html = body_text(svc, args.msg_id, msg, "text/html") or f"<pre>{html.escape(orig_text)}</pre>"
    top_html = note_html(args.note) + signature(svc) if args.note else ""
    top_text = Path(args.note).read_text() if args.note and not args.note.lower().endswith(".html") else ""

    plain = (top_text + "\n\n" if top_text else "") + "---------- Forwarded message ---------\n" + \
        "".join(f"{k}: {v}\n" for k, v in quote_head) + "\n" + orig_text
    rich = top_html + "<br><div>---------- Forwarded message ---------<br>" + \
        "".join(f"{k}: {html.escape(v)}<br>" for k, v in quote_head) + "<br></div>" + orig_html
    fwd.set_content(plain)
    fwd.add_alternative(rich, subtype="html")

    for p in files:
        name = pdf_filename(p["filename"])
        if name != p["filename"]:
            maintype, subtype = "application", "pdf"
        else:
            maintype, _, subtype = (p.get("mimeType") or "application/octet-stream").partition("/")
        fwd.add_attachment(part_bytes(svc, args.msg_id, p), maintype=maintype,
                           subtype=subtype or "octet-stream", filename=name)

    names = ", ".join(pdf_filename(p["filename"]) + (f" (was {p['filename']})" if not p["filename"].lower().endswith(".pdf") else "")
                      for p in files)
    if dry_mode(args):
        print(f"DRY would forward {args.msg_id} to {to}: {fwd['Subject']} | attachments: {names}"
              f" | note: {'yes' if args.note else 'no'}")
        return
    raw = base64.urlsafe_b64encode(fwd.as_bytes()).decode()
    sent = svc.users().messages().send(userId="me", body={"raw": raw, "threadId": msg["threadId"]}).execute()
    print(f"SENT {args.msg_id} to {to} as {sent['id']}: {fwd['Subject']} | attachments: {names}")


def my_address(svc) -> str:
    return svc.users().getProfile(userId="me").execute()["emailAddress"].lower()


def add_local_files(m: EmailMessage, paths):
    for f in paths or []:
        path = Path(f).expanduser()
        if not path.is_file():
            sys.exit(f"No such file: {path}")
        ctype = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        maintype, _, subtype = ctype.partition("/")
        m.add_attachment(path.read_bytes(), maintype=maintype, subtype=subtype, filename=path.name)


def add_original_files(svc, m: EmailMessage, msg, names, default_all: bool) -> list:
    """Attach files from the original message: the named ones, or all real files (default_all) when none
    are named. Inline body images (signature logos, pasted screenshots) only when named explicitly."""
    if names:
        parts = [p for p in attachments(msg) if p["filename"] in names]
    else:
        parts = [p for p in attachments(msg) if not is_inline(p)] if default_all else []
    missing = set(names or []) - {p["filename"] for p in parts}
    if missing:
        sys.exit(f"No such attachment(s) on {msg['id']}: {sorted(missing)}")
    for p in parts:
        maintype, _, subtype = (p.get("mimeType") or "application/octet-stream").partition("/")
        m.add_attachment(part_bytes(svc, msg["id"], p), maintype=maintype,
                         subtype=subtype or "octet-stream", filename=p["filename"])
    return [p["filename"] for p in parts]


def save_draft(svc, m: EmailMessage, thread_id: str, dry: bool, kind: str):
    files = [p.get_filename() for p in m.iter_attachments()]
    summary = (f"{kind} to {m['To'] or '-'}" + (f" cc {m['Cc']}" if m["Cc"] else "") +
               f": {m['Subject']} | attachments: {', '.join(files) or 'none'}")
    if dry:
        print("DRY would create draft " + summary)
        return
    raw = base64.urlsafe_b64encode(m.as_bytes()).decode()
    d = svc.users().drafts().create(userId="me", body={"message": {"raw": raw, "threadId": thread_id}}).execute()
    print(f"drafted {d['id']}: {summary}")


def newer_in_thread(svc, thread_id: str, since_ms: int, skip_ids=()) -> list:
    """Messages in the thread (drafts excluded) that arrived after since_ms: one line each.
    Guards against answering a thread that has moved on (Kriss, 2026-11-27: a reply asked Ole Eivind
    to check a price he had already fixed in the same thread hours earlier)."""
    t = with_backoff(svc.users().threads().get(userId="me", id=thread_id, format="metadata",
                                               metadataHeaders=["From", "Date", "Subject"]))
    out = []
    for m in t.get("messages", []):
        if m["id"] in skip_ids or "DRAFT" in m.get("labelIds", []):
            continue
        if int(m["internalDate"]) > since_ms:
            mh = headers(m)
            when = dt.datetime.fromtimestamp(int(m["internalDate"]) / 1000).strftime("%d.%m %H:%M")
            out.append(f"{when} {mh.get('from', '?')} [{m['id']}]: {m.get('snippet', '')[:120]}")
    return out


def reply_recipients(h: dict, me: str, everyone: bool):
    """Who a reply to a message with headers `h` goes to: (to, cc) as (name, address) lists.
    Kriss's own message → its To; anyone else's → Reply-To, else From. With `everyone`, the rest of To
    and Cc go on cc. Shared by reply-draft and send-reply."""
    sent_by_me = me in {a.lower() for _, a in getaddresses([h.get("from", "")])}
    primary = h.get("to", "") if sent_by_me else (h.get("reply-to") or h.get("from", ""))
    to = [(n, a) for n, a in getaddresses([primary]) if a and a.lower() != me]
    cc = [(n, a) for n, a in addresses(h.get("to", ""), h.get("cc", ""))
          if a.lower() != me and a.lower() not in {x.lower() for _, x in to}] if everyone else []
    return to, cc


def build_reply(svc, msg_id: str, body_file: str, everyone: bool, keep, attach, allow_older: bool):
    """The reply message to `msg_id` (not saved): note + signature above the quoted message."""
    msg = svc.users().messages().get(userId="me", id=msg_id).execute()
    newer = newer_in_thread(svc, msg["threadId"], int(msg["internalDate"]), skip_ids={msg["id"]})
    if newer and not allow_older:
        sys.exit(f"Refusing: {msg_id} is not the latest message in its thread; read these first "
                 f"(reply to the latest, or pass --allow-older):\n  " + "\n  ".join(newer))
    h = headers(msg)
    me = my_address(svc)
    to, cc = reply_recipients(h, me, everyone)
    if not to:
        sys.exit(f"No recipient found on {msg_id}")
    subject = h.get("subject", "")
    m = EmailMessage()
    m["To"] = ", ".join(f"{n} <{a}>" if n else a for n, a in to)
    if cc:
        m["Cc"] = ", ".join(f"{n} <{a}>" if n else a for n, a in cc)
    m["Subject"] = subject if subject.lower().startswith(("re:", "sv:")) else f"Re: {subject}"
    if h.get("message-id"):
        m["In-Reply-To"] = h["message-id"]
        m["References"] = (h.get("references", "") + " " + h["message-id"]).strip()
    when, who = h.get("date", ""), h.get("from", "")
    orig_text = body_text(svc, msg_id, msg, "text/plain")
    orig_html = body_text(svc, msg_id, msg, "text/html") or f"<pre>{html.escape(orig_text)}</pre>"
    top_text = "" if body_file.lower().endswith(".html") else Path(body_file).read_text().rstrip()
    m.set_content((top_text + "\n\n" if top_text else "") + f"On {when}, {who} wrote:\n" +
                  "".join("> " + line + "\n" for line in orig_text.splitlines()))
    orig_html = strip_cid_images(orig_html)
    m.add_alternative(note_html(body_file) + signature(svc) +
                      f'<br><div>On {html.escape(when)}, {html.escape(who)} wrote:<br></div>'
                      f'<blockquote style="margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex">'
                      f"{orig_html}</blockquote>", subtype="html")
    add_original_files(svc, m, msg, keep, default_all=False)
    add_local_files(m, attach)
    return m, msg["threadId"]


def cmd_reply_draft(svc, args):
    """Draft a reply in the thread (never sent here): note + signature above the quoted message."""
    m, thread_id = build_reply(svc, args.msg_id, args.body_file, args.all, args.keep, args.attach, args.allow_older)
    save_draft(svc, m, thread_id, dry_mode(args), "reply")


# kb/email/signature.md rule 2, the reviewed wording: Kriss approved this email before it went out.
REVIEWED = {
    "no": "Denne e-posten ble skrevet og sendt av Kristoffer sin AI-assistent etter hans gjennomgang.",
    "en": "This message was prepared and sent by Kristoffer's AI assistant after his review.",
}
NORWEGIAN = re.compile(r"\b(hei|takk|vennlig hilsen|mvh|og|ikke|vi|jeg|dere|med|for|på|er)\b", re.I)


def reply_language(text: str) -> str:
    """'no' when the text reads Norwegian (a few common words, or æ/ø/å), else 'en'."""
    hits = len(NORWEGIAN.findall(text)) + 2 * len(re.findall(r"[æøåÆØÅ]", text))
    return "no" if hits >= 3 else "en"


def cmd_send_reply(svc, args):
    """Send a reply Kriss approved in the chat (Kriss, 2026-12-08/09: no Gmail draft until he says send).
    The body file holds his approved text (greeting to sign-off). Adds the reviewed AI disclaimer when
    the text has none, makes the Gmail draft as a reply to <msg_id> (refused unless it is the thread's
    newest message), then sends it through send-draft and all its checks. If a check refuses, the draft
    just made is deleted again, so nothing is left behind in Gmail."""
    if os.environ.get("KB_AGENT_UNATTENDED") == "1":
        sys.exit("Refusing: send-reply is never used by an unattended run (kb/email/send-policy.md)")
    if not args.own_draft and kill_switch_on(svc):
        print(f"STOP: a {KILL_SWITCH} draft exists (kb/email/send-policy.md), nothing sent")
        sys.exit(5)
    text = Path(args.body_file).read_text().rstrip()
    if not text.strip():
        sys.exit("Refusing: the reply text is empty")
    if re.search(r"\[KRISS", text, re.I):
        sys.exit("Refusing: the reply still has an open [KRISS: …] point; Kriss fills it in first")
    if args.own_draft:
        if any(k in text for k in DISCLAIMER_KEYS):
            sys.exit("Refusing: a draft Kriss sends himself carries no AI disclaimer (kb/email/signature.md)")
    # Kriss, 2026-12-15 (second confirmation): mail he approved in the chat goes out without the reviewed
    # AI disclaimer (kb/email/signature.md, send-policy.md). REVIEWED is kept for reference only.
    body = Path(args.body_file).with_suffix(".send.txt")
    body.write_text(text + "\n")
    # Newer-mail guard: nothing may have arrived after the newest message Kriss saw in the brief (--seen,
    # default <msg_id>). Messages between <msg_id> and --seen (a notification after the mail answered)
    # were in the brief when he approved, so they do not stop the send.
    msg = svc.users().messages().get(userId="me", id=args.msg_id, format="minimal").execute()
    seen_id = args.seen or args.msg_id
    seen = msg if seen_id == args.msg_id else svc.users().messages().get(userId="me", id=seen_id, format="minimal").execute()
    if seen["threadId"] != msg["threadId"]:
        sys.exit(f"Refusing: {seen_id} is not in the thread of {args.msg_id}")
    newer = newer_in_thread(svc, msg["threadId"], int(seen["internalDate"]), skip_ids={seen["id"]})
    if newer:
        print("Refusing: the thread has mail newer than what the brief showed; read it and check the reply "
              "still fits:\n  " + "\n  ".join(newer))
        sys.exit(6)
    m, thread_id = build_reply(svc, args.msg_id, str(body), args.all, args.keep, args.attach, True)
    if dry_mode(args):
        files = [p.get_filename() for p in m.iter_attachments()]
        print(f"DRY would {'draft (for Kriss to send)' if args.own_draft else 'send'} a reply to {m['To']}" + (f" cc {m['Cc']}" if m["Cc"] else "") +
              f": {m['Subject']} | attachments: {', '.join(files) or 'none'}\n--- text ---\n{text}")
        return
    raw = base64.urlsafe_b64encode(m.as_bytes()).decode()
    d = svc.users().drafts().create(userId="me", body={"message": {"raw": raw, "threadId": thread_id}}).execute()
    if args.own_draft:
        # The send policy has Kriss send this class himself: leave it as his draft, nothing sent.
        print(f"drafted {d['id']} in Gmail for Kriss to send himself; nothing sent")
        return
    print(f"drafted {d['id']} (to send now)")
    send_args = argparse.Namespace(draft_id=d["id"], dry=False, keep_open=args.keep_open, ignore_newer=True,
                                   waiting=args.waiting, no_waiting=args.no_waiting)
    try:
        cmd_send_draft(svc, send_args)
    except BaseException as stop:  # a refusal (SystemExit) or an API error: never leave the draft behind
        if not (isinstance(stop, SystemExit) and stop.code in (None, 0)):
            try:
                svc.users().drafts().delete(userId="me", id=d["id"]).execute()
                print(f"not sent; the draft {d['id']} was deleted again, nothing is left in Gmail")
            except Exception as e:  # noqa: BLE001
                print(f"not sent; WARNING: could not delete the draft {d['id']} ({e}): delete it by hand")
        raise


def cmd_forward_draft(svc, args):
    """Draft a forward to anyone (never sent here); with --only, just the named attachments."""
    msg = svc.users().messages().get(userId="me", id=args.msg_id).execute()
    h = headers(msg)
    subject = h.get("subject", "")
    m = EmailMessage()
    m["To"] = ", ".join(args.to)
    m["Subject"] = subject if subject.lower().startswith(("fwd:", "fw:", "vs:")) else f"Fwd: {subject}"
    quote_head = [("From", h.get("from", "")), ("Date", h.get("date", "")),
                  ("Subject", subject), ("To", h.get("to", ""))]
    orig_text = body_text(svc, args.msg_id, msg, "text/plain")
    orig_html = body_text(svc, args.msg_id, msg, "text/html") or f"<pre>{html.escape(orig_text)}</pre>"
    top_text = "" if args.body_file.lower().endswith(".html") else Path(args.body_file).read_text().rstrip()
    m.set_content((top_text + "\n\n" if top_text else "") + "---------- Forwarded message ---------\n" +
                  "".join(f"{k}: {v}\n" for k, v in quote_head) + "\n" + orig_text)
    m.add_alternative(note_html(args.body_file) + signature(svc) +
                      "<br><div>---------- Forwarded message ---------<br>" +
                      "".join(f"{k}: {html.escape(v)}<br>" for k, v in quote_head) + "<br></div>" +
                      strip_cid_images(orig_html),
                      subtype="html")
    add_original_files(svc, m, msg, args.only, default_all=True)
    add_local_files(m, args.attach)
    save_draft(svc, m, msg["threadId"], dry_mode(args), "forward")


def cmd_send_draft(svc, args):
    """Send one draft Kriss approved in the chat. Never from an unattended run."""
    if os.environ.get("KB_AGENT_UNATTENDED") == "1":
        sys.exit("Refusing: send-draft is never used by an unattended run (kb/email/send-policy.md)")
    if kill_switch_on(svc):
        print(f"STOP: a {KILL_SWITCH} draft exists (kb/email/send-policy.md), nothing sent")
        sys.exit(5)
    d = svc.users().drafts().get(userId="me", id=args.draft_id, format="full").execute()
    h = headers(d["message"])
    if not h.get("to"):
        sys.exit(f"Refusing: draft {args.draft_id} has no recipient")
    # kb/email/signature.md rule 2: every email the assistant sends carries the AI disclaimer,
    # except voucher forwards to PowerOffice system addresses (only when every recipient parsed
    # and is one of them; an unparsable header never counts as exempt).
    rcpts = recipients(h)
    if not rcpts or not rcpts <= VOUCHER_TO:
        m, mid = d["message"], d["message"]["id"]
        text = body_text(svc, mid, m, "text/plain") + body_text(svc, mid, m, "text/html")
        # Kriss, 2026-12-15: approved mail no longer needs the reviewed disclaimer; refuse only a
        # leftover *reviewed* disclaimer so old drafts don't go out with it.
        own = re.split(r'class="gmail_quote|\n>|\nOn .{0,200}wrote:|\nDen .{0,200}skrev', text)[0]
        if any(v in own for v in REVIEWED.values()):
            sys.exit(f"Refusing: draft {args.draft_id} still has the reviewed AI disclaimer, removed 2026-12-15 "
                     f"(kb/email/signature.md); take it out first")
    stray = stray_inline_parts(d["message"])
    if stray:
        sys.exit(f"Refusing: draft {args.draft_id} carries {len(stray)} stray inline image(s) that would go out "
                 f"as attachments ({', '.join(p.get('filename') or '?' for p in stray)}). "
                 f"Run clean-draft {args.draft_id} first.")
    voucher = bool(rcpts) and rcpts <= VOUCHER_TO
    # Newer-reply check (Kriss, 2026-11-27): never send into a thread that has moved on since the
    # message we answer (or, with no In-Reply-To, since the draft was last saved) without a fresh look.
    if not voucher and not args.ignore_newer:
        since, skip = int(d["message"]["internalDate"]), {d["message"]["id"]}
        irt = h.get("in-reply-to", "").strip()
        if irt:
            t = with_backoff(svc.users().threads().get(userId="me", id=d["message"]["threadId"],
                                                       format="metadata", metadataHeaders=["Message-ID"]))
            for m in t.get("messages", []):
                if headers(m).get("message-id", "").strip() == irt:
                    since = min(since, int(m["internalDate"]))
                    skip.add(m["id"])
        newer = newer_in_thread(svc, d["message"]["threadId"], since, skip_ids=skip)
        if newer:
            print(f"Refusing: the thread has {len(newer)} newer message(s) than the one this draft answers; "
                  f"read them and check the draft still fits (then --ignore-newer, or redraft):\n  "
                  + "\n  ".join(newer))
            sys.exit(6)
    if dry_mode(args):
        print(f"DRY would send draft {args.draft_id} to {h.get('to')}: {h.get('subject', '')}")
        if not args.keep_open:
            waiting = (None if voucher else True if args.waiting else False if args.no_waiting
                       else asks_question(svc, d["message"]["id"]))
            print(close_thread(svc, d["message"]["threadId"], waiting=waiting, dry=True, forwarded=voucher,
                               strip_open=not voucher))
        return
    sent = svc.users().drafts().send(userId="me", body={"id": args.draft_id}).execute()
    print(f"SENT draft {args.draft_id} as {sent['id']} to {h.get('to')}: {h.get('subject', '')}")
    # Close-out (kb/email/actions.md: after sending, archive and move the label; Waiting if a question
    # was asked). A failure here never undoes the send; it is reported for the chat to fix by hand.
    if args.keep_open:
        print("close-out skipped (--keep-open): the thread keeps its labels and stays in the inbox")
        return
    waiting = (None if voucher else True if args.waiting else False if args.no_waiting
               else asks_question(svc, sent["id"]))
    try:
        print(close_thread(svc, sent["threadId"], waiting=waiting, dry=False, forwarded=voucher,
                           strip_open=not voucher))
    except Exception as e:  # noqa: BLE001
        print(f"WARNING: sent, but the close-out failed ({e}); run `done {sent['threadId']}` by hand")


def stray_inline_parts(msg, html_text=None) -> list:
    """Inline image parts whose Content-ID the HTML body never references. The Gmail connector's
    create_draft with replyToMessageId copies the quoted message's inline images (signature logos,
    screenshots) and drops the cid: references, so recipients get them as attachments (2026-11-17)."""
    if html_text is None:
        html_text = ""
        for p in walk(msg["payload"]):
            if p.get("mimeType") == "text/html" and not p.get("filename") and p.get("body", {}).get("data"):
                html_text = base64.urlsafe_b64decode(p["body"]["data"]).decode("utf-8", errors="replace")
                break
    refs = {r.lower() for r in re.findall(r"cid:([^\"'\s>)]+)", html_text, re.I)}
    return [p for p in attachments(msg) if is_inline(p) and content_id(p).lower() not in refs]


def with_backoff(request, tries: int = 6):
    """Execute a Gmail request, waiting and retrying on the per-minute quota (403/429 rateLimitExceeded)."""
    for i in range(tries):
        try:
            return request.execute()
        except Exception as e:  # googleapiclient.errors.HttpError
            status = getattr(getattr(e, "resp", None), "status", None)
            if status in (403, 429) and "ratelimit" in str(e).lower().replace(" ", "") and i < tries - 1:
                time.sleep(min(70, 10 * 2 ** i))
                continue
            raise


def cmd_clean_draft(svc, args):
    """Remove stray inline images from drafts (all drafts with --all). Real attachments are kept."""
    from email import policy
    from email.parser import BytesParser
    ids = args.draft_ids
    if args.all:
        ids, token = [], None
        while True:
            resp = with_backoff(svc.users().drafts().list(userId="me", maxResults=100, pageToken=token))
            ids += [d["id"] for d in resp.get("drafts", [])]
            token = resp.get("nextPageToken")
            if not token:
                break
    if not ids:
        sys.exit("Give one or more draft ids, or --all")
    for did in ids:
        d = with_backoff(svc.users().drafts().get(userId="me", id=did, format="full"))
        msg = d["message"]
        stray = stray_inline_parts(msg)
        subject = headers(msg).get("subject", "")
        if not stray:
            if not args.all:
                print(f"clean {did}: {subject}")
            continue
        names = ", ".join(p.get("filename") or "?" for p in stray)
        if dry_mode(args):
            print(f"DRY would remove from {did} ({subject}): {names}")
            continue
        raw = with_backoff(svc.users().drafts().get(userId="me", id=did, format="raw"))["message"]["raw"]
        em = BytesParser(policy=policy.default).parsebytes(base64.urlsafe_b64decode(raw))
        drop = {content_id(p).lower() for p in stray}

        def prune(part):
            if not part.is_multipart():
                return
            kept = [c for c in part.iter_parts()
                    if (c.get("Content-ID") or "").strip().strip("<>").lower() not in drop
                    or (c.get("Content-Disposition") or "").lower().startswith("attachment")]
            part.set_payload(kept)
            for c in kept:
                prune(c)

        prune(em)
        body = {"id": did, "message": {"raw": base64.urlsafe_b64encode(em.as_bytes()).decode(),
                                       "threadId": msg["threadId"]}}
        with_backoff(svc.users().drafts().update(userId="me", id=did, body=body))
        print(f"cleaned {did} ({subject}): removed {names}")


def archive_thread(svc, thread_id, dry) -> str:
    """Archive a whole thread (remove INBOX and UNREAD from every message) unless it still needs Kriss."""
    names = {v: k for k, v in label_map(svc).items()}
    t = svc.users().threads().get(userId="me", id=thread_id, format="minimal").execute()
    on = {names.get(i, i) for m in t.get("messages", []) for i in m.get("labelIds", [])}
    keep = on & KEEP_IN_INBOX
    if keep and thread_id in tasked_threads():
        keep -= TASKABLE
    keep = sorted(keep)
    if keep:
        return f"KEEP {thread_id} in the inbox: {', '.join(keep)}"
    if "INBOX" not in on and "UNREAD" not in on:
        return f"already archived {thread_id}"
    if dry:
        return f"DRY would archive and mark read thread {thread_id}"
    svc.users().threads().modify(userId="me", id=thread_id,
                                 body={"removeLabelIds": ["INBOX", "UNREAD"]}).execute()
    return f"archived and marked read thread {thread_id}"


def cmd_archive(svc, args):
    msg = svc.users().messages().get(userId="me", id=args.msg_id, format="minimal").execute()
    print(archive_thread(svc, msg["threadId"], dry_mode(args)))


# --- Close-out: a handled thread leaves the inbox with its labels moved (kb/email/labels.md, actions.md) ---

def ensure_labels(svc, labels: dict, names) -> dict:
    for name in names:
        if name not in labels:
            labels[name] = svc.users().labels().create(userId="me", body={"name": name}).execute()["id"]
    return labels


def new_text(full: str) -> str:
    """The part of a sent message above the quoted history (plain text)."""
    out = []
    for line in full.splitlines():
        if QUOTE_START.match(line):
            break
        out.append(line)
    return "\n".join(out)


def html_to_text(h: str) -> str:
    h = re.split(r'<div[^>]+class="?(gmail_quote|gmail_attr)|<blockquote', h, maxsplit=1, flags=re.I)[0]
    h = re.sub(r"<(br|/p|/div)[^>]*>", "\n", h, flags=re.I)
    return html.unescape(re.sub(r"<[^>]+>", "", h))


ASK_CUES = re.compile(r"\b(please (confirm|send|advise|check|let|revert|update|share|provide)|let me know|"
                      r"could you|can you|would you|kindly|we (expect|await|look forward)|look forward to (your|hearing)|"
                      r"gi (meg )?beskjed|kan du|kan dere|vennligst|ber (om|deg|dere)|venter på|si fra|"
                      r"hører fra (deg|dere))\b", re.I)


def asks_question(svc, msg_id) -> bool:
    """Does Kriss's message wait for an answer? A '?' or a request phrase in his own text (not the
    quote), or a message that starts a new thread to someone else."""
    msg = with_backoff(svc.users().messages().get(userId="me", id=msg_id, format="full"))
    full = body_text(svc, msg_id, msg, "text/plain") or html_to_text(body_text(svc, msg_id, msg, "text/html"))
    text = new_text(full)
    h = headers(msg)
    starts_thread = not h.get("in-reply-to") and not h.get("subject", "").lower().startswith(("fwd", "fw:", "vs:"))
    return "?" in text or bool(ASK_CUES.search(text)) or starts_thread


def close_thread(svc, thread_id, *, waiting, dry, explicit=False, forwarded=False, strip_open=True,
                 labels=None) -> str:
    """Move a handled thread out of the inbox.
    Removes OPEN_LABELS (and WORK_LABELS when `explicit`, i.e. Kriss said it is done). `waiting`
    True adds AI/Waiting, False removes it. `forwarded` (a voucher forward to PowerOffice) also
    swaps AI/Invoice for AI/PO-forwarded; with `strip_open=False` the open labels stay (a voucher
    forward is not an answer to anyone). The thread is archived and marked read unless an open or
    work label is left on it; then only the labels change."""
    labels = labels or label_map(svc)
    names = {v: k for k, v in labels.items()}
    t = with_backoff(svc.users().threads().get(userId="me", id=thread_id, format="minimal"))
    msgs = [m for m in t.get("messages", []) if "DRAFT" not in m.get("labelIds", [])]
    on = {names.get(i, i) for m in msgs for i in m.get("labelIds", [])}
    remove = (set(OPEN_LABELS) if strip_open else set()) | (WORK_LABELS if explicit and strip_open else set())
    add = set()
    if forwarded and "AI/Invoice" in on:
        remove.add("AI/Invoice"); add.add(FORWARDED_LABEL)
    if waiting:
        add.add(WAITING)
    elif waiting is False:
        remove.add(WAITING)
    remove = (remove & on) - add
    add -= on
    left = (on - remove) & WORK_LABELS
    still_open = (on - remove) & OPEN_LABELS  # only possible with strip_open=False
    if (left or still_open) and thread_id in tasked_threads():
        left -= TASKABLE
        still_open -= TASKABLE
    archive = not left and not still_open and bool({"INBOX", "UNREAD"} & on)
    if not (add or remove or archive):
        return f"unchanged {thread_id}" + (f" (stays in the inbox: {', '.join(sorted(left))})" if left else "")
    what = (f"+{','.join(sorted(add))} " if add else "") + (f"-{','.join(sorted(remove))} " if remove else "") + \
           ("archived+read" if archive else f"stays in the inbox ({', '.join(sorted(left | still_open))})"
            if left or still_open else "")
    if dry:
        return f"DRY would close {thread_id}: {what.strip()}"
    ensure_labels(svc, labels, add)
    body = {"addLabelIds": [labels[n] for n in add],
            "removeLabelIds": [labels[n] for n in remove] + (["INBOX", "UNREAD"] if archive else [])}
    with_backoff(svc.users().threads().modify(userId="me", id=thread_id, body=body))
    return f"closed {thread_id}: {what.strip()}"


def thread_id_of(svc, any_id: str) -> str:
    """Accept a thread id or a message id."""
    try:
        return with_backoff(svc.users().messages().get(userId="me", id=any_id, format="minimal"))["threadId"]
    except Exception:  # noqa: BLE001 - not a message id: treat it as a thread id
        return any_id


def cmd_done(svc, args):
    """Kriss says a thread is handled: remove every open/work label, archive and mark read."""
    if os.environ.get("KB_AGENT_UNATTENDED") == "1":
        sys.exit("Refusing: done is only for Kriss's word in a chat, never an unattended run")
    labels = label_map(svc)
    waiting = True if args.waiting else False
    for i in args.ids:
        print(close_thread(svc, thread_id_of(svc, i), waiting=waiting, dry=dry_mode(args), explicit=True,
                           labels=labels))


def cmd_inbox_cleanup(svc, args):
    """Hourly, no Claude (docs/mac-agent.md): bring inbox labels in line with what has happened.
    A. Kriss's own message is the latest in the thread → closed (AI/Waiting when it asks something,
       not for forwards to PowerOffice); a thread with a work label keeps it and stays.
    B. Two or more of Urgent/Reply/Action/Waiting/FYI/Noise → keep the first in EXCLUSIVE_ORDER.
    C. Only FYI/Noise/Waiting/HR left (and the latest message carries it) → archived and read.
    B and C act only when the latest message carries an AI/ label (otherwise part A has not
    classified the new mail yet). Nothing is sent or deleted."""
    dry = dry_mode(args)
    labels = label_map(svc)
    names = {v: k for k, v in labels.items()}
    me = my_address(svc)
    tids, token = [], None
    while True:
        r = with_backoff(svc.users().threads().list(userId="me", q="in:inbox", maxResults=500, pageToken=token))
        tids += [t["id"] for t in r.get("threads", [])]
        token = r.get("nextPageToken")
        if not token:
            break
    counts = {"A": 0, "B": 0, "C": 0, "D": 0}
    tasked = task_changed_ms()  # part D: only threads with no mail newer than their task
    for tid in tids:
        t = with_backoff(svc.users().threads().get(userId="me", id=tid, format="metadata",
                                                   metadataHeaders=["From", "To", "Cc", "Bcc"]))
        msgs = sorted((m for m in t.get("messages", []) if "DRAFT" not in m.get("labelIds", [])),
                      key=lambda m: int(m["internalDate"]))
        if not msgs:
            continue
        on = {names.get(i, i) for m in msgs for i in m.get("labelIds", [])}

        # By the From address only: mail to invoice@ via the Google group also carries SENT.
        def mine(m):
            return any(a.lower() == me for _, a in addresses(headers(m).get("from", "")))

        def voucher_fwd(m):
            r = recipients(headers(m)) - {me}
            return mine(m) and bool(r) and r <= VOUCHER_TO
        # A voucher forward to PowerOffice answers nobody: it only swaps AI/Invoice for AI/PO-forwarded,
        # and the message before it decides the rest.
        if voucher_fwd(msgs[-1]) and "AI/Invoice" in on:
            res = close_thread(svc, tid, waiting=None, dry=dry, forwarded=True, strip_open=False, labels=labels)
            if not res.startswith("unchanged"):
                counts["A"] += 1; print(res)
        real = [m for m in msgs if not voucher_fwd(m)]
        if not real:
            continue
        last = real[-1]
        last_labels = {names.get(i, i) for i in last.get("labelIds", [])}
        if mine(last):
            if not recipients(headers(last)) - {me}:
                continue  # a note to himself: leave it
            res = close_thread(svc, tid, waiting=asks_question(svc, last["id"]), dry=dry, labels=labels)
            if not res.startswith("unchanged"):
                counts["A"] += 1; print(res)
            continue
        if not any(l.startswith("AI/") and l != "AI/KB-synced" for l in last_labels):
            continue  # new mail not classified yet: part A's job
        excl = [l for l in EXCLUSIVE_ORDER if l in on]
        if len(excl) > 1:
            drop = excl[1:]
            counts["B"] += 1
            if dry:
                print(f"DRY would relabel {tid}: keep {excl[0]}, -{','.join(drop)}")
            else:
                with_backoff(svc.users().threads().modify(userId="me", id=tid, body={
                    "removeLabelIds": [labels[n] for n in drop]}))
                print(f"relabelled {tid}: keep {excl[0]}, -{','.join(drop)}")
            on -= set(drop)
        cls = on & (set(EXCLUSIVE_ORDER) | KEEP_IN_INBOX | {"AI/HR"})
        if cls and cls <= {"AI/FYI", "AI/Noise", WAITING, "AI/HR"}:
            res = archive_thread(svc, tid, dry)
            if "archive" in res and "KEEP" not in res and "already" not in res:
                counts["C"] += 1; print(res)
        elif tid in tasked and int(last["internalDate"]) > tasked[tid]:
            print(f"KEEP {tid}: new mail since its task (the sort updates the task first)")
        elif tid in tasked and cls and cls <= TASKABLE | {"AI/FYI", "AI/Noise", WAITING, "AI/HR"}:
            res = archive_thread(svc, tid, dry)  # D. its work is a task in the task list now
            if "archive" in res and "KEEP" not in res and "already" not in res:
                counts["D"] += 1; print(res + " (open task)")
    print(f"inbox-cleanup: {len(tids)} inbox threads; closed after Kriss's reply {counts['A']}, "
          f"label conflicts fixed {counts['B']}, FYI/Noise/Waiting/HR archived {counts['C']}, "
          f"moved to tasks {counts['D']}"
          + (" (dry run)" if dry else ""))


def cmd_label(svc, args):
    labels = label_map(svc)
    add = [c[1:] for c in args.changes if c.startswith("+")]
    remove = [c[1:] for c in args.changes if c.startswith("-")]
    bad = [c for c in args.changes if c[:1] not in "+-"]
    if bad:
        sys.exit(f"Label changes must start with + or -: {bad}")
    if dry_mode(args):
        print(f"DRY would label {args.msg_id}: +{add} -{remove}")
        return
    for name in add:
        if name not in labels:
            labels[name] = svc.users().labels().create(userId="me", body={"name": name}).execute()["id"]
    body = {"addLabelIds": [labels[n] for n in add],
            "removeLabelIds": [labels[n] for n in remove if n in labels]}
    svc.users().messages().modify(userId="me", id=args.msg_id, body=body).execute()
    print(f"labelled {args.msg_id}: +{add} -{remove}")


def doc_drafts(svc):
    """[Doc] drafts with their thread id (from X-KB-Thread, else the thread link in the body)."""
    out, token = [], None
    while True:
        resp = svc.users().drafts().list(userId="me", q='subject:"Doc"', pageToken=token, maxResults=100).execute()
        for d in resp.get("drafts", []):
            full = svc.users().drafts().get(userId="me", id=d["id"], format="full").execute()
            msg = full["message"]
            h = headers(msg)
            if not h.get("subject", "").startswith(DOC_PREFIX):
                continue
            thread = h.get("x-kb-thread", "")
            if not thread:
                m = re.search(r"#all/([0-9a-f]+)", body_text(svc, msg["id"], msg, "text/plain"))
                thread = m.group(1) if m else ""
            created = dt.datetime.fromtimestamp(int(msg["internalDate"]) / 1000)
            out.append({"id": d["id"], "subject": h["subject"], "thread": thread,
                        "date": created.isoformat(timespec="minutes")})
        token = resp.get("nextPageToken")
        if not token:
            return out


def cmd_draft(svc, args):
    subject = args.subject if args.subject.startswith(DOC_PREFIX) else f"{DOC_PREFIX} {args.subject}"
    body = Path(args.body_file).read_text().rstrip() + \
        f"\n\nGmail: https://mail.google.com/mail/u/0/#all/{args.thread_id}\n"
    old = [d for d in doc_drafts(svc) if d["thread"] == args.thread_id]
    if dry_mode(args):
        print(f"DRY would write draft '{subject}'" + (f" (replacing {len(old)} earlier)" if old else "") +
              "\n" + "\n".join("    " + line for line in body.splitlines()))
        return
    m = EmailMessage()
    m["Subject"] = subject
    m["X-KB-Thread"] = args.thread_id
    m.set_content(body)
    raw = base64.urlsafe_b64encode(m.as_bytes()).decode()
    new = svc.users().drafts().create(userId="me", body={"message": {"raw": raw}}).execute()
    for d in old:
        svc.users().drafts().delete(userId="me", id=d["id"]).execute()
    print(f"drafted {new['id']}: {subject}" + (f" (replaced {len(old)})" if old else ""))


def cmd_drafts(svc, _args):
    for d in doc_drafts(svc):
        print(json.dumps(d, ensure_ascii=False))


def delete_doc_draft(svc, draft_id, why, dry):
    d = svc.users().drafts().get(userId="me", id=draft_id, format="metadata").execute()
    subject = headers(d["message"]).get("subject", "")
    if not subject.startswith(DOC_PREFIX):
        sys.exit(f"Refusing: draft {draft_id} is not a {DOC_PREFIX} draft ({subject!r})")
    if dry:
        print(f"DRY would delete draft {draft_id} '{subject}' ({why})")
        return
    svc.users().drafts().delete(userId="me", id=draft_id).execute()
    print(f"deleted draft {draft_id} '{subject}' ({why})")


def cmd_delete_draft(svc, args):
    delete_doc_draft(svc, args.draft_id, "on request", dry_mode(args))


def thread_archived(svc, thread_id) -> bool:
    try:
        t = svc.users().threads().get(userId="me", id=thread_id, format="minimal").execute()
    except Exception:  # noqa: BLE001 - a deleted thread counts as archived
        return True
    return not any("INBOX" in m.get("labelIds", []) for m in t.get("messages", []))


def cmd_housekeep(svc, args):
    dry = dry_mode(args)
    cutoff = time.time() - args.days * 86400
    if DOCS_DIR.is_dir():
        for folder in sorted(DOCS_DIR.iterdir()):
            if folder.is_dir() and folder.stat().st_mtime < cutoff:
                print(f"{'DRY would delete' if dry else 'deleted'} {folder.name}/ (older than {args.days} days)")
                if not dry:
                    shutil.rmtree(folder)
    tasked = tasked_threads()  # a [Doc] summary an open task points to is kept while the task is open
    for d in doc_drafts(svc):
        if d["thread"] in tasked:
            continue
        old = dt.datetime.fromisoformat(d["date"]).timestamp() < cutoff
        if old or not d["thread"] or thread_archived(svc, d["thread"]):
            why = f"older than {args.days} days" if old else "thread archived" if d["thread"] else "no thread"
            delete_doc_draft(svc, d["id"], why, dry)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("list"); p.add_argument("query"); p.add_argument("--max", type=int, default=100)
    p = sub.add_parser("attachments"); p.add_argument("msg_id"); p.add_argument("dir")
    p.add_argument("--pdf", action="store_true")
    p = sub.add_parser("pdfs"); p.add_argument("msg_id"); p.add_argument("dir")
    p.set_defaults(pdf=True)
    p = sub.add_parser("text"); p.add_argument("file")
    p = sub.add_parser("fetch"); p.add_argument("url"); p.add_argument("dir")
    p = sub.add_parser("forward"); p.add_argument("msg_id"); p.add_argument("to")
    p.add_argument("--note"); p.add_argument("--only", nargs="+", metavar="NAME")
    p.add_argument("--force", action="store_true"); p.add_argument("--dry", action="store_true")
    p = sub.add_parser("label"); p.add_argument("msg_id"); p.add_argument("changes", nargs=argparse.REMAINDER)
    p = sub.add_parser("draft"); p.add_argument("thread_id"); p.add_argument("subject"); p.add_argument("body_file")
    p.add_argument("--dry", action="store_true")
    p = sub.add_parser("reply-draft"); p.add_argument("msg_id"); p.add_argument("body_file")
    p.add_argument("--all", action="store_true"); p.add_argument("--attach", nargs="+", metavar="FILE")
    p.add_argument("--keep", nargs="+", metavar="NAME"); p.add_argument("--dry", action="store_true")
    p.add_argument("--allow-older", action="store_true")
    p = sub.add_parser("send-reply"); p.add_argument("msg_id"); p.add_argument("body_file")
    p.add_argument("--all", action="store_true"); p.add_argument("--attach", nargs="+", metavar="FILE")
    p.add_argument("--keep", nargs="+", metavar="NAME"); p.add_argument("--lang", choices=("no", "en"))
    p.add_argument("--seen", metavar="MSG_ID")
    p.add_argument("--own-draft", action="store_true", help="make Kriss's Gmail draft (send policy: draft), never send")
    p.add_argument("--keep-open", action="store_true"); p.add_argument("--dry", action="store_true")
    g = p.add_mutually_exclusive_group()
    g.add_argument("--waiting", action="store_true"); g.add_argument("--no-waiting", action="store_true")
    p = sub.add_parser("forward-draft"); p.add_argument("msg_id"); p.add_argument("body_file")
    p.add_argument("--to", nargs="+", required=True); p.add_argument("--only", nargs="+", metavar="NAME")
    p.add_argument("--attach", nargs="+", metavar="FILE"); p.add_argument("--dry", action="store_true")
    p = sub.add_parser("send-draft"); p.add_argument("draft_id"); p.add_argument("--dry", action="store_true")
    p.add_argument("--keep-open", action="store_true"); p.add_argument("--ignore-newer", action="store_true")
    g = p.add_mutually_exclusive_group()
    g.add_argument("--waiting", action="store_true"); g.add_argument("--no-waiting", action="store_true")
    p = sub.add_parser("done"); p.add_argument("ids", nargs="+"); p.add_argument("--waiting", action="store_true")
    p.add_argument("--dry", action="store_true")
    p = sub.add_parser("inbox-cleanup"); p.add_argument("--dry", action="store_true")
    p = sub.add_parser("clean-draft"); p.add_argument("draft_ids", nargs="*")
    p.add_argument("--all", action="store_true"); p.add_argument("--dry", action="store_true")
    sub.add_parser("drafts")
    p = sub.add_parser("delete-draft"); p.add_argument("draft_id"); p.add_argument("--dry", action="store_true")
    p = sub.add_parser("archive"); p.add_argument("msg_id"); p.add_argument("--dry", action="store_true")
    p = sub.add_parser("housekeep"); p.add_argument("--days", type=int, default=14)
    p.add_argument("--dry", action="store_true")
    args = ap.parse_args()
    if args.cmd == "label":  # "-A" would read as an option, so the changes are taken verbatim
        args.dry = "--dry" in args.changes
        args.changes = [c for c in args.changes if c != "--dry"]
        if not args.changes:
            ap.error("label needs at least one +LABEL or -LABEL")
    svc = None if args.cmd in ("text", "fetch") else gmail_service()
    {"list": cmd_list, "attachments": cmd_attachments, "pdfs": cmd_attachments, "text": cmd_text,
     "fetch": cmd_fetch, "forward": cmd_forward, "label": cmd_label, "archive": cmd_archive, "draft": cmd_draft,
     "drafts": cmd_drafts, "delete-draft": cmd_delete_draft, "housekeep": cmd_housekeep,
     "reply-draft": cmd_reply_draft, "send-reply": cmd_send_reply, "forward-draft": cmd_forward_draft, "send-draft": cmd_send_draft,
     "clean-draft": cmd_clean_draft, "done": cmd_done, "inbox-cleanup": cmd_inbox_cleanup}[args.cmd](svc, args)


if __name__ == "__main__":
    main()
