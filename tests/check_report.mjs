#!/usr/bin/env node
// Kontrola raportu HTML: diagramy Mermaid narysowane, zrzuty wczytane, sam raport bez naruszeń axe (WCAG 2.2 AA).
//   node check_report.mjs raport.html
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRequire } from "node:module";

// zależności silnika (engine/package.json)
const require = createRequire(new URL("../engine/package.json", import.meta.url));
const { chromium } = require("playwright-core");
const file = resolve(process.argv[2] || "");

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const jsErrors = [];
page.on("pageerror", (e) => jsErrors.push(e.message));
await page.goto("file://" + file);
await page.waitForTimeout(2500);
// przewiń stronę, żeby wczytały się obrazy z loading="lazy"
await page.evaluate(async () => {
  for (let y = 0; y < document.body.scrollHeight; y += 700) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 30)); }
  for (const d of document.querySelectorAll("details")) d.open = true;
  for (const i of document.images) i.loading = "eager";
});
await page.waitForTimeout(1000);
const info = await page.evaluate(() => ({
  mermaid: document.querySelectorAll("pre.mermaid").length,
  mermaidDrawn: document.querySelectorAll("pre.mermaid svg").length,
  images: document.images.length,
  broken: [...document.images].filter((i) => !i.complete || !i.naturalWidth).length,
}));
await page.addScriptTag({ content: readFileSync(require.resolve("axe-core/axe.min.js"), "utf-8") });
const violations = await page.evaluate(async () => {
  const r = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
  return r.violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes[0].html.slice(0, 90)}`);
});
await browser.close();

const problems = [];
if (info.mermaidDrawn < info.mermaid) problems.push(`diagramy Mermaid: narysowano ${info.mermaidDrawn} z ${info.mermaid}`);
if (info.broken) problems.push(`niewczytane zrzuty: ${info.broken} z ${info.images}`);
if (violations.length) problems.push(`axe w raporcie: ${violations.join("; ")}`);
if (jsErrors.length) problems.push(`błędy JS: ${jsErrors.join("; ")}`);
if (problems.length) {
  console.log("✗ Raport HTML:");
  problems.forEach((p) => console.log(`   - ${p}`));
  process.exit(1);
}
console.log(`✓ Raport HTML: ${info.mermaidDrawn} diagramy, ${info.images} zrzutów, 0 naruszeń axe`);
