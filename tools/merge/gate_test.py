import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from gate import decide
def run(name, concl="success", status="completed", i=1): return {"name": name, "status": status, "conclusion": concl, "id": i}
good = [run(n) for n in ("android-compile", "assemble-debug", "tests", "rules", "CodeQL")]
cases = [
    ("all green merges", good, True),
    ("failed compile refuses (the #232 case)", [run("android-compile", "failure")] + good[1:], False),
    ("missing required check refuses", good[1:], False),
    ("pending required check refuses", [run("tests", None, "in_progress")] + [g for g in good if g["name"] != "tests"], False),
    ("failed optional check refuses", good + [run("CodeQL (python)", "failure")], False),
    ("cancelled refuses", [run("rules", "cancelled")] + [g for g in good if g["name"] != "rules"], False),
    ("no checks at all refuses", [], False),
    ("newer successful re-run wins", good + [run("android-compile", "failure", i=0)], True),
    ("newer failed re-run wins", good + [run("android-compile", "failure", i=9)], False),
]
fails = 0
for name, runs, want in cases:
    got, _ = decide(runs)
    print(("PASS " if got == want else "FAIL ") + name); fails += got != want
print("ALL PASSED (merge gate)" if not fails else f"{fails} FAILED"); sys.exit(1 if fails else 0)
