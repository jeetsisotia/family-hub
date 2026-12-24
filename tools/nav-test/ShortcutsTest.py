"""Every app-icon shortcut opens a screen that exists, has its own labels and icon, and never asks for an action (2.8 shortcuts)."""
import pathlib, re, sys
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parents[2] / "app/src/main"
A = "{http://schemas.android.com/apk/res/android}"
fails = 0


def check(name, ok, detail=""):
    global fails
    fails += not ok
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f" {detail}"))


extra = (ROOT / "java/com/familyhub/app/ui/ExtraRoutes.kt").read_text(encoding="utf-8")
routes = set(re.findall(r'"([a-z0-9_]+)"', re.search(r"val ExtraRouteIds[^=]*=\s*setOf\((.*?)\n\)", extra, re.S).group(1)))
handled = set(re.findall(r'^        "([a-z0-9_]+)" ->', extra, re.M))
strings = {e.get("name"): e.text for e in ET.parse(ROOT / "res/values/strings.xml").getroot()}
items = ET.parse(ROOT / "res/xml/shortcuts.xml").getroot().findall("shortcut")
ids = [i.get(A + "shortcutId") for i in items]

check("launchers show at most four", 1 <= len(items) <= 4, len(items))
check("ids are unique and the pinned SOS id is kept", len(set(ids)) == len(ids) and ids[0] == "sos", ids)
for i in items:
    sid = i.get(A + "shortcutId")
    intents = i.findall("intent")
    extras = [e for n in intents for e in n.findall("extra")]
    route = extras[0].get(A + "value") if extras else None
    check(f"{sid}: opens only MainActivity", len(intents) == 1 and intents[0].get(A + "targetClass") == "com.familyhub.app.MainActivity"
          and intents[0].get(A + "targetPackage") == "com.familyhub.app")
    check(f"{sid}: carries only a route that has a screen", [e.get(A + "name") for e in extras] == ["open_route"] and route in routes and route in handled, route)
    for kind in ("Short", "Long"):
        key = (i.get(A + f"shortcut{kind}Label") or "").removeprefix("@string/")
        check(f"{sid}: {kind.lower()} label exists and fits", 0 < len(strings.get(key) or "") <= (12 if kind == "Short" else 25), strings.get(key))
    icon = i.get(A + "icon")
    check(f"{sid}: icon exists", icon == "@mipmap/ic_launcher" or (ROOT / "res" / (icon.removeprefix("@") + ".xml")).is_file(), icon)
print("ALL PASSED" if not fails else f"FAILURES: {fails}")
sys.exit(1 if fails else 0)
