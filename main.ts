// Rubik's Cube solver, two-phase (Kociemba), written fresh in this session.
// One run answers a whole set of 10 cubes in /input/<id>/cube.txt, writing
// /output/<id>/solution.txt for each. Deterministic: the search is budgeted
// in nodes, never in wall-clock time, so two runs write identical bytes.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const FACES = 'URFDLB';
const MN = (m: number) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// factorials and binomials
const F = [1];
for (let i = 1; i <= 12; i++) F[i] = F[i - 1] * i;
const Cnk = (n: number, k: number) => {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return Math.round(r);
};

// The six quarter turns, as cubie permutations + orientation deltas.
// Corners URF UFL ULB UBR DFR DLF DBL DRB; edges UR UF UL UB DR DF DL DB FR FL BL BR.
const CP = [
  [3, 0, 1, 2, 4, 5, 6, 7], [4, 1, 2, 0, 7, 5, 6, 3], [1, 5, 2, 3, 0, 4, 6, 7],
  [0, 1, 2, 3, 5, 6, 7, 4], [0, 2, 6, 3, 4, 1, 5, 7], [0, 1, 3, 7, 4, 5, 2, 6],
];
const CO = [
  [0, 0, 0, 0, 0, 0, 0, 0], [2, 0, 0, 1, 1, 0, 0, 2], [1, 2, 0, 0, 2, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0], [0, 1, 2, 0, 0, 2, 1, 0], [0, 0, 1, 2, 0, 0, 2, 1],
];
const EP = [
  [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0],
  [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11],
  [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7],
];
const EO = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
];

// Working cube state, mutated in place (scratch arrays avoid allocation).
let cp = [0, 1, 2, 3, 4, 5, 6, 7];
let co = [0, 0, 0, 0, 0, 0, 0, 0];
let ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
let eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const sc = new Array(8);
const so = new Array(8);
const se = new Array(12);
const sf = new Array(12);
function resetCube() {
  for (let i = 0; i < 8; i++) { cp[i] = i; co[i] = 0; }
  for (let i = 0; i < 12; i++) { ep[i] = i; eo[i] = 0; }
}
function turnFace(f: number) {
  const c = CP[f], o = CO[f], e = EP[f], w = EO[f];
  for (let i = 0; i < 8; i++) { sc[i] = cp[c[i]]; so[i] = (co[c[i]] + o[i]) % 3; }
  for (let i = 0; i < 12; i++) { se[i] = ep[e[i]]; sf[i] = (eo[e[i]] + w[i]) % 2; }
  for (let i = 0; i < 8; i++) { cp[i] = sc[i]; co[i] = so[i]; }
  for (let i = 0; i < 12; i++) { ep[i] = se[i]; eo[i] = sf[i]; }
}
function applyMove(m: number) {
  const f = (m / 3) | 0;
  for (let k = 0; k <= m % 3; k++) turnFace(f);
}

// Facelet tables (Kociemba order U R F D L B, 9 facelets each, row by row).
const CF = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EF = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];
const CC = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EC = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];
function fromFacelets(s: string) {
  if (!/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CF[i][ori]] !== 'U' && s[CF[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const j = CC.findIndex((cc) => cc[0] === s[CF[i][ori]] && cc[1] === s[CF[i][(ori + 1) % 3]] && cc[2] === s[CF[i][(ori + 2) % 3]]);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j); c.cp[i] = j; c.co[i] = ori;
  }
  const seenE = new Set<number>();
  for (let i = 0; i < 12; i++) {
    const a = s[EF[i][0]], b = s[EF[i][1]];
    let j = EC.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) { j = EC.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j); c.ep[i] = j; c.eo[i] = o;
  }
  return c;
}

