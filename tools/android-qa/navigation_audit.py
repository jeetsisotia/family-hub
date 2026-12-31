#!/usr/bin/env python3
"""Source-only catalogue audit. Distinguish direct discovery from contextual paths and legacy aliases.
It does not prove runtime reachability, authorization, rendering, or physical acceptance.
"""
import collections
import pathlib
import re
import sys
import build_matrix

SRC = build_matrix.SRC
UI = SRC / "ui"


def catalogue():
    text = (UI / "home/YouScreen.kt").read_text()
    body = text.split("val LIBRARY:", 1)[1].split("/**\n * App Hub:", 1)[0]
    result = {}
    for name, group in re.findall(r'LibCategory\("([^"]+)"(.*?)(?=LibCategory\("|\Z)', body, re.S):
        result[name] = re.findall(r'LibItem\("([^"]+)",\s*"([^"]+)"', group)
    return result


# These aren't feature-directory destinations. Each is reachable from the named logical parent or an intentional
# compatibility route. Keep all QA routes, even ones that exercise an alternate historical UI or synthetic state.
SETTINGS = {
    "profile": "You / profile", "families": "You / membership", "children": "You / membership",
    "space_sharing": "You / privacy", "privacy": "You / privacy", "spaces": "You / active space",
    "you": "You", "settings": "You / Settings", "profile_hub": "You (legacy profile hub)",
    "appearance": "Settings / Appearance", "app_design": "Settings / Appearance",
    "arrange": "You / Personalization", "arrange_home": "You / Personalization",
    "ai_providers": "Settings / AI", "ai_settings": "Settings / AI", "ai_memory": "Settings / AI",
    "connectors": "Settings / Connected apps", "plugins": "Settings / Advanced",
    "data_tools": "Settings / Data & backup", "app_health": "Settings / Help", "tour": "You / Help", "version_notes": "You / Help",
    "update_available": "You / Help", "update_current": "You / Help",
}
CONTEXT = {
    "accounts": "Money / Accounts / Manage all", "debit_cards": "Money / Accounts / debit cards",
    "loans": "Money / Loans / Manage all", "card_list": "Money / Credit cards / Manage all",
    "reward_rules": "Money / Card rewards / Reward rules",
    "duplicates": "Money / Check for mistakes", "transactions_untagged": "Money / Check for mistakes",
    "transactions_uncategorised": "Money / Check for mistakes", "transactions_other": "Money / Check for mistakes",
    "transactions_emi_doubles": "Money / Check for mistakes", "sos": "Family / Safety + Home SOS",
    "family_tab": "Family / Members (primary tab alias)", "chat_list": "Family / Chat (primary tab alias)",
    "notifications": "Home / attention inbox", "search": "Home / global search", "search_q": "Search / synthetic query",
    "home": "Home", "home_scrolled": "Home / QA scroll state", "import_shared": "Capture / system share",
    "agent_hub": "SARAH / agent discovery", "ai_home": "SARAH / agent landing",
    "ask": "SARAH", "assistant_family": "SARAH / contextual family actions",
    "assistant_new": "SARAH / new chat", "assistant_tidy": "SARAH / test actions",
    "assistant_voice": "SARAH / voice", "universal": "SARAH / chat",
    "universal_connected": "SARAH / connected chat", "ai_recat": "SARAH / money action test",
    "access_sheet": "Family / member access", "sheet_transaction": "Money / transaction detail",
    "txn_sheet": "Money / all ledger entries detail", "txn_select": "Money / ledger selection",
    "form_expense": "Money / expense form", "form_edit_expense": "Money / expense edit form",
}
LEGACY = {
    "money_features": "Explore / Money (compatibility alias)",
    "home_hub": "Explore / Home & Living (compatibility alias)",
    "life_hub": "Explore (cross-category compatibility alias)",
    "reminders_hub": "Explore (cross-category compatibility alias)",
    "apps_hub": "Explore (alternate route)", "more": "Explore (legacy tab alias)",
}


def route_plan():
    cats = catalogue()
    owners = {r: f"Explore / {parent} / {label}" for parent, entries in cats.items() for r, label in entries}
    all_routes = build_matrix.source_routes()
    out = {}
    for route in sorted(set(all_routes) | set(owners)):
        if route in owners:
            out[route] = ("canonical", owners[route])
        elif route in SETTINGS:
            out[route] = ("settings", SETTINGS[route])
        elif route in CONTEXT:
            out[route] = ("context/QA", CONTEXT[route])
        elif route in LEGACY:
            out[route] = ("compatibility", LEGACY[route])
        elif route in build_matrix.HOOKS:
            out[route] = ("QA hook", "Synthetic diagnostic only")
        elif route.startswith("form:"):
            base = route.split(":", 1)[1]
            out[route] = ("form", owners.get(base, CONTEXT.get(base, "Record editor")) + " / form")
        else:
            out[route] = ("needs placement review", "Unclassified")
    return out


