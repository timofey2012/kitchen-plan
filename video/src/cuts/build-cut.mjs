// Turns a cut plan into (a) an ffmpeg filter_complex script and (b) word
// timings remapped onto the cut timeline.
//
// usage: node build-cut.mjs <plan.json> <outDir>
import fs from "node:fs";
import path from "node:path";

const [planPath, outDir] = process.argv.slice(2);
const plan = JSON.parse(fs.readFileSync(planPath, "utf8"));
const { keeps, words } = plan;

const parts = [];
const concatIn = [];
let t = 0;
const placed = keeps.map((k, i) => {
  const dur = k.end - k.start;
  const out = { index: i, srcStart: k.start, srcEnd: k.end, outStart: t, outEnd: t + dur };
  t += dur;
  return out;
});
const total = t;

for (const p of placed) {
  parts.push(
    `[0:v]trim=start=${p.srcStart.toFixed(3)}:end=${p.srcEnd.toFixed(3)},setpts=PTS-STARTPTS[v${p.index}]`,
    `[0:a]atrim=start=${p.srcStart.toFixed(3)}:end=${p.srcEnd.toFixed(3)},asetpts=PTS-STARTPTS[a${p.index}]`,
  );
  concatIn.push(`[v${p.index}][a${p.index}]`);
}
parts.push(`${concatIn.join("")}concat=n=${placed.length}:v=1:a=1[v][a]`);

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "filter.txt"), parts.join(";\n") + "\n", "utf8");

// remap words
const outWords = [];
for (const w of words) {
  const mid = (w.start + w.end) / 2;
  const p = placed.find((x) => mid >= x.srcStart - 0.02 && mid <= x.srcEnd + 0.02);
  if (!p) continue;
  const start = p.outStart + Math.max(0, w.start - p.srcStart);
  const end = p.outStart + Math.min(p.srcEnd - p.srcStart, w.end - p.srcStart);
  if (end - start < 0.04) continue;
  outWords.push({
    text: w.text,
    start: Math.round(start * 1000) / 1000,
    end: Math.round(Math.max(start + 0.08, end) * 1000) / 1000,
  });
}

fs.writeFileSync(path.join(outDir, "words.json"), JSON.stringify(outWords, null, 2), "utf8");
fs.writeFileSync(
  path.join(outDir, "placed.json"),
  JSON.stringify({ total: Math.round(total * 1000) / 1000, placed }, null, 2),
  "utf8",
);

console.log(`${placed.length} pieces, cut length ${total.toFixed(2)}s, ${outWords.length} words`);
console.log(placed.map((p) => `  src ${p.srcStart.toFixed(2)}-${p.srcEnd.toFixed(2)} -> out ${p.outStart.toFixed(2)}`).join("\n"));
console.log(outWords.map((w) => `${w.start.toFixed(2)}-${w.end.toFixed(2)} ${w.text}`).join("\n"));