// Permutation coordinates: for a piece set S among N positions,
// coord = combRank * k! + permRank (colex combination + Lehmer permutation).
// With rev, positions are ranked from the end, so the solved state is 0
// even when the pieces belong at the end (the slice edges, FRtoBR).
function permGet(A: number[], S: number[], rev = false) {
  const k = S.length, inS = new Set(S);
  const p: number[] = [], v: number[] = [];
  for (let i = 0; i < A.length; i++) if (inS.has(A[i])) { p.push(i); v.push(A[i]); }
  let comb = 0;
  if (rev) { for (let i = 0; i < k; i++) comb += Cnk(A.length - 1 - p[k - 1 - i], i + 1); }
  else { for (let i = 0; i < k; i++) comb += Cnk(p[i], i + 1); }
  let perm = 0;
  const rem = S.slice();
  for (let i = 0; i < k; i++) { const d = rem.indexOf(v[i]); perm += d * F[k - 1 - i]; rem.splice(d, 1); }
  return comb * F[k] + perm;
}
function permSet(A: number[], coord: number, S: number[], rev = false) {
  const k = S.length, f = F[k];
  let r = coord % f, comb = (coord / f) | 0;
  const rem = S.slice(), vals: number[] = [];
  for (let i = 0; i < k; i++) { const d = (r / F[k - 1 - i]) | 0; r %= F[k - 1 - i]; vals.push(rem.splice(d, 1)[0]); }
  const pos = new Array(k);
  let up = A.length - 1;
  for (let i = k - 1; i >= 0; i--) {
    let p = i;
    while (p + 1 <= up && Cnk(p + 1, i + 1) <= comb) p++;
    pos[i] = p; comb -= Cnk(p, i + 1); up = p - 1;
  }
  const inS = new Set(S), rest: number[] = [];
  for (let x = 0; x < A.length; x++) if (!inS.has(x)) rest.push(x);
  for (let i = 0; i < A.length; i++) A[i] = -1;
  for (let i = 0; i < k; i++) A[rev ? A.length - 1 - pos[k - 1 - i] : pos[i]] = vals[i];
  let ri = 0;
  for (let i = 0; i < A.length; i++) if (A[i] === -1) A[i] = rest[ri++];
}
const SLICE = [8, 9, 10, 11];
const CORN6 = [0, 1, 2, 3, 4, 5];
const twistGet = () => { let v = 0; for (let i = 0; i <= 6; i++) v = 3 * v + co[i]; return v; };
const flipGet = () => { let v = 0; for (let i = 0; i <= 10; i++) v = 2 * v + eo[i]; return v; };
function twistSet(t: number) {
  let s = 0;
  for (let i = 6; i >= 0; i--) { co[i] = t % 3; t = (t / 3) | 0; s += co[i]; }
  co[7] = (3 - (s % 3)) % 3;
}
function flipSet(t: number) {
  let s = 0;
  for (let i = 10; i >= 0; i--) { eo[i] = t % 2; t = (t / 2) | 0; s += eo[i]; }
  eo[11] = (2 - (s % 2)) % 2;
}

// Move tables: for each coordinate value, apply each face's turns in turn
// (4 turns of a face return to the start, so one set() serves all 18 moves).
function moveTable(size: number, get: () => number, set: (i: number) => void) {
  const t = new Int32Array(size * 18);
  for (let i = 0; i < size; i++) {
    resetCube(); set(i);
    for (let f = 0; f < 6; f++) {
      for (let k = 0; k < 3; k++) { turnFace(f); t[i * 18 + f * 3 + k] = get(); }
      turnFace(f);
    }
  }
  return t;
}
const TW = moveTable(2187, twistGet, twistSet);
const FL = moveTable(2048, flipGet, flipSet);
const FR = moveTable(11880, () => permGet(ep, SLICE, true), (i) => permSet(ep, i, SLICE, true));
const URF = moveTable(20160, () => permGet(cp, CORN6), (i) => permSet(cp, i, CORN6));
const URUL = moveTable(1320, () => permGet(ep, [0, 1, 2]), (i) => permSet(ep, i, [0, 1, 2]));
const UBDF = moveTable(1320, () => permGet(ep, [3, 4, 5]), (i) => permSet(ep, i, [3, 4, 5]));
// Derived slice tables: slice-comb (495) from FR, slice-perm (24) from FR.
const SC = new Int32Array(495 * 18);
for (let i = 0; i < 495; i++) for (let m = 0; m < 18; m++) SC[i * 18 + m] = (FR[i * 24 * 18 + m] / 24) | 0;
const SP = new Int32Array(24 * 18);
// Slice-perm transitions use the representative with comb 0 (slice edges in
// the slice positions): phase-2 moves keep the combination fixed there.
for (let i = 0; i < 24; i++) for (let m = 0; m < 18; m++) SP[i * 18 + m] = FR[i * 18 + m] % 24;

// Pruning tables by BFS from the solved coordinate.
const ALL18 = Array.from({ length: 18 }, (_, m) => m);
const M2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
function prune(size: number, moves: number[], next: (x: number, m: number) => number, root = 0) {
  const d = new Uint8Array(size).fill(255);
  d[root] = 0;
  const q = new Int32Array(size);
  let h = 0, t = 1;
  q[0] = root;
  while (h < t) {
    const x = q[h++], nd = d[x] + 1;
    for (const m of moves) {
      const y = next(x, m);
      if (d[y] === 255) { d[y] = nd; q[t++] = y; }
    }
  }
  return d;
}
const P1F = prune(2048 * 495, ALL18, (x, m) => FL[((x / 495) | 0) * 18 + m] * 495 + SC[(x % 495) * 18 + m]);
const P1T = prune(2187 * 495, ALL18, (x, m) => TW[((x / 495) | 0) * 18 + m] * 495 + SC[(x % 495) * 18 + m]);
const P2UL = prune(1320 * 24 * 2, M2, (x, m) => {
  const par = x % 2, sp = ((x / 2) | 0) % 24, a = ((x / 48) | 0);
  return (URUL[a * 18 + m] * 24 + SP[sp * 18 + m]) * 2 + (par ^ (m % 3 === 1 ? 0 : 1));
});
const P2DF = prune(1320 * 24 * 2, M2, (x, m) => {
  const par = x % 2, sp = ((x / 2) | 0) % 24, a = ((x / 48) | 0);
  return (UBDF[a * 18 + m] * 24 + SP[sp * 18 + m]) * 2 + (par ^ (m % 3 === 1 ? 0 : 1));
}, (114 * 24 + 0) * 2 + 0); // root is the solved triple: UBtoDF of the solved cube is 114, not 0
const P2URF = prune(20160 * 24 * 2, M2, (x, m) => {
  const par = x % 2, sp = ((x / 2) | 0) % 24, b = ((x / 48) | 0);
  return (URF[b * 18 + m] * 24 + SP[sp * 18 + m]) * 2 + (par ^ (m % 3 === 1 ? 0 : 1));
});
const h1 = (fl: number, tw: number, fr: number) => Math.max(P1F[fl * 495 + ((fr / 24) | 0)], P1T[tw * 495 + ((fr / 24) | 0)]);
const h2 = (ul: number, df: number, b: number, fr: number, par: number) =>
  Math.max(P2UL[(ul * 24 + (fr % 24)) * 2 + par], P2DF[(df * 24 + (fr % 24)) * 2 + par], P2URF[(b * 24 + (fr % 24)) * 2 + par]);

