#!/usr/bin/env python3
"""Brief screen: a local full-screen display the brief chat drives while Kriss talks by voice.

The page only shows; every change comes from this command. Data (deck, attachments, state) lives in
~/Library/Application Support/kb-kriss/brief/, never in the repo (raw mail). Stdlib only.

  deck start [--no-window]   start the server (if needed) and open the full-screen window (if none is open)
  deck load FILE.json        prepare attachments and show a new deck (see README.md for the format)
  deck go N|next|prev|first|last|overview
  deck show slide|message|reply|thread|sources|attachment [K [PAGE]]
  deck page N|next|prev      page of the attachment on screen
  deck zoom in|out|fit       zoom the attachment on screen
  deck scroll down|up|top    scroll the text layer on screen
  deck mark N done|sent|later|task|skip|open [NOTE]    (N may be a list: 3,5,7 or 3-7)
  deck update N FILE.json    merge fields into slide N (e.g. a rewritten reply)
  deck job ID "label" [--done|--failed] [--note TEXT]   background work shown in the corner
  deck note "text"           one short line at the bottom of the screen ("" clears)
  deck status                where the screen is
  deck restart               restart the server (after a code change); the window stays
  deck stop [--keep]         stop the server, close the window and delete the deck and attachments
"""
import json, os, shutil, signal, subprocess, sys, threading, time, urllib.request
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path

PORT = int(os.environ.get("BRIEF_PORT", "8791"))
HOST = "127.0.0.1"
BASE = f"http://{HOST}:{PORT}"
DATA = Path.home() / "Library/Application Support/kb-kriss/brief"
HERE = Path(__file__).resolve().parent
FILES = DATA / "files"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
PROFILE = DATA / "chrome-profile"

# ---------------------------------------------------------------- server

class State:
    def __init__(self):
        self.cond = threading.Condition()
        self.ver = 0
        self.deck = {}
        self.deck_ver = 0
        self.ui = {"cursor": 0, "view": "slide", "att": 0, "page": 0, "zoom": 1, "scroll": 0,
                   "marks": {}, "jobs": [], "note": ""}
        self.clients = 0
        DATA.mkdir(parents=True, exist_ok=True)
        try:
            self.deck = json.loads((DATA / "deck.json").read_text())
            self.deck_ver = int(time.time())
        except Exception:
            pass
        try:
            self.ui.update(json.loads((DATA / "state.json").read_text()))
        except Exception:
            pass

    def changed(self):
        self.ver += 1
        (DATA / "state.json").write_text(json.dumps(self.ui))
        self.cond.notify_all()

    def snapshot(self):
        return {"ver": self.ver, "deck_ver": self.deck_ver, "page_ver": int((HERE / "viewer.html").stat().st_mtime), **self.ui}


S = None


def slides():
    return S.deck.get("slides", [])


