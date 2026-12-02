import { plural } from "./wcag.mjs";
import { join } from "node:path";

// Zrzuty wystąpień jednego zgłoszenia: element w czerwonej ramce z numerem (np. „V#8 · 1”)
async function shootFinding(env, f, label, limit, stats, max) {
  const { page, shotsDir, shotsDirName } = env;
  let k = 0;
  for (const o of f.occurrences || []) {
    if (k >= limit || stats.taken >= max) break;
    if (!o.ref || o.shot) continue;
    const tag = `${label} · ${k + 1}`;
    const hint = {
      selector: o.shadow && o.shadow.length ? null : o.selector,
      tag: ((o.snippet || "").match(/^<([a-zA-Z][\w-]*)/) || [])[1] || null,
      text: o.name || null,
    };
    const prep = await page.evaluate(({ ref, tag, hint }) => window.__wa.shotPrep(ref, tag, 60, hint), { ref: o.ref, tag, hint }).catch(() => null);
    if (!prep) continue;
    if (prep.skip) { o.shotSkip = prep.skip; stats.skipped++; continue; }
    await page.waitForTimeout(120);
    const file = `${label.replace(/[^A-Za-z0-9]/g, "") || "W"}-${k + 1}.jpg`.replace(/^(\d)/, "W$1");
    try {
      await page.screenshot({ path: join(shotsDir, file), clip: prep.clip, type: "jpeg", quality: 72, animations: "disabled", timeout: 8000 });
      o.shot = `${shotsDirName}/${file}`;
      o.shotLabel = tag;
      k++; stats.taken++;
    } catch { /* element przesłonięty lub odłączony */ }
  }
}

// Drugi etap: zgłoszenia, które powstały po głównych zrzutach (OCR, kontekst kroków Tab, testy zachowania po Tabie)
export async function takeLateShots(env, LABELED, max = 20) {
  const { page, shotsDir, ensureInjected } = env;
  const stats = { taken: 0, skipped: 0 };
  if (!shotsDir) return stats;
  const todo = LABELED.filter(([f]) => (f.occurrences || []).some((o) => o.ref && !o.shot && !o.shotSkip));
  if (!todo.length) return stats;
  await ensureInjected();
  await page.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); }).catch(() => {});
  // błędy najpierw; po jednym zrzucie na ostrzeżenie, do dwóch na błąd — żeby starczyło dla każdego zgłoszenia
  todo.sort(([a], [b]) => (a.kind === "error" ? 0 : 1) - (b.kind === "error" ? 0 : 1));
  for (const [f, label] of todo) await shootFinding(env, f, label, f.kind === "error" ? 2 : 1, stats, max);
  await page.evaluate(() => window.__wa.shotClear()).catch(() => {});
  await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
  if (stats.taken) console.log(`   Zrzuty późniejszych zgłoszeń: ${stats.taken}.`);
  return stats;
}

// Zrzuty ekranu z zaznaczonymi problemami (przed przejściem Tabem, które rozwija menu)
export async function takeShots(env, LABELED) {
  const { page, shotsDir, shotsDirName, ensureInjected } = env;
const shotStats = { taken: 0, skipped: 0, map: null, mapNote: "" };
if (shotsDir) {
  console.log("-> Zrzuty ekranu z zaznaczonymi problemami...");
  await ensureInjected();
  const MAX_SHOTS = 60;
  for (const [f, label] of LABELED) {
    const limit = f.kind === "quality" ? 1 : f.table ? 2 : (f.kind === "error" ? 3 : f.kind === "warning" ? 2 : 1);
    await shootFinding(env, f, label, limit, shotStats, MAX_SHOTS);
  }
  // Mapa: cała strona z numerami błędów
  const SEV_COLOR = { critical: "#b00020", serious: "#d35400", moderate: "#8a6d00", minor: "#555" };
  const marks = [];
  for (const [f, label] of LABELED) {
    if (f.kind !== "error") continue;
    (f.occurrences || []).filter((o) => o.ref).slice(0, 3).forEach((o) => marks.push({ ref: o.ref, label, color: SEV_COLOR[f.severity] || "#b00020" }));
  }
  const docH = await page.evaluate(() => document.documentElement.scrollHeight).catch(() => 0);
  if (marks.length && docH && docH <= 15000) {
    const n = await page.evaluate((m) => window.__wa.markAll(m), marks).catch(() => 0);
    if (n) {
      try {
        await page.screenshot({ path: join(shotsDir, "mapa-bledow.jpg"), fullPage: true, type: "jpeg", quality: 55, animations: "disabled", timeout: 20000 });
        shotStats.map = `${shotsDirName}/mapa-bledow.jpg`;
      } catch (e) { shotStats.mapNote = `nie udało się zrobić zrzutu całej strony (${e.message.split("\n")[0]})`; }
    }
  } else if (docH > 15000) shotStats.mapNote = `strona ma ${docH}px wysokości — mapa całej strony pominięta`;
  await page.evaluate(() => window.__wa.shotClear()).catch(() => {});
  console.log(`   Zrobiono ${shotStats.taken} ${plural(shotStats.taken, "zrzut", "zrzuty", "zrzutów")}${shotStats.map ? " + mapę błędów całej strony" : ""}.`);
}
  return shotStats;
}
