import check_writers as c
A, B = "a" * 40, "b" * 40
def commit(sha=A, ok=True, login="claude"):
    return {"sha": sha, "commit": {"verification": {"verified": ok, "reason": "valid" if ok else "unsigned"}}, "committer": {"login": login} if login else None}
assert c.judge(commit(), set()) is None
assert c.judge(commit(login="web-flow"), set()) is None
assert "not signed" in c.judge(commit(ok=False), set())
assert "not signed" in c.judge(commit(ok=False, login="claude"), set()), "a claimed name is not proof"
assert "not an authorised" in c.judge(commit(login="jeetsisotia"), set())
assert "not an authorised" in c.judge(commit(login=None), set())
assert c.judge(commit(ok=False), {A}) is None
assert c.judge(commit(sha=B, ok=False), {A}) is not None, "a pin covers one id only"
assert c.pinned_ids(f"# note\n\nhistory {A}  # why\n") == [["history", A]]
for bad in ("commit abc", f"any {A}", A):
    try: c.pinned_ids(bad)
    except SystemExit: pass
    else: raise AssertionError(bad)
print("PASS authorised writer rules")
