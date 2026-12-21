"""Generate private Killer batches. Never commit the output, including the seed."""
import collections
import itertools
import json
import random
import runpy
import secrets
import sys
from pathlib import Path

classic = runpy.run_path(str(Path(__file__).with_name('generate-sudoku.py')))
units = classic['UNITS']
cells = range(81)
digits = range(1, 10)
neighbors = [[j for j in cells if abs(i//9-j//9)+abs(i%9-j%9)==1] for i in cells]
options = collections.defaultdict(list)
for size in range(1, 4):
    for perm in itertools.permutations(digits, size):
        options[size, sum(perm)].append(perm)


def partition(rng, answer):
    free = set(cells)
    groups = []
    while free:
        i = rng.choice(sorted(free))
        free.remove(i)
        group = [i]
        for _ in range(2 if rng.random() < .23 else 1):
            choices = sorted({n for j in group for n in neighbors[j] if n in free
                              and all(answer[n] != answer[x] for x in group)})
            if not choices:
                break
            j = rng.choice(choices)
            group.append(j)
            free.remove(j)
        groups.append(sorted(group))
    return [[sum(answer[i] for i in g), g] for g in sorted(groups)]


def reduce_grid(cages, advanced=False):
    """Fixed point of cage permutations, peer elimination and hidden singles."""
    d = [set(digits) for _ in cells]
    allowed = [(g, options[len(g), total]) for total, g in cages]
    if advanced:
        for unit in units:
            inside = [(t, g) for t, g in cages if set(g) <= set(unit)]
            rest = sorted(set(unit).difference(*(g for _, g in inside)))
            if 1 <= len(rest) <= 3:
                allowed.append((rest, options[len(rest), 45-sum(t for t, _ in inside)]))
    while True:
        before = sum(map(len, d))
        for j, (group, perms) in enumerate(allowed):
            valid = [p for p in perms if all(x in d[i] for x, i in zip(p, group))]
            allowed[j] = group, valid
            for i, support in zip(group, zip(*valid)):
                d[i].intersection_update(support)
        for unit in units:
            fixed = {next(iter(d[i])) for i in unit if len(d[i]) == 1}
            for i in unit:
                if len(d[i]) > 1:
                    d[i] -= fixed
            for digit in digits:
                places = [i for i in unit if digit in d[i]]
                if len(places) == 1:
                    d[places[0]] = {digit}
            if advanced:
                for i in unit:
                    if len(d[i]) == 2 and sum(d[i] == d[j] for j in unit) == 2:
                        for j in unit:
                            if d[i] != d[j]:
                                d[j] -= d[i]
        if sum(map(len, d)) == before:
            return sum(len(x)>1 for x in d)


def batch(seed, count):
    rng = random.Random(seed)
    bank = [[], []]
    layouts = set()
    while min(map(len, bank)) < count:
        answer = classic['solve']([0]*81, limit=1, rng=rng)[0]
        for _ in range(60):
            cages = partition(rng, answer)
            singles = sum(len(g)==1 for _, g in cages)
            if singles > 3:
                continue
            residual = reduce_grid(cages)
            hard = int(residual > 0)
            if len(bank[hard]) >= count or (hard and (residual < 30 or reduce_grid(cages, True))):
                continue
            key = tuple(tuple(g) for _, g in cages)
            if key in layouts:
                continue
            layouts.add(key)
            bank[hard].append(dict(cages=cages, residual=residual, solution=''.join(map(str, answer))))
            print(*map(len, bank), singles, residual, flush=True)
            break
    return bank


if __name__ == '__main__':
    dest = Path(sys.argv[1]).resolve()
    if Path(__file__).resolve().parents[1] in dest.parents:
        sys.exit('Use a private directory outside the repository')
    seed = secrets.randbits(128)
    result = batch(seed, int(sys.argv[2]) if len(sys.argv)>2 else 104)
    with dest.open('x') as out:
        json.dump(dict(seed=seed, modes=result), out)
