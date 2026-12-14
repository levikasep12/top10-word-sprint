// Top-10 word frequency, counted on raw bytes.
//
// The input is lowercase a-z words separated by whitespace. Instead of
// allocating a string for every occurrence, words are hashed while
// scanning and counted in an open-addressing table that stores each
// distinct word's offset and length in the input buffer. A probe only
// counts as the same word after a full byte comparison (backwards, so
// long words sharing a prefix differ at the first byte checked), so
// hash collisions can never merge two different words.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

const name = readdirSync("/input")[0];
const buf = readFileSync("/input/" + name);

let cap = 1 << 16;
let mask = cap - 1;
let starts = new Int32Array(cap);
let lens = new Int32Array(cap);
let counts = new Int32Array(cap);
let hashes = new Uint32Array(cap);
let distinct = 0;

function grow() {
  const oldStarts = starts;
  const oldLens = lens;
  const oldCounts = counts;
  const oldHashes = hashes;
  cap <<= 1;
  mask = cap - 1;
  starts = new Int32Array(cap);
  lens = new Int32Array(cap);
  counts = new Int32Array(cap);
  hashes = new Uint32Array(cap);
  for (let i = 0; i < oldLens.length; i++) {
    const len = oldLens[i];
    if (len === 0) continue;
    let idx = oldHashes[i] & mask;
    while (lens[idx] !== 0) idx = (idx + 1) & mask;
    starts[idx] = oldStarts[i];
    lens[idx] = len;
    counts[idx] = oldCounts[i];
    hashes[idx] = oldHashes[i];
  }
}

function sameWord(idx, start, len) {
  const other = starts[idx];
  for (let i = len - 1; i >= 0; i--) {
    if (buf[other + i] !== buf[start + i]) return false;
  }
  return true;
}

const n = buf.length;
let i = 0;
while (i < n) {
  let b = buf[i];
  if (b < 97 || b > 122) {
    i++;
    continue;
  }
  const start = i;
  let h = 0x9e3779b9;
  let hashed = 0;
  while (i < n) {
    b = buf[i];
    if (b < 97 || b > 122) break;
    // Hash the head of the word while scanning; for a very long word
    // the tail is mixed in below instead of hashing every byte. The
    // full byte comparison on a probe keeps this exact either way.
    if (hashed < 32) {
      h = Math.imul(h ^ b, 0x85ebca6b);
      hashed++;
    }
    i++;
  }
  const len = i - start;
  if (len > 32) {
    for (let k = i - 8; k < i; k++) h = Math.imul(h ^ buf[k], 0x85ebca6b);
  }
  h ^= Math.imul(len, 0x27d4eb2f);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  const hash = h >>> 0;

  if ((distinct + 1) * 10 > cap * 7) grow();
  let idx = hash & mask;
  for (;;) {
    const slotLen = lens[idx];
    if (slotLen === 0) {
      starts[idx] = start;
      lens[idx] = len;
      counts[idx] = 1;
      hashes[idx] = hash;
      distinct++;
      break;
    }
    if (slotLen === len && hashes[idx] === hash && sameWord(idx, start, len)) {
      counts[idx]++;
      break;
    }
    idx = (idx + 1) & mask;
  }
}

// Lexicographic byte order over two words in the buffer.
function wordOrder(a, b) {
  const la = lens[a];
  const lb = lens[b];
  const sa = starts[a];
  const sb = starts[b];
  const m = la < lb ? la : lb;
  for (let k = 0; k < m; k++) {
    const d = buf[sa + k] - buf[sb + k];
    if (d !== 0) return d;
  }
  return la - lb;
}

const entries = [];
for (let idx = 0; idx < cap; idx++) {
  if (lens[idx] !== 0) entries.push(idx);
}

let top;
if (entries.length <= 10) {
  top = entries.sort((a, b) => counts[b] - counts[a] || wordOrder(a, b));
} else {
  // The 10th-highest count splits the field: fewer than ten entries
  // beat it, and the remaining places go to the lexicographically
  // smallest words that tie at it.
  const sortedCounts = new Int32Array(entries.length);
  for (let k = 0; k < entries.length; k++) sortedCounts[k] = counts[entries[k]];
  sortedCounts.sort();
  const threshold = sortedCounts[entries.length - 10];
  const above = [];
  const tied = [];
  for (const idx of entries) {
    if (counts[idx] > threshold) above.push(idx);
    else if (counts[idx] === threshold) tied.push(idx);
  }
  above.sort((a, b) => counts[b] - counts[a] || wordOrder(a, b));
  const need = 10 - above.length;
  let picked;
  if (tied.length <= need) {
    picked = tied.sort(wordOrder);
  } else {
    // Keep the `need` smallest tied words, sorted, worst last.
    picked = [];
    for (const idx of tied) {
      if (picked.length === need && wordOrder(idx, picked[need - 1]) >= 0) {
        continue;
      }
      let pos = picked.length;
      while (pos > 0 && wordOrder(idx, picked[pos - 1]) < 0) pos--;
      picked.splice(pos, 0, idx);
      if (picked.length > need) picked.length = need;
    }
  }
  top = above.concat(picked);
}

let out = "";
for (const idx of top) {
  out += buf.toString("latin1", starts[idx], starts[idx] + lens[idx]);
  out += " " + counts[idx] + "\n";
}

mkdirSync("/output", { recursive: true });
const id = name.endsWith(".in") ? name.slice(0, -3) : name;
writeFileSync("/output/" + id + ".out", out);
