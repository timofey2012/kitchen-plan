// Builds cut/compositions/captions.html from a word timeline.
// Karaoke highlight uses tl.set() so a word is either lit or not — no tween races.
import fs from "node:fs";
import path from "node:path";

const project = path.resolve("cut");
const wordsPath = process.argv[2] ?? "cuts/out/words.json";
const words = JSON.parse(fs.readFileSync(wordsPath, "utf8"));
const DURATION = Math.round((words[words.length - 1].end + 0.22) * 100) / 100;

const ACCENT = "#FFC061";
const INK = "#FFFFFF";

const strip = (s) => s.replace(/[,.;:]+$/, "");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

// --- grouping --------------------------------------------------------------
const groups = [];
let cur = [];
const flush = () => {
  if (cur.length) groups.push(cur);
  cur = [];
};
for (let i = 0; i < words.length; i++) {
  const w = words[i];
  const prev = cur[cur.length - 1];
  const gap = prev ? w.start - prev.end : 0;
  const next = words[i + 1];
  const nextGap = next ? next.start - w.end : 99;
  const chars = cur.reduce((n, x) => n + x.text.length + 1, 0) + w.text.length;
  if (cur.length && (gap > 0.34 || cur.length >= 4 || chars > 20)) flush();
  cur.push(w);
  if (/[.!?…]$/.test(w.text) || nextGap > 0.40) flush();
}
flush();

// Never leave a lone function word hanging at the end of a card
// ("Насколько много у" / "энергии в"): push it onto the next card.
const ORPHAN = new Set(["у", "в", "и", "на", "к", "с", "не", "то", "а", "но", "же", "ли", "за", "по", "из", "о"]);

for (let gi = 0; gi < groups.length - 1; gi++) {
  const g = groups[gi];
  const next = groups[gi + 1];
  while (g.length > 1 && ORPHAN.has(strip(g[g.length - 1].text).toLowerCase().replace(/[^\p{L}]/gu, ""))) {
    const moved = g.pop();
    next.unshift(moved);
  }
}
const finalGroups = groups.filter((g) => g.length > 0);
for (let i = groups.length - 1; i >= 0; i--) {
  if (groups[i].length === 0) groups.splice(i, 1);
}

const sizeFor = (chars) => (chars <= 9 ? 80 : chars <= 14 ? 70 : chars <= 19 ? 60 : 52);

const blocks = [];
const tweens = [];

groups.forEach((g, gi) => {
  const start = Math.max(0.05, g[0].start - 0.05);
  const nextStart = groups[gi + 1] ? Math.max(0.05, groups[gi + 1][0].start - 0.05) : DURATION;
  // never let two caption blocks be on screen at once
  const end = Math.min(DURATION, Math.min(g[g.length - 1].end + 0.14, nextStart - 0.02));
  const dur = Math.max(0.2, end - start);
  const chars = g.reduce((n, x) => n + x.text.length + 1, 0);
  const id = `c${gi}`;
  const inner = g
    .map((w, wi) => {
      let t = strip(w.text);
      if (wi === 0) t = t.charAt(0).toUpperCase() + t.slice(1);
      if (wi < g.length - 1) t += " ";
      return `<span class="w" id="${id}-${wi}">${esc(t)}</span>`;
    })
    .join("");

  blocks.push(
    `      <div id="${id}" class="clip cap" data-start="${start.toFixed(2)}" data-duration="${dur.toFixed(2)}" data-track-index="0" data-layout-allow-safe-zone style="--fs:${sizeFor(chars)}px">\n` +
      `        <div class="line">${inner}</div>\n` +
      `      </div>`,
  );

  tweens.push(
    `  tl.fromTo("#${id} .line", { y: 18, scale: 0.94 }, { y: 0, scale: 1, duration: 0.14, ease: "power3.out" }, ${start.toFixed(3)});`,
  );

  // karaoke: hard on/off per word (absolute timeline positions)
  g.forEach((w, wi) => {
    const on = Math.max(start, w.start);
    const off = Math.min(end, w.end + 0.03);
    tweens.push(
      `  tl.set("#${id}-${wi}", { color: "${ACCENT}", scale: 1.08 }, ${on.toFixed(3)});`,
    );
    if (off > on + 0.02) {
      tweens.push(`  tl.set("#${id}-${wi}", { color: "${INK}", scale: 1 }, ${off.toFixed(3)});`);
    }
  });
});

const html = `<!doctype html>
<template>
  <style>
    #root {
      position: absolute;
      inset: 0;
      font-family: "Montserrat", sans-serif;
    }
    .cap {
      position: absolute;
      left: 132px;
      right: 204px;
      bottom: 420px;
      display: flex;
      justify-content: center;
    }
    .line {
      display: inline-block;
      max-width: 100%;
      text-align: center;
      font-size: var(--fs);
      font-weight: 800;
      line-height: 1.12;
      letter-spacing: -0.015em;
      color: ${INK};
      padding: 12px 26px 16px;
      border-radius: 22px;
      background: rgba(6, 6, 9, 0.78);
      box-shadow:
        0 0 0 1px rgba(255, 255, 255, 0.08),
        0 14px 34px rgba(0, 0, 0, 0.42);
      text-shadow: 0 2px 0 rgba(0, 0, 0, 0.35);
    }
    .w {
      display: inline-block;
      white-space: pre;
      color: ${INK};
      padding-right: 0.3em;
      transform-origin: 50% 70%;
    }
    .w:last-child {
      padding-right: 0;
    }
  </style>
  <div id="root" data-composition-id="captions" data-width="1080" data-height="1920">
${blocks.join("\n")}
  </div>
  <script>
    const tl = gsap.timeline({ paused: true });
${tweens.join("\n")}
    window.__timelines["captions"] = tl;
  </script>
</template>
`;

fs.mkdirSync(path.join(project, "compositions"), { recursive: true });
fs.writeFileSync(path.join(project, "compositions", "captions.html"), html, "utf8");

console.log(
  groups
    .map((g, i) => `${String(i).padStart(2)} ${g[0].start.toFixed(2)}-${g[g.length - 1].end.toFixed(2)}  ${g.map((w) => w.text).join(" ")}`)
    .join("\n"),
);
console.log(`\n${groups.length} groups, ${words.length} words`);