def verify():
    cats = catalogue()
    flat = [r for group in cats.values() for r, _ in group]
    assert len(cats) == 8, "Expected 8 canonical product categories"
    assert not [r for r, n in collections.Counter(flat).items() if n > 1], "Duplicate canonical route"
    assert not set(flat) & set(LEGACY), "Nested legacy catalogue in Explore"
    assert not set(flat) & set(SETTINGS), "Setting repeated in feature catalogue"
    hubs = (UI / "hub/Hubs.kt").read_text().split("object Hubs", 1)[1].split("/** The access section", 1)[0]
    children = set(re.findall(r'HubItem\("([^"]+)"', hubs))
    assert not children - set(flat) - set(SETTINGS), f"Hub entries lost: {children - set(flat) - set(SETTINGS)}"
    known = set(build_matrix.source_routes())
    # These production routes open primary tabs and have known dedicated Demo aliases.
    main = (SRC / "MainActivity.kt").read_text()
    special = {"family": "PrimaryTab.FAMILY", "chats": "PrimaryTab.CHATS"}
    for key, tab in special.items():
        assert f'"{key}" -> openDestination({tab})' in main
    assert not set(flat) - known - set(special), f"Unregistered catalogue routes: {set(flat) - known - set(special)}"
    assert not any(v[0] == "needs placement review" for v in route_plan().values()), "Unclassified QA route"
    assert "MoneyShortcuts(" not in (UI / "money/FinanceHome.kt").read_text()
    assert "MoneyShortcuts(onOpen)" not in (UI / "modules/ModuleScreen.kt").read_text()
    assert "HubTiles(com.familyhub.app.ui.hub.Hubs.health.items" not in (UI / "health/HealthScreen.kt").read_text()
    assert 'FinanceModule.copy(title = "All ledger entries")' in main
    assert 'showModuleSummary = route != "finance_all"' in main
    assert "updateBudget(env.familyId, value)" in (UI / "family/Phase3Screens.kt").read_text()
    extra = (UI / "ExtraRoutes.kt").read_text()
    alias_targets = {
        '"apps_hub" -> com.familyhub.app.ui.home.AppHubScreen(env, showBack = true)',
        '"money_features" -> com.familyhub.app.ui.home.AppHubScreen(env, categoryFocus = "Money", showBack = true)',
        '"home_hub" -> com.familyhub.app.ui.home.AppHubScreen(env, showBack = true)',
        '"life_hub", "reminders_hub" -> com.familyhub.app.ui.home.AppHubScreen(env, showBack = true)',
    }
    assert all(target in extra for target in alias_targets), "Legacy hubs must resolve to canonical Explore"
    assert "HubScreen(Hubs.money, env)" not in extra, "Money alias still renders a duplicate catalogue"
    assert "Hubs.screens[route]" not in extra, "Legacy hub fallback still renders duplicate catalogues"
    assert '"home_hub" -> com.familyhub.app.ui.home.AppHubScreen(env, categoryFocus' not in extra, \
        "Home alias would lose legacy staff and vehicles outside Home & Living"
    assert "expandExploreOrder(env.userDoc.stringList(\"moduleOrder\"))" in extra
    assert "expandExploreHiddenRoutes(env.userDoc.stringList(\"hiddenModules\").toSet())" in extra
    assert "all = com.familyhub.app.ui.home.ExploreDestinations" in extra
    assert 'title = "Customize Explore"' in extra
    assert '"more" -> selectPrimary(PrimaryTab.EXPLORE)' in main
    assert "PrimaryTab.MORE -> MoreHubGrid(" not in main
    assert "PrimaryTab.MORE -> com.familyhub.app.ui.home.AppHubScreen" in main
    assert "import com.familyhub.app.ui.navigation.MoreHubGrid" not in main
    demo = (SRC / "DemoActivity.kt").read_text()
    assert 'route == "more" -> com.familyhub.app.ui.home.AppHubScreen(env)' in demo
    assert "MoreHubGrid(" not in demo, "Demo preview still renders the obsolete duplicate catalogue"
    you = (UI / "home/YouScreen.kt").read_text()
    # Searching narrows results; it must never bypass the selected Personal/Family space.
    assert "words.isNotEmpty() || if (fam)" not in you
    assert "offered(item, category) && com.familyhub.app.ui.navigation.RouteScopeRegistry.visibleIn(item.route, fam)" in you
    assert "categoryFocus == null || category.title == categoryFocus" in you
    assert 'val savedOrder = env.userDoc.stringList("moduleOrder")' in you
    assert 'val savedHidden = env.userDoc.stringList("hiddenModules").toSet()' in you
    assert "item.route !in hiddenRoutes && routeVisible(item.route, access)" in you
    assert "fun expandExploreOrder" in you and "fun expandExploreHiddenRoutes" in you
    # A hidden old hub tile must not hide the features that were inside it, and search must not call the other space's items missing.
    assert "Set<String> = saved - legacyContainers" in you
    assert all(f'"{hub}"' in you.split("val legacyContainers = setOf(")[1].split(")")[0]
               for hub in ("money_features", "home_hub", "life_hub", "reminders_hub", "apps_hub", "more"))
    assert "cats.isEmpty() && elsewhere.isEmpty()" in you and 'Text("Show in $space")' in you
    assert "if (showBack)" in you and "Icon(Icons.Outlined.ArrowBack, contentDescription = \"Back\")" in you
    home = (UI / "home/HomeScreen.kt").read_text()
    # The visible Chores shortcut must open the Chores destination, not the Household page.
    assert 'QuickAction("chores", "Chores", Icons.Outlined.CleaningServices, "chores", familyOnly = true)' in home
    from route_scope_audit import verify_sources, REGISTRY
    verify_sources(you, REGISTRY.read_text(encoding="utf-8"))
    counts = collections.Counter(v[0] for v in route_plan().values())
    return len(flat), counts


if __name__ == "__main__":
    total, counts = verify()
    print(f"NAVIGATION SOURCE AUDIT: PASS — {total} direct discovery routes; {dict(counts)}")
    if "--report" in sys.argv:
        print("\n| Route | Placement | Canonical owner / contextual purpose |\n|---|---|---|")
        for route, (kind, owner) in route_plan().items():
            print(f"| `{route}` | {kind} | {owner} |")