def apply(cmd):
    """Apply one command from the CLI. Returns (ok, message)."""
    op = cmd.get("op")
    u = S.ui
    n = len(slides())
    if op == "reload":
        S.deck = json.loads((DATA / "deck.json").read_text())
        S.deck_ver += 1
        u.update({"cursor": 0, "view": "slide", "att": 0, "page": 0, "zoom": 1, "scroll": 0, "marks": {}, "jobs": [], "note": ""})
        return True, f"{len(slides())} slides"
    if op == "go":
        t = str(cmd["to"])
        if t == "overview":
            u["view"] = "overview"
            return True, "overview"
        cur = u["cursor"]
        idx = {"next": cur + 1, "prev": cur - 1, "first": 0, "last": n - 1}.get(t)
        if idx is None:
            idx = find_slide(t)
            if idx is None:
                return False, f"no slide {t}"
        idx = max(0, min(n - 1, idx))
        u.update({"cursor": idx, "view": "slide", "att": 0, "page": 0, "zoom": 1, "scroll": 0})
        return True, title_of(idx)
    if op == "show":
        v = cmd["view"]
        s = slides()[u["cursor"]] if n else {}
        if v == "attachment":
            atts = s.get("attachments", [])
            if not atts:
                return False, "no attachments on this slide"
            k = max(1, min(len(atts), int(cmd.get("k") or 1))) - 1
            pages = atts[k].get("pages") or [None]
            p = max(1, min(len(pages), int(cmd.get("page") or 1))) - 1
            u.update({"view": "attachment", "att": k, "page": p, "zoom": 1})
            return True, f"{atts[k].get('name')} page {p + 1}/{len(pages)}"
        if v not in ("slide", "message", "reply", "thread", "sources"):
            return False, f"unknown view {v}"
        if v != "slide" and not s.get(v):
            return False, f"this slide has no {v}"
        u.update({"view": v, "scroll": 0})
        return True, v
    if op == "page":
        s = slides()[u["cursor"]]
        pages = (s.get("attachments") or [{}])[u["att"]].get("pages") or [None]
        t = str(cmd["to"])
        p = {"next": u["page"] + 1, "prev": u["page"] - 1}.get(t, None)
        p = int(t) - 1 if p is None else p
        u["page"] = max(0, min(len(pages) - 1, p))
        u["view"] = "attachment"
        return True, f"page {u['page'] + 1}/{len(pages)}"
    if op == "zoom":
        z = {"in": min(3, u["zoom"] + 0.6), "out": max(1, u["zoom"] - 0.6), "fit": 1}[cmd["how"]]
        u["zoom"] = round(z, 2)
        return True, f"zoom {u['zoom']}"
    if op == "scroll":
        u["scroll"] = 0 if cmd["how"] == "top" else max(0, u["scroll"] + (1 if cmd["how"] == "down" else -1))
        return True, f"scroll {u['scroll']}"
    if op == "mark":
        group_rows = {str(r.get("n")) for s in slides() for r in s.get("items", [])}
        for t in expand(cmd["which"]):
            i = None if t in group_rows else find_slide(t)
            if i is None and t not in group_rows:
                return False, f"no item {t}"
            # marks are keyed by the row number Kriss hears (slide n or a row inside a group slide)
            sid = t if i is None else str(slides()[i].get("n", slides()[i]["id"]))
            if cmd["status"] == "open":
                u["marks"].pop(sid, None)
            else:
                u["marks"][sid] = {"status": cmd["status"], "note": cmd.get("note", "")}
        return True, "marked"
    if op == "update":
        i = find_slide(str(cmd["which"]))
        if i is None:
            return False, "no such slide"
        slides()[i].update(cmd["fields"])
        (DATA / "deck.json").write_text(json.dumps(S.deck, ensure_ascii=False))
        S.deck_ver += 1
        return True, "updated"
    if op == "job":
        jobs = [j for j in u["jobs"] if j["id"] != cmd["id"]]
        old = next((j for j in u["jobs"] if j["id"] == cmd["id"]), {})
        jobs.append({"id": cmd["id"], "label": cmd.get("label") or old.get("label", cmd["id"]),
                     "state": cmd.get("state", "running"), "note": cmd.get("note", ""), "at": time.time()})
        u["jobs"] = jobs[-12:]
        return True, "job"
    if op == "note":
        u["note"] = cmd.get("text", "")
        return True, "note"
    return False, f"unknown op {op}"


def expand(spec):
    out = []
    for part in str(spec).split(","):
        if "-" in part and part.replace("-", "").isdigit():
            a, b = part.split("-")
            out += [str(x) for x in range(int(a), int(b) + 1)]
        elif part:
            out.append(part)
    return out


def find_slide(t):
    """A slide is found by its row number n (what Kriss hears), else by id, else by 1-based position with '#'."""
    for i, s in enumerate(slides()):
        if str(s.get("n", "")) == t or s.get("id") == t:
            return i
    for i, s in enumerate(slides()):  # a row inside a group slide → that slide
        if any(str(r.get("n", "")) == t for r in s.get("items", [])):
            return i
    if t.startswith("#") and t[1:].isdigit():
        return int(t[1:]) - 1
    return None


