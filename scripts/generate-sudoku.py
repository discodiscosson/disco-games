#!/usr/bin/env python3
"""Generate and validate Sudoku givens. SQL contains no solutions."""
import argparse
import random

PEERS = [
    {j for j in range(81) if i != j and (
        i // 9 == j // 9 or i % 9 == j % 9 or (i // 27, i % 9 // 3) == (j // 27, j % 9 // 3)
    )} for i in range(81)
]
DIGITS = set(range(1, 10))


def solve(board, limit=2, rng=None):
    """Enumerate up to limit solutions, using minimum remaining values."""
    solutions = []

    def search():
        cells = [(DIGITS - {board[j] for j in PEERS[i]}, i) for i in range(81) if not board[i]]
        if not cells:
            solutions.append(board[:])
            return
        choices, cell = min(cells, key=lambda item: len(item[0]))
        choices = sorted(choices)
        if rng is not None:
            rng.shuffle(choices)
        for digit in choices:
            board[cell] = digit
            search()
            board[cell] = 0
            if len(solutions) == limit:
                break

    if any(board[i] and board[i] in {board[j] for j in PEERS[i]} for i in range(81)):
        return solutions
    search()
    return solutions


UNITS = [[9*r+c for c in range(9)] for r in range(9)] + [
    [9*r+c for r in range(9)] for c in range(9)
] + [[base+9*r+c for r in range(3) for c in range(3)]
     for base in (0, 3, 6, 27, 30, 33, 54, 57, 60)]


def residual(board):
    """Count cells still ambiguous after exhausting four logical techniques."""
    masks = [{n} if n else DIGITS.copy() for n in board]
    while True:
        before = sum(map(len, masks))
        for i, mask in enumerate(masks):
            if len(mask) == 1:
                for j in PEERS[i]:
                    masks[j] -= mask
        for unit in UNITS:
            for digit in DIGITS:
                places = [i for i in unit if digit in masks[i]]
                if len(places) == 1:
                    masks[places[0]] = {digit}
                elif 2 <= len(places) <= 3:
                    # Locked candidates in a row/column and box intersection.
                    for j in set.intersection(*(PEERS[i] for i in places)):
                        masks[j].discard(digit)
            for i in unit:
                pair = masks[i]
                if len(pair) == 2 and sum(masks[j] == pair for j in unit) == 2:
                    for j in unit:
                        if masks[j] != pair:
                            masks[j] -= pair
        if sum(map(len, masks)) == before:
            return sum(len(mask) > 1 for mask in masks)


def generate(rng, hard=False):
    board = solve([0] * 81, limit=1, rng=rng)[0]
    cells = list(range(81))
    rng.shuffle(cells)
    clues = 81
    for i in cells:
        digit, board[i] = board[i], 0
        if len(solve(board)) != 1:
            board[i] = digit
        else:
            clues -= 1
        if clues == (26 if hard else 34):
            break
    assert len(solve(board)) == 1
    return ''.join(map(str, board))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--seed', type=int, required=True)
    parser.add_argument('--weeks', type=int, default=104)
    parser.add_argument('--hard', action='store_true')
    args = parser.parse_args()
    if not 1 <= args.weeks <= 260:
        parser.error('weeks must be between 1 and 260')
    rng = random.Random(args.seed)
    puzzles = []
    schema = 'sudoku_hard_private' if args.hard else 'sudoku_private'
    while len(puzzles) < args.weeks:
        puzzle = generate(rng, args.hard)
        # Original bank peaks at 38 ambiguous cells after logical reduction.
        if not args.hard or residual(list(map(int, puzzle))) >= 40:
            puzzles.append(puzzle)
    assert len(set(puzzles)) == args.weeks
    print(f'BEGIN;\nLOCK TABLE {schema}.puzzles IN SHARE ROW EXCLUSIVE MODE;')
    print(f"""WITH start_day AS (
 SELECT greatest(sudoku_private.week_of(statement_timestamp()),max(week)+7) AS week FROM {schema}.puzzles
), bank(offset_week,givens) AS (VALUES""")
    print(',\n'.join(f" ({offset},'{board}')" for offset, board in enumerate(puzzles)))
    print(f') INSERT INTO {schema}.puzzles(week,givens)\nSELECT start_day.week + offset_week*7,givens FROM start_day,bank;\nCOMMIT;')


if __name__ == '__main__':
    main()
