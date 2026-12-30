#!/usr/bin/env python3
"""Regression checks for plain-language labels on SARAH's core screens.

These are source-copy checks, not a substitute for Compose rendering, accessibility,
or physical-device acceptance.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
APP = ROOT / "app/src/main/java/com/familyhub/app/ui"

def source(relative: str) -> str:
    return (APP / relative).read_text(encoding="utf-8")

finance = source("money/FinanceHome.kt")
health = source("health/HealthScreen.kt")
family = source("modules/FamilyScreens.kt")

checks = {
    "Finance explains Personal and Family views": (
        "Showing transactions shared with your family." in finance
        and "Showing your personal transactions." in finance
    ),
    "Finance explains the review action": (
        "Check for mistakes" in finance and "Find payments that may need fixing." in finance
    ),
    "Finance does not describe the monthly difference as a bank balance": (
        "Difference between this month's income and spending." in finance
        and "Money left after this month's spending." not in finance
    ),
    "Finance uses everyday section names": (
        'SectionHeader("Where your money goes", "See details")' in finance
        and 'SectionHeader("Recent transactions", "View all")' in finance
    ),
    "Health explains what the dashboard contains and privacy": (
        "Your activity, medicines and health records in one place." in health
        and "stay private unless you choose to share them." in health
    ),
    "Health explains connected apps and devices": (
        'Text("Apps and devices"' in health
        and "Connect Health Connect to bring steps in from supported apps and watches." in health
    ),
    "Health uses a plain calorie label": '"Calories (est.)"' in health,
    "Health explains BMI without presenting it as a diagnosis": (
        "Body mass index (BMI):" in health and "not a diagnosis." in health
    ),
    "Family explains invites and member management": (
        "Invite people, approve requests and choose what each person can see or change." in family
        and "People asking to join" in family
        and "People in your family (" in family
    ),
    "Family access options are short and explained": (
        'P.NONE to "No access"' in family
        and 'P.VIEW to "View only"' in family
        and 'P.EDIT to "View & edit"' in family
        and "View only lets them read it without making changes." in family
    ),
    "Settings explains its purpose": (
        "Choose how SARAH works, what it can access and how your information is saved." in family
    ),
    "Settings replaces technical labels": (
        'GroupedRow("What SARAH remembers"' in family
        and 'GroupedRow("Back up or restore your data"' in family
        and 'GroupedRow("Background battery settings"' in family
        and 'GroupedRow("App status"' in family
    ),
}

failed = [name for name, passed in checks.items() if not passed]
for name, passed in checks.items():
    print(("PASS " if passed else "FAIL ") + name)
print(f"{len(checks) - len(failed)}/{len(checks)} checks passed")
if failed:
    raise SystemExit(1)
