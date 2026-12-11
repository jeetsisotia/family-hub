#!/usr/bin/env python3
"""Split the emulator smoke script into parallel shards without editing it.

    shard.py smoke.sh INDEX COUNT   write shard INDEX (1-based) of COUNT to stdout
    shard.py --check smoke.sh COUNT verify every shard together covers the script exactly once
    shard.py --section smoke.sh TEXT  prologue + helpers + only the section(s) whose header contains TEXT + crash check

A shard is: the prologue (helpers, install, sign-in screens, demo()), every function
definition in the script (so a later section can use a helper defined earlier), the
section blocks assigned to it, and the final crash check. Sections are the blocks
that start with a column-0 "# ---- " header; the first block after the prologue
(the demo screen loops) is never split. Blocks are assigned in order, so the run
order inside a shard is the original order. No check line is edited or dropped.
"""
import re
import sys

FUNC_START = re.compile(r'^[A-Za-z_][A-Za-z_0-9]*\(\) *\{')
HEADER = '# ---- '
TAIL_MARK = 'adb logcat -d > shots/logcat.txt'


def parse(text):
    lines = text.split('\n')
    if lines and lines[-1] == '':
        lines.pop()
    prologue, funcs, blocks, tail = [], [], [], []
    tail_at = next(i for i, l in enumerate(lines) if l.startswith(TAIL_MARK))
    while tail_at > 0 and lines[tail_at - 1].startswith('sleep '):
        tail_at -= 1
    # The relaunch just before the final wait belongs to the crash check, so every shard ends
    # by starting the app again and confirming it stays up.
    if tail_at > 0 and lines[tail_at - 1].startswith('adb shell am start -n $PKG/.MainActivity'):
        tail_at -= 1
    body, tail = lines[:tail_at], lines[tail_at:]
    i, in_blocks, cur = 0, False, None
    demo_end = None
    while i < len(body):
        l = body[i]
        if FUNC_START.match(l):
            j = i
            if not l.rstrip().endswith('}') or l.rstrip().endswith('{'):
                while body[j] != '}':
                    j += 1
            funcs.extend(body[i:j + 1])
            if l.startswith('demo()'):
                demo_end = len(prologue)
                in_blocks = True
                cur = []
                blocks.append(cur)
            i = j + 1
            continue
        if not in_blocks:
            prologue.append(l)
        else:
            if l.startswith(HEADER) and not l.startswith('# ---- End ') and cur:
                cur = []
                blocks.append(cur)
            cur.append(l)
        i += 1
    if demo_end is None:
        raise SystemExit('demo() not found: the smoke script layout changed')
    return prologue, funcs, blocks, tail


def weight(block):
    w = 0
    for l in block:
        s = l.strip()
        w += sum(int(n) for n in re.findall(r'\bsleep (\d+)', s))
        if s.startswith('for r in'):
            w += 8 * (len(s.split(';')[0].split()) - 3)
        elif re.match(r'(demo|srch|recat|askq|hub_capture|txn_capture)\b', s):
            w += 10
        else:
            w += 1
    return w


def partition(weights, k):
    """Contiguous split into at most k groups minimising the largest group."""
    k = min(k, len(weights))
    lo, hi = max(weights), sum(weights)
    def groups(limit):
        out, cur, run = [], [], 0
        for i, w in enumerate(weights):
            if cur and run + w > limit:
                out.append(cur); cur, run = [], 0
            cur.append(i); run += w
        out.append(cur)
        return out
    while lo < hi:
        mid = (lo + hi) // 2
        if len(groups(mid)) <= k:
            hi = mid
        else:
            lo = mid + 1
    return groups(lo)


def shard(text, index, count):
    prologue, funcs, blocks, tail = parse(text)
    groups = partition([weight(b) for b in blocks], count)
    mine = groups[index - 1] if index <= len(groups) else []
    out = prologue + funcs
    for b in mine:
        out += blocks[b]
    out += tail
    return '\n'.join(out) + '\n', len(groups)


def main(argv):
    if argv[0] == '--check':
        text, count = open(argv[1]).read(), int(argv[2])
        prologue, funcs, blocks, tail = parse(text)
        groups = partition([weight(b) for b in blocks], count)
        flat = [i for g in groups for i in g]
        assert flat == list(range(len(blocks))), 'sections lost or reordered'
        body = [l for b in blocks for l in b]
        run = []
        for i in range(1, len(groups) + 1):
            part = shard(text, i, count)[0].split('\n')
            assert part[:len(prologue) + len(funcs)] == prologue + funcs, 'shard prologue differs'
            run += part[len(prologue) + len(funcs):len(part) - len(tail) - 1]
        assert run == body, 'shards do not cover the script exactly once, in order'
        print(f'OK: {len(blocks)} sections into {len(groups)} shards; {len(body)} body lines each run exactly once')
        return
    if argv[0] == '--section':
        prologue, funcs, blocks, tail = parse(open(argv[1]).read())
        mine = [b for b in blocks if b and b[0].startswith(HEADER) and argv[2] in b[0]]
        if not mine:
            raise SystemExit('no section header contains: ' + argv[2])
        sys.stdout.write('\n'.join(prologue + funcs + [l for b in mine for l in b] + tail) + '\n')
        return
    text, index, count = open(argv[0]).read(), int(argv[1]), int(argv[2])
    sys.stdout.write(shard(text, index, count)[0])


if __name__ == '__main__':
    main(sys.argv[1:])
