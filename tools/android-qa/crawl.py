#!/usr/bin/env python3
"""Drive the installed app on an emulator: open each route with synthetic data, interact, capture evidence.

    crawl.py --routes routes.txt --out results [--taps 8] [--variants dark] [--pkg com.familyhub.app]

Runs only inside the CI emulator (adb on PATH). No real account is used: DemoActivity renders each screen
with the built-in synthetic family (tools/fixtures). For each route it saves, under OUT/<id>/:
  base.png/xml (opened), scroll-N.png/xml, tap-N.png/xml (after tapping a control), result.json
and appends one line to OUT/results.jsonl. Crash and ANR evidence goes to OUT/logcat-*.txt.
"""
import argparse, json, re, subprocess, sys, time, pathlib, xml.etree.ElementTree as ET

SKIP_TAP = re.compile(r"sign.?out|log.?out|delete|remove|erase|reset|wipe|leave|uninstall", re.I)


def adb(*a, timeout=60, binary=False):
    r = subprocess.run(["adb", *a], capture_output=True, timeout=timeout)
    return r.stdout if binary else r.stdout.decode("utf-8", "replace")


def screen_size():
    m = re.findall(r"(\d+)x(\d+)", adb("shell", "wm", "size"))
    w, h = m[-1]
    d = re.findall(r"(\d+)", adb("shell", "wm", "density"))
    return int(w), int(h), int(d[-1]) if d else 420


def dump(path):
    for _ in range(3):
        adb("shell", "uiautomator", "dump", "/sdcard/ui.xml")
        data = adb("pull", "/sdcard/ui.xml", str(path))
        try:
            return ET.parse(path).getroot()
        except Exception:
            time.sleep(1)
    return None


def shot(path):
    path.write_bytes(adb("exec-out", "screencap", "-p", binary=True))


