#!/usr/bin/env python3
"""Shard-balancing PROPOSAL for the emulator smoke script (QA-owned analysis; does not change tools/smoke/shard.py or any workflow).

shard.py splits the script into contiguous section blocks and balances a HEURISTIC weight (sleep seconds + line counts). Historical shard times show the
heuristic mispredicts (see --history). This tool takes MEASURED seconds per section and returns the best contiguous split under the same rules, and proves
the split preserves coverage (every body line exactly once, original order, same prologue/helpers/tail), which is the property shard.py --check enforces.

    shard_calibrate.py smoke.sh --history          compare heuristic prediction with recorded shard durations
    shard_calibrate.py smoke.sh --times t.json 5   t.json = {"<section index>": seconds, ...} measured per section
    shard_calibrate.py --extract build-apk.yml out.sh   extract smoke.sh from the workflow
"""
import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'smoke'))
import shard as S

# Recorded shard job durations in seconds (GitHub Actions job timings of workflow_dispatch build-apk runs, 17-18 Dec 2026), index = shard 1..5.
HISTORY = {
    '50225841837': [985, 771, 627, 792, 866],
    '50215925735': [956, 768, 627, 809, 808],
}


def extract(workflow, out):
    t = open(workflow).read().split('\n')
    a = next(i for i, l in enumerate(t) if "cat > smoke.sh <<'SCRIPT'" in l)
    b = next(i for i in range(a + 1, len(t)) if t[i].strip() == 'SCRIPT')
    ind = len(t[a + 1]) - len(t[a + 1].lstrip())
    open(out, 'w').write('\n'.join(l[ind:] if l.startswith(' ' * ind) else l for l in t[a + 1:b]) + '\n')


def split_with(text, weights, k):
    """Same output as shard.shard but with the given per-section weights; returns [(shard script, group)]."""
    prologue, funcs, blocks, tail = S.parse(text)
    groups = S.partition(weights, k)
    res = []
    for g in groups:
        out = prologue + funcs
        for b in g:
            out += blocks[b]
        out += tail
        res.append(('\n'.join(out) + '\n', g))
    return res


def covers_exactly_once(text, weights, k):
    prologue, funcs, blocks, tail = S.parse(text)
    res = split_with(text, weights, k)
    flat = [i for _, g in res for i in g]
    if flat != list(range(len(blocks))):
        return False, 'sections lost, duplicated or reordered'
    body = [l for b in blocks for l in b]
    run = []
    for script, _ in res:
        part = script.split('\n')
        if part[:len(prologue) + len(funcs)] != prologue + funcs:
            return False, 'shard prologue/helpers differ'
        if part[len(part) - len(tail) - 1:len(part) - 1] != tail:
            return False, 'shard tail (crash check) differs'
        run += part[len(prologue) + len(funcs):len(part) - len(tail) - 1]
    return (run == body), ('ok' if run == body else 'body lines differ from the original script')


def makespan(weights, groups):
    return max(sum(weights[i] for i in g) for g in groups)


def main(argv):
    if argv and argv[0] == '--extract':
        extract(argv[1], argv[2]); return
    text = open(argv[0]).read()
    prologue, funcs, blocks, tail = S.parse(text)
    heur = [S.weight(b) for b in blocks]
    if '--history' in argv:
        groups = S.partition(heur, 5)
        gw = [sum(heur[i] for i in g) for g in groups]
        print('heuristic weight per shard:', gw)
        for run, dur in HISTORY.items():
            ratio = [round(d / w, 2) for d, w in zip(dur, gw)]
            print(f'run {run}: seconds {dur}  seconds-per-weight {ratio}  slowest/mean {max(dur) / (sum(dur) / len(dur)):.2f}')
        print('If the heuristic were right, seconds-per-weight would be equal across shards; the spread shows it is not.')
        print('Per-section times are needed to do better (shard totals cannot tell which section is mispredicted).')
        return
    k = int(argv[argv.index('--times') + 2])
    times = json.load(open(argv[argv.index('--times') + 1]))
    if sorted(int(x) for x in times) != list(range(len(blocks))):
        raise SystemExit(f'--times needs exactly one value per section 0..{len(blocks) - 1}')
    w = [max(1, int(round(float(times[str(i)])))) for i in range(len(blocks))]
    ok, why = covers_exactly_once(text, w, k)
    if not ok:
        raise SystemExit('coverage not preserved: ' + why)
    new = S.partition(w, k); old = S.partition(heur, k)
    print('current groups  :', old, 'predicted slowest shard (measured seconds):', makespan(w, old))
    print('proposed groups :', new, 'predicted slowest shard (measured seconds):', makespan(w, new))
    print('coverage preserved:', why)
    json.dump({'groups': new}, sys.stdout); print()


if __name__ == '__main__':
    main(sys.argv[1:])
