// Turns a word timeline + chosen VAD phrases into a cut plan.
// Keeps are built from the *word* times inside each chosen phrase, so long
// pauses between phrases (dead air) are removed instead of being carried along.
//
// usage: node make-plan.mjs <final.json> <vad.json> <outPlan.json> <keepSegs csv>
import fs from "node:fs";

const [wordsPath, vadPath, outPath, keepArg] = process.argv.slice(2);
const words = JSON.parse(fs.readFileSync(wordsPath, "utf8"));
const vad = JSON.parse(fs.readFileSync(vadPath, "utf8"));
const KEEP = keepArg.split(",").map((s) => Number(s.trim()));

const segs = (vad.transcription || [])
  .map((s) => ({ start: s.offsets.from / 1000, end: s.offsets.to / 1000 }))
  .filter((s) => s.end > s.start);

const FIX = {
  Пособны: "Способны",
  пособны: "способны",
  минанкетку: "мини-анкету",
  анкетку: "анкету",
};

const fixed = words.map((w) => {
  const raw = w.text;
  const core = raw.replace(/[^\p{L}\p{N}-]/gu, "");
  const replacement = FIX[core] ?? FIX[core.toLowerCase()];
  if (!replacement) return { ...w };
  return { ...w, text: raw.replace(core, replacement) };
});

const PRE = 0.12;
const POST = 0.16;
const keeps = [];
for (const segIndex of KEEP) {
  const seg = segs[segIndex];
  if (!seg) continue;
  const ws = fixed.filter((w) => w.seg === segIndex);
  if (!ws.length) continue;

  const start = Math.max(0, ws[0].start - PRE);
  const end = ws[ws.length - 1].end + POST;
  const last = keeps[keeps.length - 1];
  if (last && start - last.end < 0.22) {
    last.end = Math.max(last.end, end);
    last.segs.push(segIndex);
  } else {
    keeps.push({ start: Math.round(start * 1000) / 1000, end: Math.round(end * 1000) / 1000, segs: [segIndex] });
  }
}

const total = keeps.reduce((n, k) => n + (k.end - k.start), 0);
fs.writeFileSync(outPath, JSON.stringify({ keeps, words: fixed }, null, 2), "utf8");

console.log(`${keeps.length} keeps, ${total.toFixed(2)}s`);
keeps.forEach((k, i) =>
  console.log(`  ${String(i).padStart(2)} ${k.start.toFixed(2)}-${k.end.toFixed(2)} (${(k.end - k.start).toFixed(2)}s) segs ${k.segs.join(",")}`),
);