def clear_system_dialogs(d=None):
    """Dismiss emulator system dialogs ('Pixel Launcher isn't responding' under software rendering). True if one was shown."""
    shown = False
    for _ in range(3):
        adb("shell", "uiautomator", "dump", "/sdcard/sd.xml")
        try:
            root = ET.fromstring(adb("exec-out", "cat", "/sdcard/sd.xml"))
        except Exception:
            return shown
        ns = nodes(root)
        if not any(re.search(r"isn't responding|has stopped|keeps stopping", n["text"]) and not n["pkg"].startswith("com.familyhub") for n in ns):
            return shown
        shown = True
        wait = [n for n in ns if n["text"] == "Wait" and n["clickable"]] or [n for n in ns if n["text"] == "Wait"]
        if wait:
            x1, y1, x2, y2 = wait[0]["b"]; adb("shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))
        else:
            adb("shell", "input", "keyevent", "KEYCODE_BACK")
        time.sleep(2)
    return shown


def nodes(root):
    out = []
    for n in root.iter("node"):
        m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", n.get("bounds", ""))
        if not m:
            continue
        x1, y1, x2, y2 = map(int, m.groups())
        out.append({"text": n.get("text", ""), "desc": n.get("content-desc", ""), "cls": n.get("class", ""),
                    "clickable": n.get("clickable") == "true", "enabled": n.get("enabled") == "true",
                    "b": (x1, y1, x2, y2), "pkg": n.get("package", "")})
    return out


def crashes(pkg):
    log = adb("logcat", "-d", "-b", "crash") + adb("logcat", "-d", "-s", "ActivityManager:E", "AndroidRuntime:E")
    found = []
    if "FATAL EXCEPTION" in log and pkg in log:
        found.append("crash")
    if re.search(r"ANR in " + re.escape(pkg), log):
        found.append("anr")
    return found, log


def _hooks():
    try:
        m = json.loads((pathlib.Path(__file__).parent / "matrix.json").read_text())
        return {r["route"] for r in m["routes"] if r.get("kind") == "hook"}
    except Exception:
        return set()


HOOK_ROUTES = _hooks()


SPEECH_PKGS = {"com.google.android.googlequicksearchbox", "com.google.android.tts", "com.google.android.voicesearch",
               "com.android.speech", "com.google.android.as"}


def analyse(ns, w, h, dens, route):
    """Design and functional heuristics on the UI hierarchy. Each finding is a candidate defect to confirm on the screenshot."""
    f = []
    app = [n for n in ns if n["pkg"] and n["pkg"].startswith("com.familyhub")]
    texts = [n["text"] for n in app if n["text"]]
    if any("Unknown screen" in t for t in texts):
        f.append(("functional", "route not wired: shows 'Unknown screen'"))
    if re.sub(r"^(dark:|solid:|limited:)+", "", route) not in HOOK_ROUTES and len(texts) + len([n for n in app if n["desc"]]) < 3:
        speech = [n for n in ns if n["pkg"] in SPEECH_PKGS]
        if speech:
            # The screen handed off to the system speech recogniser (another app, e.g. "Didn't catch that"): the emulator
            # has no microphone input. Not an app verdict; covered by the physical-device checklist.
            f.append(("blocked", "opened the system speech recogniser (" + speech[0]["pkg"] + "); needs a real microphone"))
        else:
            f.append(("functional", "screen is nearly empty (fewer than 3 labelled elements)"))
    mt = int(48 * dens / 160)
    # Controls cut off by the screen edge or a scrolling container only show part of their real area (and slivers
    # under 12dp are clipped chips), so they are judged when scrolled fully into view, never from the clipped bounds.
    edge = max(2, int(2 * dens / 160))
    sliver = int(12 * dens / 160)
    def fully_visible(n):
        return n["b"][1] > edge and n["b"][3] < h - edge and n["b"][0] > edge and n["b"][2] < w - edge \
            and (n["b"][2] - n["b"][0]) >= sliver and (n["b"][3] - n["b"][1]) >= sliver
    small = [n for n in app if n["clickable"] and n["enabled"] and fully_visible(n)
             and ((n["b"][2] - n["b"][0]) < mt * 0.75 or (n["b"][3] - n["b"][1]) < mt * 0.75)]
    if small:
        det = "; ".join(f"{(n['text'] or n['desc'] or n['cls'].rsplit('.',1)[-1])[:28]!r} {round((n['b'][2]-n['b'][0])*160/dens)}x{round((n['b'][3]-n['b'][1])*160/dens)}dp @{n['b'][0]},{n['b'][1]}" for n in small[:6])
        f.append(("design", f"{len(small)} tappable control(s) smaller than 48dp: {det}"))
    unlabeled = [n for n in app if n["clickable"] and n["enabled"] and not n["text"] and not n["desc"] and n["cls"].endswith(("ImageView", "ImageButton"))]
    if unlabeled:
        f.append(("accessibility", f"{len(unlabeled)} icon control(s) without a content description"))
    off = [n for n in app if n["b"][2] > w + 2 or n["b"][0] < -2]
    horizontally_scrolling = any(n["cls"].endswith("HorizontalScrollView") for n in app)
    if off and not horizontally_scrolling and len(off) > 3:
        f.append(("design", f"{len(off)} element(s) extend beyond the screen width (clipped content)"))
    return f


def tap_targets(ns, w, h, limit):
    seen, out = set(), []
    for n in ns:
        if not (n["clickable"] and n["enabled"] and n["pkg"].startswith("com.familyhub")):
            continue
        label = n["text"] or n["desc"]
        if SKIP_TAP.search(label):
            continue
        x1, y1, x2, y2 = n["b"]
        if x2 - x1 < 10 or y2 - y1 < 10 or y1 > h * 0.97 or x1 >= w or y2 <= 0:
            continue
        key = (label, (x1 // 40, y1 // 40))
        if key in seen:
            continue
        seen.add(key)
        out.append((label or n["cls"].rsplit(".", 1)[-1], (x1 + x2) // 2, (y1 + y2) // 2))
    return out[:limit]


THUMBS = [0]


def evidence(rec, d, ns, a):
    """Print structured evidence to the job log (artifact downloads can be blocked; logs and annotations stay readable)."""
    print(f"::group::EVIDENCE {rec['route']} [{rec['status']}]")
    print("labels:", " | ".join(rec.get("labels", [])[:40]))
    for k, m in rec["findings"]:
        print(f"FINDING {k}: {m}")
    for t in rec["taps"]:
        print(f"TAP {t['n']} {t['label']!r} -> {' | '.join(t.get('labels', [])[:8])}{' CRASH' if t['crash'] else ''}{' LEFT_APP' if t.get('left_app') else ''}")
    if rec["status"] != "pass" and THUMBS[0] < a.thumbs:
        THUMBS[0] += 1
        try:
            subprocess.run(["convert", str(d / "base.png"), "-resize", "320x", "-quality", "45", str(d / "t.jpg")], check=True, timeout=30)
            import base64
            print(f"SHOT_{rec['id']}:" + base64.b64encode((d / "t.jpg").read_bytes()).decode())
        except Exception as e:
            print("thumbnail failed:", e)
    print("::endgroup::")
    for k, m in rec["findings"]:
        lvl = "error" if k in ("crash", "anr", "functional") else "warning"
        print(f"::{lvl} title=QA {k} {rec['route']}::{m[:300]}")


def launch(pkg, route):
    adb("shell", "am", "force-stop", pkg)
    adb("logcat", "-c")
    adb("shell", "am", "start", "-W", "-n", f"{pkg}/.DemoActivity", "--es", "route", route, timeout=90)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--routes", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--taps", type=int, default=6)
    ap.add_argument("--variants", default="")
    ap.add_argument("--pkg", default="com.familyhub.app")
    ap.add_argument("--wait", type=float, default=4.0)
    ap.add_argument("--thumbs", type=int, default=40)
    a = ap.parse_args()
    out = pathlib.Path(a.out); out.mkdir(parents=True, exist_ok=True)
    routes = [l.strip() for l in open(a.routes) if l.strip() and not l.startswith("#")]
    variants = [""] + [v + ":" for v in a.variants.split(",") if v]
    w, h, dens = screen_size()
    adb("shell", "settings", "put", "global", "window_animation_scale", "0")
    adb("shell", "settings", "put", "global", "hide_error_dialogs", "1")
    res = open(out / "results.jsonl", "a")
    for base_route in routes:
        for var in variants:
            route = var + base_route
            rid = route.replace(":", "_")
            d = out / rid; d.mkdir(exist_ok=True)
            rec = {"route": route, "id": rid, "status": "pass", "findings": [], "taps": [], "t0": time.time()}
            try:
                launch(a.pkg, route)
                time.sleep(a.wait)
                if clear_system_dialogs():
                    rec["system_dialog"] = True
                    time.sleep(2)
                shot(d / "base.png")
                root = dump(d / "base.xml")
                if root is None:
                    rec["findings"].append(["functional", "UI hierarchy could not be captured"])
                else:
                    ns = nodes(root)
                    rec["findings"] += [list(x) for x in analyse(ns, w, h, dens, route)]
                    rec["labels"] = sorted({n["text"] for n in ns if n["text"] and n["pkg"].startswith("com.familyhub")})[:60]
                    for i in (1, 2):
                        adb("shell", "input", "swipe", str(w // 2), str(h * 8 // 10), str(w // 2), str(h * 2 // 10), "400")
                        time.sleep(1.2)
                        shot(d / f"scroll-{i}.png"); rs = dump(d / f"scroll-{i}.xml")
                        if rs is not None:
                            for x in analyse(nodes(rs), w, h, dens, route):
                                if list(x) not in rec["findings"] and x[0] == "design":
                                    rec["findings"].append(list(x))
                    adb("shell", "input", "swipe", str(w // 2), str(h * 2 // 10), str(w // 2), str(h * 9 // 10), "300")
                    time.sleep(0.8)
                    root0 = dump(d / "base2.xml")
                    for i, (label, x, y) in enumerate(tap_targets(nodes(root0 or root), w, h, a.taps), 1):
                        before, _ = crashes(a.pkg)
                        adb("shell", "input", "tap", str(x), str(y))
                        time.sleep(1.8)
                        shot(d / f"tap-{i}.png")
                        r2 = dump(d / f"tap-{i}.xml")
                        c, _ = crashes(a.pkg)
                        t = {"n": i, "label": label[:60], "crash": bool(c)}
                        if r2 is not None:
                            t["labels"] = sorted({n["text"] for n in nodes(r2) if n["text"] and n["pkg"].startswith("com.familyhub")})[:20]
                            t["left_app"] = not any(n["pkg"].startswith("com.familyhub") for n in nodes(r2))
                        rec["taps"].append(t)
                        if c:
                            rec["findings"].append(["crash", f"app crashed after tapping {label!r}"])
                            break
                        adb("shell", "input", "keyevent", "KEYCODE_BACK")
                        time.sleep(0.8)
                        if t.get("left_app") or not any(n["pkg"].startswith("com.familyhub") for n in nodes(dump(d / "back.xml") or root)):
                            launch(a.pkg, route); time.sleep(a.wait)
                c, log = crashes(a.pkg)
                for kind in c:
                    rec["findings"].append([kind, f"{kind.upper()} detected on {route}"])
                if c:
                    (out / f"logcat-{rid}.txt").write_text(log[-20000:])
            except subprocess.TimeoutExpired:
                rec["findings"].append(["functional", "adb command timed out (emulator or app hung)"])
            rec["dt"] = round(time.time() - rec.pop("t0"), 1)
            if rec.get("system_dialog") and any(k == "functional" for k, _ in rec["findings"]):
                # An emulator system dialog still covered the app after dismissal: infrastructure, not an app verdict.
                rec["findings"] = [["blocked", "emulator system dialog obscured the screen; re-run to test it"]]
                rec["status"] = "blocked"
            elif any(k in ("crash", "anr", "functional") for k, _ in rec["findings"]):
                rec["status"] = "fail"
            elif any(k == "blocked" for k, _ in rec["findings"]):
                rec["status"] = "blocked"
            elif rec["findings"]:
                rec["status"] = "warn"
            (d / "result.json").write_text(json.dumps(rec, indent=1))
            evidence(rec, d, [], a)
            res.write(json.dumps(rec) + "\n"); res.flush()
            print(f"{rec['status'].upper():5} {route} ({rec['dt']}s) {[f[1] for f in rec['findings']][:2]}", flush=True)
    full = adb("logcat", "-d")
    (out / "logcat-full.txt").write_text(full[-400000:])
    sys.exit(0)


if __name__ == "__main__":
    main()
