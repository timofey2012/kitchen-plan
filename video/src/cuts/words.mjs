// Converts whisper.cpp --output-json-full into word-level JSON:
// [{ text, start, end, p }] merging sub-word tokens on leading spaces.
//
// Whisper's long-form token offsets sometimes collapse to zero length for the
// first word of a segment (e.g. " Перед" -> 10.12/10.12). Those words still
// belong in the caption, so they are kept and given a short slot just before
// the next timed word.
import fs from "node:fs";

const inPath = process.argv[2];
const outPath = process.argv[3];
const raw = JSON.parse(fs.readFileSync(inPath, "utf8"));

const words = [];
let cur = null;

const isSpecial = (t) => /^\[_.*_\]$/.test(t.text) || t.id >= 50257;

for (const seg of raw.transcription || []) {
  for (const tok of seg.tokens || []) {
    if (isSpecial(tok)) continue;
    const txt = tok.text;
    if (!txt) continue;
    const startsWord = /^\s/.test(txt);
    const piece = txt.replace(/^\s+/, "");
    if (!piece) continue;

    if (startsWord || !cur) {
      if (cur) words.push(cur);
      cur = {
        text: piece,
        start: tok.offsets.from / 1000,
        end: tok.offsets.to / 1000,
        p: tok.p ?? null,
      };
    } else {
      cur.text += piece;
      cur.end = tok.offsets.to / 1000;
    }
  }
}
if (cur) words.push(cur);

const clean = words
  .map((w) => {
    const text = w.text.replace(/^[-–—\s]+/, "").replace(/\s+$/, "");
    if (!text) return null;
    return {
      ...w,
      text,
      start: Math.max(0, Math.round(w.start * 1000) / 1000),
      end: Math.round(w.end * 1000) / 1000,
    };
  })
  .filter(Boolean);

// give zero-length words a slot right before the next timed word
for (let i = 0; i < clean.length; i++) {
  const w = clean[i];
  if (w.end > w.start + 0.001) continue;
  const nextStart = i + 1 < clean.length ? clean[i + 1].start : w.start + 0.4;
  const prevEnd = i > 0 ? clean[i - 1].end : 0;
  let s = Math.max(prevEnd, Math.min(w.start, nextStart - 0.14));
  if (s > nextStart - 0.05) s = Math.max(prevEnd, nextStart - 0.05);
  w.start = Math.round(s * 1000) / 1000;
  w.end = Math.round(Math.max(w.start + 0.05, Math.min(nextStart, w.start + 0.22)) * 1000) / 1000;
}

// monotonic: never overlap the next word
for (let i = 0; i < clean.length; i++) {
  const w = clean[i];
  const next = clean[i + 1];
  if (next && w.end > next.start - 0.01) {
    w.end = Math.max(w.start + 0.05, next.start - 0.01);
  }
}

// Whisper sometimes stretches a word over a following pause ("психотерапевту"
// lasted 2.6 s). Cap word length so the karaoke highlight tracks speech.
for (let i = 0; i < clean.length; i++) {
  const w = clean[i];
  const next = clean[i + 1];
  const natural = Math.max(0.32, Math.min(1.05, w.text.replace(/[^\p{L}\p{N}]/gu, "").length * 0.12));
  const limit = next ? Math.min(natural, Math.max(0.14, next.start - w.start - 0.02)) : natural;
  if (w.end - w.start > limit) w.end = Math.round((w.start + limit) * 1000) / 1000;
}

const final = clean.map((w) => ({
  ...w,
  p: w.p === null ? null : Math.round(w.p * 1000) / 1000,
}));

fs.writeFileSync(outPath, JSON.stringify(final, null, 2), "utf8");
console.log(`${final.length} words`);
console.log(final.map((w) => `${w.start.toFixed(2)}-${w.end.toFixed(2)} ${w.text}`).join("\n"));