def title_of(i):
    s = slides()[i]
    return f"{s.get('n', '#' + str(i + 1))}: {s.get('title', '')}"


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, code, body, ctype="application/json", cache=False):
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False).encode()
        elif isinstance(body, str):
            body = body.encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "max-age=86400" if cache else "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        p = self.path.split("?")[0]
        if p == "/":
            return self.send(200, (HERE / "viewer.html").read_bytes(), "text/html; charset=utf-8")
        if p == "/deck":
            with S.cond:
                return self.send(200, {"deck_ver": S.deck_ver, "deck": S.deck})
        if p == "/state":
            with S.cond:
                return self.send(200, {**S.snapshot(), "clients": S.clients,
                                       "title": title_of(S.ui["cursor"]) if slides() else ""})
        if p == "/events":
            return self.events()
        if p.startswith("/f/"):
            f = (FILES / p[3:]).resolve()
            if not str(f).startswith(str(FILES.resolve())) or not f.is_file():
                return self.send(404, {"error": "not found"})
            ctype = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".gif": "image/gif",
                     ".webp": "image/webp", ".pdf": "application/pdf"}.get(f.suffix.lower(), "application/octet-stream")
            return self.send(200, f.read_bytes(), ctype, cache=True)
        self.send(404, {"error": "not found"})

    def do_POST(self):
        if self.path != "/cmd":
            return self.send(404, {"error": "not found"})
        # Only the deck command may drive the screen: a web page would send an Origin header.
        if self.headers.get("Origin") or self.headers.get("Content-Type") != "application/json":
            return self.send(403, {"ok": False, "msg": "forbidden"})
        cmd = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        with S.cond:
            try:
                ok, msg = apply(cmd)
            except Exception as e:  # report, never crash the server
                ok, msg = False, f"{type(e).__name__}: {e}"
            if ok:
                S.changed()
        self.send(200 if ok else 400, {"ok": ok, "msg": msg})

    def events(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        with S.cond:
            S.clients += 1
        last = -1
        try:
            while True:
                with S.cond:
                    if S.ver == last:
                        S.cond.wait(timeout=15)
                    snap = S.snapshot() if S.ver != last else None
                    if snap:
                        last = S.ver
                if snap:
                    self.wfile.write(f"data: {json.dumps(snap)}\n\n".encode())
                else:
                    self.wfile.write(b": ping\n\n")
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        finally:
            with S.cond:
                S.clients -= 1


def serve():
    global S
    S = State()
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    srv.daemon_threads = True
    (DATA / "server.pid").write_text(str(os.getpid()))
    srv.serve_forever()

# ---------------------------------------------------------------- client


def call(path, body=None, timeout=5):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        return json.loads(e.read())


def running():
    try:
        call("/state", timeout=1)
        return True
    except Exception:
        return False


def cmd(body):
    if not running():
        sys.exit("brief screen is not running: deck start")
    r = call("/cmd", body)
    print(r.get("msg", r))
    sys.exit(0 if r.get("ok") else 1)


def start(open_window=True):
    if not running():
        DATA.mkdir(parents=True, exist_ok=True)
        log = open(DATA / "server.log", "a")
        subprocess.Popen([sys.executable, str(Path(__file__).resolve()), "serve"], stdout=log, stderr=log,
                         stdin=subprocess.DEVNULL, start_new_session=True)
        for _ in range(50):
            if running():
                break
            time.sleep(0.1)
        else:
            sys.exit(f"server did not start, see {DATA / 'server.log'}")
    st = call("/state")
    if open_window and st.get("clients", 0) == 0:
        # A closed window leaves its Chrome running with no window, and a new launch then shows nothing.
        subprocess.run(["pkill", "-f", f"user-data-dir={PROFILE}"], check=False)
        time.sleep(0.8)
        # A Chrome instance of its own (separate profile): app window, full screen, no tabs or toolbars.
        subprocess.Popen([CHROME, f"--user-data-dir={PROFILE}", f"--app={BASE}/", "--start-fullscreen",
                          "--no-first-run", "--no-default-browser-check", "--disable-features=Translate",
                          "--hide-crash-restore-bubble"],
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    print(f"brief screen at {BASE}/ ({len(json.loads((DATA / 'deck.json').read_text())['slides']) if (DATA / 'deck.json').exists() else 0} slides)")


def stop(wipe=False):
    subprocess.run(["pkill", "-f", f"user-data-dir={PROFILE}"], check=False)
    try:
        os.kill(int((DATA / "server.pid").read_text()), signal.SIGTERM)
    except Exception:
        pass
    if wipe:  # raw mail never outlives the brief (kb-kriss AGENTS.md §2.1)
        for f in ("deck.json", "state.json"):
            (DATA / f).unlink(missing_ok=True)
        shutil.rmtree(FILES, ignore_errors=True)
    print("stopped" + (", deck and attachments deleted" if wipe else ""))

# ---------------------------------------------------------------- attachments


PDF_TOOL = DATA / "bin/pdfpages"


def pdf_tool():
    src = HERE / "pdfpages.swift"
    if not PDF_TOOL.exists() or PDF_TOOL.stat().st_mtime < src.stat().st_mtime:
        PDF_TOOL.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(["swiftc", "-O", str(src), "-o", str(PDF_TOOL)], check=True, capture_output=True)
    return PDF_TOOL


IMG = {".jpg", ".jpeg", ".png", ".gif", ".heic", ".webp", ".tif", ".tiff", ".bmp"}


def prepare_attachment(src, outdir, max_pages=15):
    """Turn one file into page images the screen can show at once. Returns {kind, pages, thumb}."""
    src = Path(src)
    outdir.mkdir(parents=True, exist_ok=True)
    ext = src.suffix.lower()
    if ext == ".pdf":
        r = subprocess.run([str(pdf_tool()), str(src), str(outdir), str(max_pages), "2000"],
                           capture_output=True, text=True)
        lines = r.stdout.split()
        total = int(lines[0]) if lines and lines[0].isdigit() else 0
        pages = sorted(outdir.glob("p*.jpg"), key=lambda p: int(p.stem[1:]))
        return {"kind": "pdf", "pages": pages, "total": total}
    if ext in IMG:
        out = outdir / "p1.jpg"
        subprocess.run(["sips", "-Z", "2200", "-s", "format", "jpeg", "-s", "formatOptions", "85", str(src),
                        "--out", str(out)], capture_output=True)
        return {"kind": "image", "pages": [out] if out.exists() else [], "total": 1}
    # Anything else (xlsx, docx, …): Quick Look's picture of the first page.
    subprocess.run(["qlmanage", "-t", "-s", "1800", "-o", str(outdir), str(src)], capture_output=True)
    pngs = list(outdir.glob("*.png"))
    if pngs:
        out = outdir / "p1.png"
        pngs[0].rename(out)
        return {"kind": "preview", "pages": [out], "total": 1}
    return {"kind": "file", "pages": [], "total": 0}


def load(path):
    deck = json.loads(Path(path).read_text())
    slides_ = deck.get("slides", [])
    if not slides_:
        sys.exit("deck has no slides")
    ids = set()
    for i, s in enumerate(slides_):
        s.setdefault("id", f"s{i + 1}")
        if s["id"] in ids:
            sys.exit(f"duplicate slide id {s['id']}")
        ids.add(s["id"])
    if FILES.exists():
        shutil.rmtree(FILES)
    FILES.mkdir(parents=True)
    t0 = time.time()
    for s in slides_:
        for k, a in enumerate(s.get("attachments", [])):
            src = a.get("src")
            if not src or not Path(src).exists():
                a.update({"kind": "missing", "pages": []})
                print(f"! slide {s.get('n', s['id'])}: attachment not found: {src}", file=sys.stderr)
                continue
            rel = f"{s['id']}/{k + 1}"
            info = prepare_attachment(src, FILES / rel)
            a.update({"kind": info["kind"], "total": info["total"],
                      "pages": [f"/f/{rel}/{p.name}" for p in info["pages"]]})
            a.setdefault("name", Path(src).name)
            a.pop("src", None)  # the screen never needs local paths
    (DATA / "deck.json").write_text(json.dumps(deck, ensure_ascii=False))
    n_att = sum(len(s.get("attachments", [])) for s in slides_)
    print(f"prepared {len(slides_)} slides, {n_att} attachments in {time.time() - t0:.1f}s")
    if running():
        r = call("/cmd", {"op": "reload"})
        print("screen:", r.get("msg"))

# ---------------------------------------------------------------- main


def main(argv):
    if not argv or argv[0] in ("-h", "--help", "help"):
        print(__doc__)
        return
    op, a = argv[0], argv[1:]
    if op == "serve":
        return serve()
    if op == "start":
        return start(open_window="--no-window" not in a)
    if op == "stop":
        return stop(wipe="--keep" not in a)
    if op == "restart":  # new server code; the open window reconnects by itself
        try:
            os.kill(int((DATA / "server.pid").read_text()), signal.SIGTERM)
            time.sleep(0.3)
        except Exception:
            pass
        return start(open_window=False)
    if op == "load":
        return load(a[0])
    if op == "status":
        if not running():
            print("not running")
            return
        st = call("/state")
        print(f"slide {st['title']} · view {st['view']} · windows {st['clients']} · marked {len(st['marks'])}")
        return
    if op == "go":
        return cmd({"op": "go", "to": a[0]})
    if op == "show":
        return cmd({"op": "show", "view": a[0], "k": a[1] if len(a) > 1 else None, "page": a[2] if len(a) > 2 else None})
    if op in ("page", "zoom", "scroll"):
        return cmd({"op": op, ("to" if op == "page" else "how"): a[0]})
    if op == "mark":
        return cmd({"op": "mark", "which": a[0], "status": a[1], "note": " ".join(a[2:])})
    if op == "update":
        return cmd({"op": "update", "which": a[0], "fields": json.loads(Path(a[1]).read_text())})
    if op == "job":
        state = "done" if "--done" in a else "failed" if "--failed" in a else "running"
        note = a[a.index("--note") + 1] if "--note" in a else ""
        label = a[1] if len(a) > 1 and not a[1].startswith("--") else None
        return cmd({"op": "job", "id": a[0], "label": label, "state": state, "note": note})
    if op == "note":
        return cmd({"op": "note", "text": " ".join(a)})
    sys.exit(f"unknown command {op}; deck help")


if __name__ == "__main__":
    main(sys.argv[1:])
