// Final word timeline from the complete plain ASR pass.
// - text and timing come from T (the VAD pass drops words inside phrases)
// - VAD segments are used only to tag words with a stable phrase id, so the
//   planner can keep/drop whole takes.
//
// usage: node final-from-t.mjs <t.words.json> <vad.json> <out.json>
import fs from "node:fs";

const [tPath, vadPath, outPath] = process.argv.slice(2);
const T = JSON.parse(fs.readFileSync(tPath, "utf8"));
const vad = JSON.parse(fs.readFileSync(vadPath, "utf8"));

const segs = (vad.transcription || [])
  .map((s) => ({ start: s.offsets.from / 1000, end: s.offsets.to / 1000 }))
  .filter((s) => s.end > s.start);

const assign = (w) => {
  const mid = (w.start + w.end) / 2;
  let best = 0;
  let bestScore = -Infinity;
  segs.forEach((s, i) => {
    const inside = mid >= s.start && mid <= s.end;
    const dist = inside ? 0 : Math.min(Math.abs(mid - s.start), Math.abs(mid - s.end));
    const score = inside ? 1000 - dist : -dist;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
};

const words = T.map((w) => ({ text: w.text, start: w.start, end: w.end, seg: assign(w) }));

let pe = 0;
for (const w of words) {
  if (w.start < pe) w.start = pe;
  if (w.end <= w.start) w.end = w.start + 0.06;
  pe = w.end;
  w.start = Math.round(w.start * 1000) / 1000;
  w.end = Math.round(w.end * 1000) / 1000;
}

fs.writeFileSync(outPath, JSON.stringify(words, null, 2), "utf8");
for (let i = 0; i < segs.length; i++) {
  const ws = words.filter((w) => w.seg === i);
  console.log(`${String(i).padStart(2)} ${segs[i].start.toFixed(2)}-${segs[i].end.toFixed(2)}  ${ws.map((w) => w.text).join(" ")}`);
}
console.log(`\n${words.length} words, ${segs.length} segments`);
