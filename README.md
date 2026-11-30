# rubiks-cube-solver-01 — Two-phase Rubik's Cube solver

[![make.fun bounty](https://img.shields.io/badge/make.fun-rubiks--cube--solver--01-blue)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![Prize $175](https://img.shields.io/badge/prize-%24175-green)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![License MIT](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)

A Rubik's Cube solver for the [make.fun](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129) bounty `rubiks-cube-solver-01-run-20261129`.

`main.ts` reads ten scrambled cubes from `/input/<id>/cube.txt` and writes a solving move string to `/output/<id>/solution.txt` for each, inside one 60-second wall budget for the whole set, deterministically (byte-identical across runs — the search is budgeted in nodes, never in wall-clock time).

How it solves:

- **Kociemba two-phase search, written from scratch** — cubie model, twist/flip/slice and corner/edge permutation coordinates with move tables and BFS pruning tables built at startup.
- **Phase 1** searches to the subgroup `<U, D, R2, F2, L2, B2>`; **phase 2** finishes inside it, with three pruning tables (UR-to-UL, UB-to-DF and URF-to-DLF, each combined with slice permutation and corner parity).
- **Two passes per cube** — a first solution of at most 22 moves, then a node-budgeted improvement pass that keeps searching for shorter solutions.

Practice-set score (kit scorer, 10 instances): **658,015** — house baseline `two-phase 1.0.0` scores **564,967** on the same set. All 10 instances answered.

## Run

```sh
node main.ts   # reads /input, writes /output (or MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR)
```

Node 22+, no dependencies, no network.
