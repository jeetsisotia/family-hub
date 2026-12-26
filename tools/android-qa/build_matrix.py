#!/usr/bin/env python3
"""Build or verify the Android QA screen matrix from the app source.

    build_matrix.py            write matrix.json (every route the Demo harness can open)
    build_matrix.py --check    fail if matrix.json is missing a route that exists in the source
    build_matrix.py --refresh  regenerate matrix.json and list routes added/removed since the committed one (never fails:
                               a new route is tested automatically, nobody has to edit the matrix first)

Routes come from ExtraRouteIds, every ModuleDef route (plus its form: variant) and the
literal routes DemoActivity handles itself. Only Android sources are read.
"""
import json, re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = ROOT / "app/src/main/java/com/familyhub/app"
OUT = pathlib.Path(__file__).with_name("matrix.json")

# Route -> owner workspace group (roadmap: eight groups). Unknown routes land in "Other" and are listed in the report.
GROUPS = {
    "Money": "finance transactions accounts_home loans_home due_calendar transfer statement_import cards import categories duplicates recurring budget_planner money_intel reports accuracy insights periods debit_cards card_list policies budget expenses income accounts loans".split(),
    "Health": "health_hub gym medicines vitals habits workouts food fitness health".split(),
    "Life": "calendar reminders reminders_hub planner goals challenges weekly_brief shopping life_hub notifications capture_inbox decisions occasions".split(),
    "Family": "family_tab families family_inbox children spaces space_sharing shared_with_me chat_list calls safety sos access_sheet pets school".split(),
    "Home & Living": "home household home_hub arrange_home".split(),
    "Travel & Vehicles": "travel agent_trip agent_cab vehicles vehicle".split(),
    "Work & Learning": "agent_jobs career_profile study research".split(),
    "Studio & Tools": "tools browser services agent agent_tasks automations plugins model_lab apps_hub data_tools".split(),
    "SARAH & Search": "assistant assistant_voice assistant_family assistant_new ask universal universal_connected search search_q omni ai_home ai_settings ai_providers ai_memory connectors approvals agent_hub".split(),
    "Settings & You": "settings appearance app_design app_health privacy profile profile_hub you activity arrange update_available update_current version_notes tour more".split(),
}
GROUPS["Money"] += "tax_records insurance_claims card_rewards reward_rules finance_all forecast fin_health fx_report investments_home merchant_rules money_features money_plans ai_recat form_expense form_edit_expense sheet_transaction txn_sheet txn_select settle subscriptions orders".split()
GROUPS["Life"] += "birthdays chores notes memories meals wishlist alerts home_scrolled documents notices meeting_notes".split()
GROUPS["Family"] += "emergency staff group_call group_ringing call_keyboard".split()
GROUPS["Home & Living"] += "home_vault maintenance property places".split()
GROUPS["Work & Learning"] += "projects flashcards knowledge".split()
GROUPS["SARAH & Search"] += "assistant_tidy command_centre".split()
GROUPS["Settings & You"] += "sync_offline sync_saved import_shared".split()
ROUTE_GROUP = {r: g for g, rs in GROUPS.items() for r in rs}


def group_of(route):
    base = route.split(":")[-1] if route.startswith(("form:", "dark:", "solid:", "limited:")) else route
    if base.startswith("transactions_"):
        return "Money"
    return ROUTE_GROUP.get(base) or ROUTE_GROUP.get(route.split(":")[0]) or "Other"


def read(p):
    return p.read_text(encoding="utf-8", errors="replace")


def source_routes():
    routes = {}
    extra = read(SRC / "ui/ExtraRoutes.kt")
    m = re.search(r"val ExtraRouteIds[^=]*=\s*setOf\((.*?)\n\)", extra, re.S)
    for r in re.findall(r'"([a-z0-9_]+)"', m.group(1) if m else ""):
        routes[r] = "ExtraRoutes.kt"
    for p in (SRC / "ui/modules").glob("*.kt"):
        for r in re.findall(r'^\s*route = "([a-z0-9_]+)"', read(p), re.M):
            routes[r] = "modules/" + p.name
            routes["form:" + r] = "modules/" + p.name
    demo = read(SRC / "DemoActivity.kt")
    for r in re.findall(r'route == "([a-z0-9_]+)"', demo):
        if r not in ("brandbar", "call_service_stress"):
            routes.setdefault(r, "DemoActivity.kt")
    # Pure test hooks, not user screens.
    for skip in HOOKS:
        routes.setdefault(skip, "DemoActivity.kt")
    return routes