// The search: iterative-deepening phase 1 to the subgroup, then phase 2.
// Node budget (counted, never clock) keeps runs deterministic.
const path = new Int8Array(40);
let best: number[] | null = null;
let bestLen = 23;
let spent = 0;
let budget = 0;
let stop = false;
let firstOnly = false;
const IN2 = new Uint8Array(18);
for (const m of M2) IN2[m] = 1;
function phase2(depth: number, togo: number, ul: number, df: number, b: number, fr: number, par: number, last: number): boolean {
  if (++spent > budget) { stop = true; return false; }
  const h = h2(ul, df, b, fr, par);
  if (togo === 0) return h === 0;
  if (h > togo) return false;
  for (const m of M2) {
    const f = (m / 3) | 0;
    if (last !== 6 && (f === last || f === last - 3)) continue;
    path[depth] = m;
    if (phase2(depth + 1, togo - 1, URUL[ul * 18 + m], UBDF[df * 18 + m], URF[b * 18 + m], FR[fr * 18 + m], par ^ (m % 3 === 1 ? 0 : 1), f)) return true;
    if (stop) return false;
  }
  return false;
}
function startPhase2(d1: number, ul: number, df: number, b: number, fr: number, par: number) {
  const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
  const d2min = h2(ul, df, b, fr, par);
  for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
    if (phase2(d1, d2, ul, df, b, fr, par, last)) {
      best = Array.from(path.subarray(0, d1 + d2));
      bestLen = d1 + d2;
      if (firstOnly) stop = true;
      return;
    }
    if (stop) return;
  }
}
function phase1(depth: number, togo: number, fl: number, tw: number, fr: number, ul: number, df: number, b: number, par: number, last: number) {
  if (++spent > budget) { stop = true; return; }
  if (togo === 0) {
    if (fl === 0 && tw === 0 && (fr / 24 | 0) === 0 && (depth === 0 || !IN2[path[depth - 1]])) startPhase2(depth, ul, df, b, fr, par);
    return;
  }
  if (h1(fl, tw, fr) > togo) return;
  for (let f = 0; f < 6; f++) {
    if (last !== 6 && (f === last || f === last - 3)) continue;
    for (let pw = 0; pw < 3; pw++) {
      const m = f * 3 + pw;
      path[depth] = m;
      phase1(depth + 1, togo - 1, FL[fl * 18 + m], TW[tw * 18 + m], FR[fr * 18 + m], URUL[ul * 18 + m], UBDF[df * 18 + m], URF[b * 18 + m], par ^ (pw === 1 ? 0 : 1), f);
      if (stop) return;
    }
  }
}
function runSearch(maxLen: number, first: boolean, nodes: number, keepBest: number[] | null, keepLen: number) {
  best = keepBest; bestLen = keepLen; spent = 0; budget = nodes; stop = false; firstOnly = first;
  const fl0 = flipGet(), tw0 = twistGet(), fr0 = permGet(ep, SLICE, true);
  const ul0 = permGet(ep, [0, 1, 2]), df0 = permGet(ep, [3, 4, 5]), b0 = permGet(cp, CORN6);
  let par0 = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cp[j] > cp[i]) par0++;
  par0 %= 2;
  for (let d1 = 0; d1 < bestLen && d1 <= maxLen && !stop; d1++) phase1(0, d1, fl0, tw0, fr0, ul0, df0, b0, par0, 6);
  return best;
}
const NODE_BUDGET = 20000000;
function solveCube(c: { cp: number[]; co: number[]; ep: number[]; eo: number[] }) {
  cp = c.cp.slice(); co = c.co.slice(); ep = c.ep.slice(); eo = c.eo.slice();
  let first = runSearch(22, true, 20000000, null, 23);
  if (!first) first = runSearch(22, true, 80000000, null, 23);
  if (!first) return null;
  const improved = runSearch(first.length - 1, false, NODE_BUDGET, first, first.length);
  return improved ?? first;
}

for (const id of readdirSync(I).sort()) {
  const cube = fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  const moves = solveCube(cube);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), (moves ?? []).map(MN).join(' ') + '\n');
}
