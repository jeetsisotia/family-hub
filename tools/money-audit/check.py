#!/usr/bin/env python3
"""Money must be added up in whole paise (Ledger.paise / Ledger.sumRupees), never by adding rupee Doubles.

Fails when a `.sumOf { ... }` whose body reads a money field (amount, amountInr, outstanding, amountDue, balance,
refundAmount) does not go through paise.
Only single-line lambdas are scanned; a multi-line sum must still use Ledger.sumRupees by convention. Run: python3 tools/money-audit/check.py [--self-test]
"""
import pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parents[2] / "app/src/main/java"
MONEY = re.compile(r"\b(amount|amountInr|outstanding|amountDue|balance|refundAmount|spendAmount)\b")
SAFE = re.compile(r"\bpaise\s*\(|::paise\b|paiseOf\s*\(|sumRupees")
# Known non-money sums that happen to use one of the words (file:line text fragments); keep this list short.
ALLOWED: set = set()


def strip_comments(text):
    """Blank out // line comments (keeping line numbers) so commented-out code is not scanned."""
    return "\n".join(re.sub(r"^\s*//.*$", "", l) for l in text.splitlines())


def bodies(text):
    """Yield (offset, body) for each `.sumOf { ... }` lambda in the text, balancing braces across lines."""
    for m in re.finditer(r"\.sumOf\s*(?:<[^>]*>)?\s*\{", text):
        depth, i = 1, m.end()
        while i < len(text) and depth:
            depth += {"{": 1, "}": -1}.get(text[i], 0)
            i += 1
        yield m.start(), text[m.end():i - 1]


def scan(text, name="<text>"):
    bad = []
    text = strip_comments(text)
    lines = text.splitlines()
    for off, b in bodies(text):
        n = text.count("\n", 0, off) + 1
        line = lines[n - 1] if n - 1 < len(lines) else ""
        if MONEY.search(b) and not SAFE.search(b) and not any(a in f"{name}:{line}" for a in ALLOWED):
            bad.append(f"{name}:{n}: {line.strip()[:160]}")
    return bad


def self_test():
    assert scan("val t = dues.sumOf { it.amount }"), "plain Double sum must fail"
    assert scan('val t = hits.sumOf { it.num("amountInr") ?: 0.0 }'), "amountInr sum must fail"
    assert not scan("val t = dues.sumOf { paise(it.amount) }"), "paise sum is fine"
    assert not scan("val t = Ledger.sumRupees(dues) { it.amount }"), "sumRupees is fine"
    assert not scan("val n = list.sumOf { it.count }"), "non-money sums are fine"
    assert not scan("// dues.sumOf { it.amount }"), "comments are ignored"
    assert scan("val t = dues.sumOf {\n    it.amount\n}"), "a multi-line Double sum must fail"
    assert not scan("val t = dues.sumOf {\n    paise(it.amount)\n}"), "a multi-line paise sum is fine"
    print("money-audit self-test: PASS")


if __name__ == "__main__":
    if "--self-test" in sys.argv:
        self_test()
        sys.exit(0)
    bad = [b for f in sorted(ROOT.rglob("*.kt")) for b in scan(f.read_text(encoding="utf-8"), str(f.relative_to(ROOT.parents[2])))]
    for b in bad:
        print("FAIL money sum without paise:", b)
    print(f"money-audit: {'FAIL' if bad else 'PASS'} ({len(bad)} finding(s))")
    sys.exit(1 if bad else 0)
