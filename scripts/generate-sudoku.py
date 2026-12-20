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


def generate(rng):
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
        if clues == 34:
            break
    assert len(solve(board)) == 1
    return ''.join(map(str, board))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--seed', type=int, required=True)
    parser.add_argument('--weeks', type=int, default=104)
    args = parser.parse_args()
    if not 1 <= args.weeks <= 260:
        parser.error('weeks must be between 1 and 260')
    rng = random.Random(args.seed)
    puzzles = [generate(rng) for _ in range(args.weeks)]
    assert len(set(puzzles)) == args.weeks
    print('BEGIN;\nLOCK TABLE sudoku_private.puzzles IN SHARE ROW EXCLUSIVE MODE;')
    print("""WITH start_day AS (
 SELECT greatest(sudoku_private.week_of(statement_timestamp()),max(week)+7) AS week FROM sudoku_private.puzzles
), bank(offset_week,givens) AS (VALUES""")
    print(',\n'.join(f" ({offset},'{board}')" for offset, board in enumerate(puzzles)))
    print(') INSERT INTO sudoku_private.puzzles(week,givens)\nSELECT start_day.week + offset_week*7,givens FROM start_day,bank;\nCOMMIT;')


if __name__ == '__main__':
    main()