# Pure test hooks (minimal screens that exist to drive one check), not user screens: crash/ANR/wiring are still
# checked, but not "nearly empty".
HOOKS = ("sync_offline", "sync_saved", "group_ringing", "group_call", "call_keyboard")


def module_forms():
    """route -> how a generic create scenario can fill the module's form: collection, type and the text/number fields.
    Modules whose required fields need a picker (date, choice, member, photo, time) are listed as unsupported, not skipped."""
    out = {}
    for p in (SRC / "ui/modules").glob("*.kt"):
        text = read(p)
        for m in re.finditer(r"ModuleDef\((.*?)\n\)\n", text, re.S):
            body = m.group(1)
            route = re.search(r'route = "([a-z0-9_]+)"', body)
            coll = re.search(r'collection = "([A-Za-z0-9_]+)"', body)
            if not route or not coll:
                continue
            typ = re.search(r'typeValue = "([A-Za-z0-9_]+)"', body)
            fields = []
            for f in re.finditer(r'FieldDef\("([A-Za-z0-9_]+)",\s*"([^"]+)"([^)]*)\)', body):
                rest = f.group(3)
                kind = (re.search(r"FieldType\.([A-Z]+)", rest) or [None, "TEXT"])[1]
                fields.append({"key": f.group(1), "label": f.group(2), "type": kind, "required": "required = true" in rest})
            need = [x for x in fields if x["required"]]
            ok = bool(need) and all(x["type"] in ("TEXT", "NUMBER") for x in need)
            out[route.group(1)] = {"collection": coll.group(1), "type": typ.group(1) if typ else "", "supported": ok,
                                   "fill": [{"label": x["label"], "number": x["type"] == "NUMBER"} for x in need] if ok else []}
    return out


def build():
    forms = module_forms()
    items = []
    for route, src in sorted(source_routes().items()):
        item = {"id": route.replace(":", "_"), "route": route, "group": group_of(route), "source": src,
                "kind": "hook" if route in HOOKS else "screen"}
        if route in forms:
            item["form"] = forms[route]
        items.append(item)
    return {"generated_from": "app sources", "count": len(items), "routes": items}


def main():
    cur = build()
    if "--refresh" in sys.argv:
        old = json.loads(OUT.read_text()) if OUT.exists() else {"routes": []}
        have = {r["route"] for r in old["routes"]}
        now = {r["route"] for r in cur["routes"]}
        OUT.write_text(json.dumps(cur, indent=1) + "\n")
        print(f"QA matrix regenerated from the source: {len(now)} routes; new: {sorted(now - have) or '-'}; removed: {sorted(have - now) or '-'}")
        other = [r["route"] for r in cur["routes"] if r["group"] == "Other"]
        if other:
            print(f"::notice title=QA matrix::routes without a workspace group (tested anyway): {other}")
        return
    if "--check" in sys.argv:
        old = json.loads(OUT.read_text()) if OUT.exists() else {"routes": []}
        have = {r["route"] for r in old["routes"]}
        missing = sorted({r["route"] for r in cur["routes"]} - have)
        stale = sorted(have - {r["route"] for r in cur["routes"]})
        if missing or stale:
            print("QA matrix is out of date. Run tools/android-qa/build_matrix.py.\n missing:", missing, "\n stale:", stale)
            sys.exit(1)
        print(f"QA matrix covers all {len(have)} routes.")
        return
    OUT.write_text(json.dumps(cur, indent=1) + "\n")
    other = [r["route"] for r in cur["routes"] if r["group"] == "Other"]
    print(f"Wrote {cur['count']} routes; {len(other)} not yet assigned to a workspace group: {other}")


if __name__ == "__main__":
    main()
