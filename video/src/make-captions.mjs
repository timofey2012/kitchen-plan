// Builds reel/compositions/captions.html from reel/words.json (word-level ASR).
// Karaoke highlight uses tl.set() so a word is either lit or not — no tween races.
import fs from "node:fs";
import path from "node:path";

const project = path.resolve("reel");
const words = JSON.parse(fs.readFileSync(path.join(project, "words.json"), "utf8"));

const ACCENT = "#FFC061";
const INK = "#FFFFFF";
const DURATION = 45.45;

// --- grouping: short phrase lines, break on punctuation and pauses -----------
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
  const chars = cur.reduce((n, x) => n + x.text.length + 1, 0);
  if (cur.length && (gap > 0.28 || cur.length >= 3 || chars + w.text.length > 20)) flush();
  cur.push(w);
  const endsSentence = /[.!?…]$/.test(w.text);
  if (endsSentence || nextGap > 0.42) flush();
}
flush();

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const sizeFor = (chars) => (chars <= 10 ? 76 : chars <= 16 ? 66 : chars <= 22 ? 58 : 50);

const blocks = [];
const tweens = [];

groups.forEach((g, gi) => {
  const start = Math.max(0.05, g[0].start - 0.05);
  const nextStart = groups[gi + 1] ? Math.max(0.05, groups[gi + 1][0].start - 0.05) : DURATION;
  const end = Math.min(DURATION, Math.min(g[g.length - 1].end + 0.16, nextStart - 0.02));
  const dur = Math.max(0.22, end - start);
  const chars = g.reduce((n, x) => n + x.text.length + 1, 0);
  const id = `c${gi}`;
  const inner = g
    .map((w, wi) => {
      const t = wi < g.length - 1 ? `${w.text} ` : w.text;
      return `<span class="w" id="${id}-${wi}">${esc(t)}</span>`;
    })
    .join("");

  blocks.push(
    `      <div id="${id}" class="clip cap" data-start="${start.toFixed(2)}" data-duration="${dur.toFixed(2)}" data-track-index="0" data-layout-allow-safe-zone style="--fs:${sizeFor(chars)}px">\n` +
      `        <div class="line">${inner}</div>\n` +
      `      </div>`,
  );

  // line in / out
  tweens.push(
    `  tl.fromTo("#${id} .line", { y: 16, scale: 0.95 }, { y: 0, scale: 1, duration: 0.14, ease: "power3.out" }, ${start.toFixed(3)});`,
  );

  // karaoke: hard on/off per word (absolute timeline positions)
  g.forEach((w, wi) => {
    const on = Math.max(start, w.start);
    const off = Math.min(end, w.end + 0.04);
    tweens.push(
      `  tl.set("#${id}-${wi}", { color: "${ACCENT}", scale: 1.07 }, ${on.toFixed(3)});`,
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
      bottom: 664px;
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
console.log(`\n${groups.length} groups, ${words.length} words -> compositions/captions.html`);
