#!/usr/bin/env node
/**
 * wcag_auditor.mjs — hybrydowy audyt dostępności WCAG 2.2
 *   Silniki: axe-core (komunikaty PL), WAVE (wtyczka WebAIM z engine/vendor/wave), IBM Equal Access
 *   + reguły i testy własne: symulacja czytnika, zachowanie strony (klawiatura, ruch), testy wizualne.
 *   Wyniki silników są łączone (lib/merge.mjs): ten sam problem = jeden wpis z polem „wykryte przez”.
 *
 * Struktura: lib/page-lib.js (kod w badanej stronie), lib/engines/ (axe, wave, ibm), lib/rules/ (reguły własne),
 *   lib/sr-simulation.mjs, lib/interactive.mjs, lib/visual.mjs, lib/shots.mjs, lib/report/ (Markdown, HTML).
 *   Zależności: npm install w katalogu engine. Testy: ../tests/run_tests.sh, lint: npm run lint.
 *
 * Użycie:
 *   node wcag_auditor.mjs <url> [--level A|AA|AAA] [--headed] [-o raport.md]
 *                               [--timeout ms] [--keep-consent] [--no-wait] [--no-sr]
 *
 *   --keep-consent  nie zamykaj banera cookies (zostanie zbadany i wykluczony z analizy strony)
 *   --no-wait       w trybie --headed zamknij przeglądarkę od razu po audycie
 *   --no-sr         pomiń symulację czytnika ekranu (drzewo dostępności Chrome + przejście klawiszem Tab)
 *   --no-shots      bez zrzutów ekranu z zaznaczonymi problemami
 *   --no-html       bez raportu HTML (tylko Markdown)
 *   -d, --out-dir K  wszystkie wyniki w katalogu K: raport.md, raport.html, czytnik.txt, zrzuty/, assets/
 *   --json plik     zapis wyników (id reguł, rodzaj, liczba wystąpień) — do testów regresji
 *   --no-visual     bez testów wizualnych (fokus, 320/640 px, odstępy tekstu, kontrast pól, dymki)
 *
 * Przy -o raport.md powstają też: raport.html (samodzielny plik ze zrzutami i diagramami),
 * raport_zrzuty/ (zrzuty JPEG dla wersji Markdown) i raport_czytnik.txt.
 *
 * Najważniejsze zasady działania:
 *   - baner zgody na cookies (CMP) jest wykrywany, badany OSOBNO, a potem zamykany,
 *     żeby nie był traktowany jak treść strony (np. jako „pierwszy nagłówek”),
 *   - nagłówki i elementy niewidoczne dla czytników ekranu (display:none, aria-hidden, inert)
 *     są pomijane — liczy się drzewo dostępności, nie surowy DOM,
 *   - Shadow DOM jest przechodzony w kolejności renderowania (z obsługą <slot>),
 *   - wyniki własnych reguł nie dublują wyników axe-core.
 */
import { existsSync, readFileSync, writeFileSync, mkdtempSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { createInterface } from "node:readline";
import { chromium } from "playwright-core";

import { pageLib } from "./lib/page-lib.js";
import { GENERIC_NAMES, applyLevelFor, bySeverity, occ, plural } from "./lib/wcag.mjs";
import { runAxe as runAxeEngine, axeFindings } from "./lib/engines/axe.mjs";
import { runWave } from "./lib/engines/wave.mjs";
import { runIbm } from "./lib/engines/ibm.mjs";
import { createMerger } from "./lib/merge.mjs";
import { ownFindings, headingAnalysis, langFinding } from "./lib/rules/own.mjs";
import { qualityWcagFindings, qualityFindings, landmarkQuality, phoneDigitsQuality } from "./lib/rules/quality.mjs";
import { behaviorStaticFindings, behaviorPreFindings, behaviorPostFindings, activationFindings, activationSrFindings, dialogFindings, widgetFindings, audioFindings, formFindings, consistencyFindings, pointerFindings, interruptionFindings } from "./lib/rules/behavior.mjs";
import { testDialog } from "./lib/dialogs.mjs";
import { testWidgetKeys } from "./lib/widgets.mjs";
import { testFormErrors } from "./lib/forms.mjs";
import { collectSubpages, compareConsistency } from "./lib/consistency.mjs";
import { buildConformance, labelFindings } from "./lib/conformance.mjs";
import { srFindings, orderFindings } from "./lib/rules/sr.mjs";
import { srSimulation } from "./lib/sr-simulation.mjs";
import { testActivation, testPointerCancel } from "./lib/activation.mjs";
import { ocrAvailable, ocrImages, ocrFindings } from "./lib/ocr.mjs";
import { reflowTests, textSpacingTest, hoverTests, visualFindings, orientationTest, orientationFindings } from "./lib/visual.mjs";
import { takeShots, takeLateShots } from "./lib/shots.mjs";
import { skipLinkTests, shortcutTests } from "./lib/interactive.mjs";
import { buildMarkdown, escapeStrayHtml } from "./lib/report/markdown.mjs";
import { writeHtml } from "./lib/report/html.mjs";

// Zależności z engine/package.json (npm install w katalogu engine); WAVE — kopia wtyczki w engine/vendor/wave
const require = createRequire(import.meta.url);
const ENGINE_DIR = dirname(fileURLToPath(import.meta.url));
const WAVE_EXT_PATH = process.env.WCAG_WAVE_EXT || join(ENGINE_DIR, "vendor", "wave");
const axeSource = readFileSync(require.resolve("axe-core/axe.min.js"), "utf-8");
let axeLocale = null;
try {
  axeLocale = JSON.parse(readFileSync(require.resolve("axe-core/locales/pl.json"), "utf-8"));
} catch { /* brak tłumaczenia — komunikaty axe zostaną po angielsku */ }

// ---------------------------------------------------------------------------
// Argumenty
// ---------------------------------------------------------------------------
const opts = { url: "", level: "AA", headed: false, out: "", timeout: 45000, dismissConsent: true, wait: true, sr: true, shots: true, html: true, visual: true, consistency: false, forms: true };
{
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) {
    const arg = a[i];
    if (arg === "--headed") opts.headed = true;
    else if (arg === "--level" && a[i + 1]) opts.level = a[++i].toUpperCase();
    else if ((arg === "-o" || arg === "--output") && a[i + 1]) opts.out = a[++i];
    else if ((arg === "-d" || arg === "--out-dir") && a[i + 1]) opts.outDir = a[++i];
    else if (arg === "--timeout" && a[i + 1]) opts.timeout = parseInt(a[++i], 10) || opts.timeout;
    else if (arg === "--keep-consent") opts.dismissConsent = false;
    else if (arg === "--no-wait") opts.wait = false;
    else if (arg === "--no-sr") opts.sr = false;
    else if (arg === "--no-shots") opts.shots = false;
    else if (arg === "--no-html") opts.html = false;
    else if (arg === "--json" && a[i + 1]) opts.json = a[++i];
    else if (arg === "--no-visual") opts.visual = false;
    else if (arg === "--consistency") opts.consistency = true;
    else if (arg === "--no-forms") opts.forms = false;
    else if (!arg.startsWith("-") && !opts.url) opts.url = arg;
  }
}
if (!opts.url) {
  console.error("Błąd: nie podano adresu URL.");
  process.exit(1);
}
if (!/^(https?|file):\/\//i.test(opts.url)) opts.url = "https://" + opts.url;
if (!["A", "AA", "AAA"].includes(opts.level)) opts.level = "AA";

// --out-dir KATALOG: wszystko w jednym katalogu (raport.md, raport.html, czytnik.txt, zrzuty/, assets/);
// -o plik.md: pliki obok siebie z nazwą pliku jako przedrostkiem (plik.html, plik_czytnik.txt, plik_zrzuty/)
if (opts.outDir) {
  mkdirSync(opts.outDir, { recursive: true });
  opts.out = join(opts.outDir, "raport.md");
}
const outBase = opts.out ? opts.out.replace(/\.md$/i, "") : "";
const shotsDirName = outBase && opts.shots ? (opts.outDir ? "zrzuty" : basename(outBase) + "_zrzuty") : "";
const shotsDir = shotsDirName ? join(dirname(outBase), shotsDirName) : "";
if (shotsDir) mkdirSync(shotsDir, { recursive: true });
const applyLevel = (f) => applyLevelFor(f, opts.level);

// ---------------------------------------------------------------------------
// Przeglądarka — zawsze z wtyczką WAVE (tryb bez okna: pełny Chromium „new headless”, który obsługuje rozszerzenia)
// ---------------------------------------------------------------------------
console.log("==================================================");
console.log("  AUDYT WCAG 2.2: axe-core + WAVE + IBM Equal Access + testy własne");
console.log("==================================================");
console.log(`URL:          ${opts.url}`);
console.log(`Poziom:       WCAG 2.2 ${opts.level}`);
console.log(`Podgląd:      ${opts.headed ? "włączony (okno przeglądarki)" : "w tle (headless)"}`);
console.log("--------------------------------------------------");

let context, browser = null, page, userDataDir = null, waveLoaded = false;
const viewport = { width: 1280, height: 800 };
// Chromium bez okna przedstawia się jako „HeadlessChrome” — część serwisów (np. banery CMP) zachowuje się wtedy
// inaczej niż dla prawdziwego użytkownika. Używamy zwykłego UA.
const plainUA = (v) => `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${(v || "140").split(".")[0]}.0.0.0 Safari/537.36`;

if (existsSync(join(WAVE_EXT_PATH, "manifest.json"))) {
  userDataDir = mkdtempSync(join(tmpdir(), "wcag-wave-"));
  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      headless: !opts.headed, channel: opts.headed ? undefined : "chromium", viewport, locale: "pl-PL",
      // autoplay: jak u kogoś, kto już odwiedzał stronę — potrzebne do testu dźwięku (1.4.2)
      args: [`--disable-extensions-except=${WAVE_EXT_PATH}`, `--load-extension=${WAVE_EXT_PATH}`, "--autoplay-policy=no-user-gesture-required"],
    });
    page = context.pages()[0] || (await context.newPage());
    waveLoaded = true;
    if (!opts.headed) {
      const ua = await page.evaluate(() => navigator.userAgent).catch(() => "");
      const cdp = await context.newCDPSession(page);
      await cdp.send("Emulation.setUserAgentOverride", { userAgent: plainUA((/Chrome\/([\d.]+)/.exec(ua) || [])[1]), acceptLanguage: "pl-PL,pl;q=0.9" });
    }
  } catch (err) {
    console.warn(`Nie udało się uruchomić przeglądarki z wtyczką WAVE (${err.message.split("\n")[0]}) — start bez wtyczki.`);
    context = null;
  }
}
if (!page) {
  for (const channel of [undefined, "chrome", "msedge"]) {
    try { browser = await chromium.launch({ headless: !opts.headed, channel, args: ["--autoplay-policy=no-user-gesture-required"] }); break; } catch (e) { if (channel === "msedge") throw e; }
  }
  context = await browser.newContext({ viewport, locale: "pl-PL", userAgent: opts.headed ? undefined : plainUA(browser.version()) });
  page = await context.newPage();
}
// 1.4.2: zapamiętaj konteksty Web Audio (dźwięk generowany w JS), żeby sprawdzić, czy grają
await context.addInitScript(() => {
  try {
    const Orig = window.AudioContext || window.webkitAudioContext;
    if (!Orig || Orig.__wa) return;
    window.__waAudioCtx = [];
    const Wrapped = function (...a) { const c = new Orig(...a); window.__waAudioCtx.push(c); return c; };
    Wrapped.prototype = Orig.prototype; Wrapped.__wa = true;
    window.AudioContext = Wrapped;
  } catch { /* brak Web Audio */ }
}).catch(() => {});
console.log(`Wtyczka WAVE: ${waveLoaded ? (opts.headed ? "załadowana w oknie podglądu" : "załadowana (tryb bez okna)") : "niedostępna"}`);

async function cleanup() {
  try { await context.close(); } catch { /* już zamknięte */ }
  try { if (browser) await browser.close(); } catch { /* już zamknięte */ }
  if (userDataDir) { try { rmSync(userDataDir, { recursive: true, force: true }); } catch { /* trudno */ } }
}

async function ensureInjected() {
  const ok = await page.evaluate(() => !!(window.axe && window.__wa)).catch(() => false);
  if (ok) return;
  await page.evaluate(axeSource);
  if (axeLocale) await page.evaluate((l) => window.axe.configure({ locale: l }), axeLocale);
  await page.evaluate(pageLib);
}
async function injectFrames() {
  for (const f of page.frames()) {
    if (f === page.mainFrame()) continue;
    try {
      await f.evaluate(axeSource);
      if (axeLocale) await f.evaluate((l) => window.axe.configure({ locale: l }), axeLocale);
    } catch { /* ramka odłączona lub niedostępna */ }
  }
}
async function settle(ms) {
  await page.waitForLoadState("load", { timeout: 15000 }).catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: ms }).catch(() => {});
}

const runAxe = (scope, ruleIds = null) => runAxeEngine({ page, level: opts.level, ensureInjected, injectFrames }, scope, ruleIds);

// ---------------------------------------------------------------------------
// Ładowanie strony, baner cookies, audyt
// ---------------------------------------------------------------------------
console.log("-> Ładowanie strony...");
let response;
try {
  response = await page.goto(opts.url, { waitUntil: "domcontentloaded", timeout: opts.timeout });
} catch (err) {
  console.error(`Błąd podczas otwierania strony: ${err.message}`);
  await cleanup();
  process.exit(1);
}
await settle(8000);
await ensureInjected();

console.log("-> Szukanie banera zgody na cookies...");
let consent = null;
for (let t = 0; t < 12 && !consent; t++) {
  consent = await page.evaluate(() => window.__wa.findConsent()).catch(() => null);
  if (!consent) { await page.waitForTimeout(500); await ensureInjected(); }
}
const consentReport = { found: !!consent, info: consent, axe: null, own: null, action: null, closed: false };

if (consent) {
  console.log(`   Wykryto baner: ${consent.vendor} — badam go osobno.`);
  consentReport.axe = await runAxe("consent").catch((e) => ({ error: e.message, violations: [], incomplete: [] }));
  consentReport.own = await page.evaluate((g) => window.__wa.audit("consent", g), GENERIC_NAMES).catch(() => null);
  if (shotsDir) {
    try {
      const clip = await page.evaluate(() => window.__wa.consentRect());
      if (clip) {
        await page.screenshot({ path: join(shotsDir, "baner-cookies.jpg"), clip, type: "jpeg", quality: 75, timeout: 8000 });
        consentReport.shot = `${shotsDirName}/baner-cookies.jpg`;
      }
    } catch { /* baner bez wymiarów (np. sam host Shadow DOM) */ }
  }

  if (opts.dismissConsent) {
    const handle = await page.evaluateHandle(() => window.__wa.consentButton());
    const btnEl = handle.asElement();
    if (btnEl) {
      const btn = await page.evaluate(() => window.__wa.lastButton);
      try {
        await btnEl.click({ timeout: 5000 });
      } catch {
        await btnEl.evaluate((b) => b.click()).catch(() => {});
      }
      consentReport.action = `kliknięto „${btn ? btn.label : "?"}” (${btn ? btn.kind : "?"})`;
      await page.waitForTimeout(1500);
      await settle(4000);
      await ensureInjected();
      // przeładowanie strony po zgodzie gubi oznaczenia — wtedy baner i tak zniknął
      consentReport.closed = !(await page.evaluate(() => window.__wa.consentVisible()).catch(() => false));
    } else {
      consentReport.action = "nie znaleziono przycisku zgody/odmowy";
    }
    console.log(`   ${consentReport.action}${consentReport.closed ? " — baner zamknięty." : " — baner NADAL widoczny (zostanie wykluczony z analizy strony)."}`);
  } else {
    consentReport.action = "pozostawiono otwarty (--keep-consent)";
  }
} else {
  console.log("   Nie wykryto banera cookies.");
}

console.log("-> Przewijanie strony (doładowanie leniwej treści)...");
await page.evaluate(() => window.__wa.autoScroll(12000)).catch(() => {});
await page.waitForTimeout(1000);
await ensureInjected();

console.log("-> Testy axe-core (WCAG 2.2, z Shadow DOM i ramkami iframe)...");
const axeMain = await runAxe("page");
console.log("-> Analiza semantyczna (drzewo dostępności, Shadow DOM, nagłówki, linki, formularze)...");
const own = await page.evaluate((g) => window.__wa.audit("page", g), GENERIC_NAMES);
console.log("-> Nadmiarowość i nadużycia ARIA (reguły własne + axe best-practice)...");
// Słowa marki (z tytułu i domeny) nie są „obcym językiem” — 3.1.2 wyłącza nazwy własne
const brandWords = (() => {
  const w = new Set();
  try { new URL(page.url()).hostname.split(/[.-]/).forEach((x) => x.length > 1 && w.add(x)); } catch { /* brak */ }
  (own.meta.title || "").split(/[^\p{L}\p{N}]+/u).filter((x) => x.length > 1 && /^\p{Lu}/u.test(x)).forEach((x) => w.add(x));
  return [...w];
})();
const quality = await page.evaluate(({ b }) => window.__wa.qualityScan("page", b), { b: brandWords }).catch((e) => { console.warn(`   qualityScan: ${e.message}`); return null; });
const AXE_BP_RULES = ["image-redundant-alt", "aria-allowed-role", "presentation-role-conflict", "landmark-unique",
  "landmark-no-duplicate-banner", "landmark-no-duplicate-contentinfo", "landmark-no-duplicate-main", "label-title-only",
  "skip-link", "tabindex", "aria-dialog-name", "aria-text"];
const axeBP = await runAxe("page", AXE_BP_RULES).catch((e) => { console.warn(`   axe best-practice: ${e.message}`); return { violations: [], incomplete: [] }; });

// Zewnętrzne silniki: WAVE (wtyczka, po analizie reset — ikony znikają) i IBM Equal Access. Kolejno, bo panel WAVE (iframe)
// zafałszowałby wynik IBM.
let waveRes = null, ibmRes = null;
if (waveLoaded) {
  console.log("-> WAVE (WebAIM) — analiza wtyczką...");
  waveRes = await runWave({ page, context });
  if (waveRes.error) console.warn(`   WAVE: ${waveRes.error}`);
  await ensureInjected();
}
console.log("-> IBM Equal Access — analiza...");
ibmRes = await runIbm({ page });
if (ibmRes.error) console.warn(`   IBM: ${ibmRes.error}`);
const enginesRan = { wave: !!(waveRes && !waveRes.error), ibm: !!(ibmRes && !ibmRes.error) };
const merger = createMerger(enginesRan.wave ? waveRes : null, enginesRan.ibm ? ibmRes : null);

console.log("-> Testy zachowania: formularze, obsługa tylko myszą (listenery JS / React / Vue)...");
const behavior = await page.evaluate(() => window.__wa.behaviorScan("page")).catch((e) => { console.warn(`   behaviorScan: ${e.message}`); return null; });
if (behavior && behavior.mouse.length) {
  // Listenery dodane przez addEventListener (jQuery, Angular, czysty JS) — widoczne tylko przez CDP
  const cdp = await context.newCDPSession(page);
  for (const m of behavior.mouse) {
    m.listeners = [];
    try {
      const { result } = await cdp.send("Runtime.evaluate", { expression: `window.__waMouseCands[${m.idx}]` });
      if (!result || !result.objectId) continue;
      const { listeners } = await cdp.send("DOMDebugger.getEventListeners", { objectId: result.objectId, depth: 0 });
      m.listeners = [...new Set((listeners || []).map((l) => l.type))];
      await cdp.send("Runtime.releaseObject", { objectId: result.objectId }).catch(() => {});
    } catch { /* węzeł odłączony */ }
  }
  await cdp.detach().catch(() => {});
}
console.log("-> Obserwacja ruchu i automatycznych zmian na stronie (7 s bez interakcji)...");
const motion = await page.evaluate((ms) => window.__wa.motionWatch(ms), 7000).catch((e) => { console.warn(`   motionWatch: ${e.message}`); return []; });
const audio = await page.evaluate(() => window.__wa.audioScan()).catch((e) => { console.warn(`   audioScan: ${e.message}`); return []; });
console.log(`-> Dźwięk odtwarzany automatycznie (1.4.2): ${audio.length ? audio.map((a) => `${a.kind}${a.src ? " " + a.src : ""}`).join(", ") : "brak"}`);
const facts = await page.evaluate(() => window.__wa.pageFacts()).catch(() => ({}));
const finalUrl = page.url();
const httpStatus = response ? response.status() : null;
const headings = headingAnalysis(own);
const lang = langFinding(own.meta, axeMain);
let axeErrors = axeFindings(axeMain, "error");
if (lang && lang.mergedAxe.length) axeErrors = axeErrors.filter((f) => !lang.mergedAxe.includes(f.id));
let axeReview = axeFindings(axeMain, "review");
const qualityAll = qualityFindings(quality, axeBP, own);
{
  const genericRefs = new Set(((quality && quality.nameOnGeneric) || []).map((o) => o.ref).filter(Boolean));
  axeReview = axeReview.map((f) => (f.id === "aria-prohibited-attr" ? { ...f, occurrences: f.occurrences.filter((o) => !genericRefs.has(o.ref)) } : f))
    .filter((f) => f.occurrences.length)
    .map((f) => (f.id === "aria-prohibited-attr" ? { ...f, title: f.title.replace(/ — \d+×$/, ` — ${f.occurrences.length}×`) } : f));
}

const ownAll = [...(lang ? [lang] : []), ...ownFindings(own), ...qualityWcagFindings(quality, own.meta), ...behaviorStaticFindings(behavior, own.meta, finalUrl)].map(applyLevel);
const ownErrors = ownAll.filter((f) => f.kind === "error");
const ownWarnings = ownAll.filter((f) => f.kind !== "error");
const headingFindings = headings.findings.map(applyLevel);
const consentFindings = consent ? [
  ...ownFindings(consentReport.own).map(applyLevel),
  ...(consentReport.axe ? axeFindings(consentReport.axe, "error") : []),
] : [];
const consentHeadings = consentReport.own ? consentReport.own.headings.filter((h) => h.sr) : [];

// Sekcja 8 — testy zachowania. Kolejność: najpierw te sprzed przejścia Tabem (mają zrzuty), potem dopisywane po nim
const behaviorAll = behaviorPreFindings(behavior, motion).map(applyLevel);
// Potwierdzenia WAVE/IBM i zgłoszenia tylko z tych silników (przed zrzutami, żeby też miały zrzuty)
merger.confirm([...ownErrors, ...axeErrors, ...headingFindings, ...ownWarnings, ...axeReview, ...qualityAll, ...behaviorAll]);
{
  const c = merger.leftovers("pre");
  axeErrors.push(...c.errors.map(applyLevel)); ownWarnings.push(...c.warnings.map(applyLevel)); axeReview.push(...c.review); qualityAll.push(...c.quality);
}
ownErrors.sort(bySeverity); axeErrors.sort(bySeverity); ownWarnings.sort(bySeverity); axeReview.sort(bySeverity);
// tabindex-noninteractive na końcu: po przejściu Tabem może zniknąć, a nie może przesunąć numerów Q# na zrzutach
const qKey = (f) => (f.id === "tabindex-noninteractive" ? 2 : f.level === "risk" ? 0 : 1);
qualityAll.sort((a, b) => qKey(a) - qKey(b));
// ---------------------------------------------------------------------------
// Zrzuty ekranu z zaznaczonymi problemami (przed przejściem Tabem, które rozwija menu)
// ---------------------------------------------------------------------------
const LABELED = [
  ...ownErrors.map((f, i) => [f, `#${i + 1}`]),
  ...axeErrors.map((f, i) => [f, `T#${i + 1}`]),
  ...headingFindings.map((f, i) => [f, `H#${i + 1}`]),
  ...ownWarnings.map((f, i) => [f, `C#${i + 1}`]),
  ...axeReview.map((f, i) => [f, `R#${i + 1}`]),
  ...qualityAll.map((f, i) => [f, `Q#${i + 1}`]),
  ...behaviorAll.map((f, i) => [f, `Z#${i + 1}`]),
];
const shotStats = shotsDir ? await takeShots({ page, shotsDir, shotsDirName, ensureInjected }, LABELED) : { taken: 0, skipped: 0, map: null, mapNote: "" };

let sr = null;
if (opts.sr) {
  console.log("-> Symulacja czytnika ekranu (drzewo dostępności Chrome, przejście klawiszem Tab)...");
  try { sr = await srSimulation({ page, context, ensureInjected, shotsDir, shotsDirName, visual: opts.visual }); } catch (err) { console.warn(`   Symulacja czytnika nie powiodła się: ${err.message}`); sr = { error: err.message }; }
}
console.log("-> Test linku „przejdź do treści” i skrótów jednoklawiszowych...");
const skipTests = await skipLinkTests({ page, quality, settle, ensureInjected }).catch((e) => { console.warn(`   skip link: ${e.message}`); return []; });
await ensureInjected().catch(() => {});
// Po przeładowaniu strony w trakcie testów (np. link przeniósł na inną stronę) baner cookies może wrócić — zamknij go ponownie
async function redismissConsent() {
  if (!consent || !consentReport.closed) return;
  for (let t = 0; t < 6; t++) {
    const again = await page.evaluate(() => window.__wa.findConsent()).catch(() => null);
    if (!again) { if (t > 1) break; await page.waitForTimeout(500); await ensureInjected(); continue; }
    const h = await page.evaluateHandle(() => window.__wa.consentButton());
    const el = h.asElement();
    if (el) { await el.click({ timeout: 5000 }).catch(() => el.evaluate((b) => b.click()).catch(() => {})); await page.waitForTimeout(1200); await ensureInjected(); }
    break;
  }
}
if (skipTests.some((x) => x.verdict === "navigated")) await redismissConsent();
// Okna, które pojawiają się same w trakcie badania (ankiety, czaty, „zapisz się do newslettera”) zasłaniają stronę
// i psują testy klikania — zamykamy je (Esc, potem przycisk „Zamknij”) i odnotowujemy w raporcie (2.2.4).
const interruptions = [];
async function closeInterruptions(stage) {
  const list = await page.evaluate(() => window.__wa.dialogList().map((r) => ({ ref: r, d: window.__wa.dialogInfo(r, null) }))).catch(() => []);
  for (const { ref, d } of list) {
    if (!d || !d.open) continue;
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForTimeout(300);
    let closed = await page.evaluate((r) => { const i = window.__wa.dialogInfo(r, null); return !i || !i.open; }, ref).catch(() => true);
    if (!closed) { await page.evaluate((r) => window.__wa.dialogClose(r), ref).catch(() => {}); await page.waitForTimeout(400); closed = await page.evaluate((r) => { const i = window.__wa.dialogInfo(r, null); return !i || !i.open; }, ref).catch(() => true); }
    if (!interruptions.some((x) => x.selector === d.selector)) interruptions.push({ name: d.name || "(bez nazwy)", stage, closed, modal: d.modal, snippet: d.snippet, selector: d.selector, ref });
    console.log(`   okno, które pojawiło się samo: „${d.name || "bez nazwy"}” — ${closed ? "zamknięte" : "NIE udało się zamknąć"}`);
  }
}
// Testy wizualne (sekcja 9) — przed skrótami, które mogą zmienić stronę
const visual = { focus: (sr && sr.focusChecks) || [], onFocus: (sr && sr.onFocus) || [], ran: opts.visual };
if (opts.visual) {
  console.log("-> Testy wizualne: kontrast pól, dymki, odstępy tekstu, szerokość 320 i 640 px...");
  visual.contrast = await page.evaluate(() => window.__wa.controlContrastScan()).catch(() => []);
  visual.hover = await hoverTests({ page }).catch(() => []);
  visual.spacing = await textSpacingTest({ page, shotsDir, shotsDirName }).catch(() => []);
  visual.reflow = await reflowTests({ page, shotsDir, shotsDirName, viewport, ensureInjected }).catch((e) => { console.warn(`   reflow: ${e.message}`); return []; });
  console.log("-> Orientacja: telefon pionowo i poziomo (1.3.4)...");
  visual.orientation = await orientationTest({ page, shotsDir, shotsDirName, viewport, ensureInjected }).catch((e) => { console.warn(`   orientacja: ${e.message}`); return { verdict: "error", error: e.message }; });
  await ensureInjected().catch(() => {});
  // 1.4.5: tekst w obrazach (OCR) — tylko gdy zainstalowany tesseract
  visual.ocrInfo = await ocrAvailable();
  if (visual.ocrInfo.ok) {
    const cands = await page.evaluate(() => window.__wa.ocrCandidates(12)).catch(() => []);
    console.log(`-> Tekst w obrazach (OCR, ${visual.ocrInfo.langs.join("+")}): ${cands.length} ${plural(cands.length, "obraz", "obrazy", "obrazów")}...`);
    visual.ocr = await ocrImages({ context, cands, langs: visual.ocrInfo.langs, log: (m) => console.log(m) }).catch((e) => { console.warn(`   OCR: ${e.message}`); return []; });
  } else console.log(`-> Tekst w obrazach (OCR): pominięto — ${visual.ocrInfo.reason}`);
  await ensureInjected().catch(() => {});
}
// Aktywacja klawiaturą: Enter/Spacja na wyzwalaczach (rozwiń, więcej, menu…) w porównaniu z kliknięciem myszą
const activation = [];
{
  const cands = await page.evaluate(() => window.__wa.activationCandidates(20)).catch(() => []);
  if (cands.length) console.log(`-> Aktywacja klawiaturą (Enter/Spacja vs mysz): ${cands.length} ${plural(cands.length, "wyzwalacz", "wyzwalacze", "wyzwalaczy")}...`);
  if (cands.length) await page.evaluate((ms) => window.__wa.noiseWatch(ms), 1500).catch(() => {});
  await closeInterruptions("przed testem aktywacji");
  for (const c of cands) {
    const r = await testActivation({ page, context, ref: c.ref, isButton: c.role === "button", noiseDone: true }).catch((e) => ({ error: e.message.split("\n")[0] }));
    activation.push({ ...c, ...r });
    if (r.nav) { await ensureInjected().catch(() => {}); break; } // po powrocie numery elementów są nieaktualne
  }
  await page.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); window.scrollTo(0, 0); }).catch(() => {});
}
// 2.5.2: rezygnacja ze wskazania — na elementach, które coś robią (z testu aktywacji)
const pointer = [];
{
  const cands = activation.filter((a) => ["ok", "mouse-only"].includes(a.verdict) && a.ref).slice(0, 12);
  if (cands.length) console.log(`-> Rezygnacja ze wskazania (naciśnięcie, odsunięcie kursora, puszczenie): ${cands.length}...`);
  if (cands.length) await closeInterruptions("przed testem rezygnacji ze wskazania");
  for (const c of cands) {
    // po przejściu na inną stronę i powrocie (test aktywacji) stare numery elementów nie działają — odszukaj po selektorze
    const alive = await page.evaluate((r) => !!(window.__wa.refEl2(r) && window.__wa.refEl2(r).isConnected), c.ref).catch(() => false);
    if (!alive && c.selector) {
      const r2 = await page.evaluate((sel) => { try { const m = document.querySelectorAll(sel); return m.length === 1 ? window.__wa.reg(m[0]) : null; } catch { return null; } }, c.selector).catch(() => null);
      if (r2) c.ref = r2;
    }
    const r = await testPointerCancel({ page, context, ref: c.ref, noiseDone: true }).catch((e) => ({ verdict: "unknown", error: e.message.split("\n")[0] }));
    pointer.push({ ...c, ...r });
    if (r.nav) { await ensureInjected().catch(() => {}); await redismissConsent(); break; }
  }
  await page.mouse.move(1, 1).catch(() => {});
  if (pointer.length) {
    const cnt = {};
    for (const p of pointer) cnt[p.verdict] = (cnt[p.verdict] || 0) + 1;
    const PL = { ok: "można anulować", down: "akcja przy naciśnięciu", "up-outside": "akcja przy puszczeniu poza elementem", covered: "zasłonięte", unknown: "niewidoczne", external: "link tel:/mailto:" };
    console.log(`   wynik: ${Object.entries(cnt).map(([k, v]) => `${PL[k] || k} ${v}`).join(", ")}`);
    const cov = [...new Set(pointer.filter((p) => p.covered).map((p) => p.covered))];
    if (cov.length) console.log(`   zasłania je: ${cov.slice(0, 3).join(" · ")}`);
  }
}
const shortcuts = await shortcutTests({ page, finalUrl, settle }).catch((e) => { console.warn(`   skróty: ${e.message}`); return { found: [], tested: 0, error: e.message }; });
await ensureInjected().catch(() => {});
// Klawiatura w widżetach złożonych (tablist, menu, listbox…) — 2.1.1
const widgets = [];
await closeInterruptions("przed testami widżetów, okien i formularzy");
{
  const cands = await page.evaluate(() => window.__wa.widgetCandidates(6)).catch(() => []);
  if (cands.length) console.log(`-> Klawiatura w widżetach (strzałki): ${cands.length}...`);
  for (const c of cands) widgets.push({ ...c, ...(await testWidgetKeys({ page, cand: c }).catch((e) => ({ error: e.message.split("\n")[0] }))) });
}
// Okna dialogowe otwierane z klawiatury — 2.4.3, 2.1.2
const dialogs = [];
{
  const trig = activation.filter((a) => a.opensDialog).slice(0, 4);
  if (trig.length) console.log(`-> Okna dialogowe (fokus, Tab, Esc, powrót fokusu): ${trig.length}...`);
  for (const a of trig) {
    const r = await testDialog({ page, ref: a.ref, isButton: a.role === "button" }).catch((e) => ({ error: e.message.split("\n")[0] }));
    dialogs.push({ ...r, trigger: a.name, triggerSnippet: a.snippet });
    if (page.url().split("#")[0] !== finalUrl.split("#")[0]) { await page.goto(finalUrl, { waitUntil: "domcontentloaded" }).catch(() => {}); await ensureInjected().catch(() => {}); await redismissConsent(); break; }
  }
}
// Formularze: wysyłka z błędami przy zablokowanej sieci — 3.3.1, 4.1.3
const forms = [];
if (opts.forms) {
  const cands = await page.evaluate(() => window.__wa.formCandidates(3)).catch(() => []);
  if (cands.length) console.log(`-> Formularze: komunikaty błędów (sieć zablokowana — nic nie jest wysyłane): ${cands.length}...`);
  for (const c of cands) forms.push({ ...c, ...(await testFormErrors({ page, cand: c }).catch((e) => ({ error: e.message.split("\n")[0] }))) });
  await ensureInjected().catch(() => {});
}
// Spójność z podstronami — 3.2.3, 3.2.4, 3.2.6
let consistency = null;
if (opts.consistency) {
  console.log("-> Spójność z podstronami (nawigacja, nazwy, pomoc)...");
  const sig = await page.evaluate(() => window.__wa.siteSignature()).catch(() => null);
  if (sig) {
    const inject = async (p) => { await p.evaluate(axeSource); await p.evaluate(pageLib); };
    const subs = await collectSubpages({ context, sig, inject, max: 3, timeout: opts.timeout, log: (m) => console.log(m) });
    consistency = subs.length ? compareConsistency(sig, subs) : { pages: [sig.url], none: "nie udało się otworzyć żadnej podstrony z nawigacji" };
  }
}
// 1.3.2 / 2.4.3: kolejność zmieniona przez CSS
const cssOrder = await page.evaluate(() => window.__wa.orderScan(15)).catch(() => []);
const srAll = [...srFindings(sr, axeMain), ...orderFindings(sr, cssOrder)].map(applyLevel);
{
  const hasStructure = headings.page.length > 0 || !!(sr && sr.lists && sr.lists.landmarks.some((l) => l.role === "main"));
  behaviorAll.push(...behaviorPostFindings(sr, skipTests, shortcuts, hasStructure).map(applyLevel));
  behaviorAll.push(...activationFindings(activation).map(applyLevel));
  behaviorAll.push(...[...interruptionFindings(interruptions), ...pointerFindings(pointer), ...activationSrFindings(activation), ...dialogFindings(dialogs), ...widgetFindings(widgets), ...audioFindings(audio), ...formFindings(forms), ...consistencyFindings(consistency)].map(applyLevel));
}
qualityAll.push(...landmarkQuality(sr), ...phoneDigitsQuality(sr));
// drugi przebieg łączenia: zgłoszenia powstałe po przejściu Tabem + pozostałe wyniki WAVE/IBM
merger.confirm([...srAll, ...behaviorAll.filter((f) => !f.by), ...qualityAll.filter((f) => !f.by)]);
{
  const c = merger.leftovers("post");
  axeErrors.push(...c.errors.map(applyLevel)); ownWarnings.push(...c.warnings.map(applyLevel)); axeReview.push(...c.review); qualityAll.push(...c.quality);
}
// tabindex na elemencie nieinteraktywnym: zostaw tylko te, które naprawdę dostały fokus przy przejściu Tabem
if (sr && sr.steps && sr.steps.length) {
  const focused = new Set(sr.steps.map((st) => st.ref).filter(Boolean));
  for (let i = qualityAll.length - 1; i >= 0; i--) {
    const f = qualityAll[i];
    if (f.id !== "tabindex-noninteractive") continue;
    const keep = f.occurrences.filter((o) => o.ref && focused.has(o.ref));
    if (!keep.length) { qualityAll.splice(i, 1); continue; }
    f.occurrences = keep;
    f.table = { head: f.table.head, rows: keep.map((o) => [o.role, o.tabindex]) };
    f.title = f.title.replace(/ — \d+×$/, ` — ${keep.length}×`);
    f.what += " Każdy wiersz potwierdzony prawdziwym naciśnięciem klawisza Tab.";
  }
}
const srErrors = srAll.filter((f) => f.kind === "error");
const srWarnings = srAll.filter((f) => f.kind !== "error");

const visualAll = [...visualFindings(visual), ...orientationFindings(visual.orientation), ...ocrFindings(visual.ocr)].map(applyLevel);
merger.confirm(visualAll);
// Zrzuty zgłoszeń, które powstały po głównym etapie zdjęć (np. tekst w obrazie z OCR, numery bez kontekstu)
if (shotsDir) {
  const late = await takeLateShots({ page, shotsDir, shotsDirName, ensureInjected },
    [...visualAll.map((f, i) => [f, `V#${i + 1}`]), ...srAll.map((f, i) => [f, `S#${i + 1}`]), ...behaviorAll.map((f, i) => [f, `Z#${i + 1}`])], 30).catch((e) => { console.warn(`   późne zrzuty: ${e.message}`); return { taken: 0 }; });
  shotStats.taken += late.taken;
}
const errorsAll = [...ownErrors, ...axeErrors, ...headingFindings.filter((f) => f.kind === "error"), ...srErrors, ...behaviorAll.filter((f) => f.kind === "error"), ...visualAll.filter((f) => f.kind === "error")];
const warningsAll = [...ownWarnings, ...headingFindings.filter((f) => f.kind !== "error"), ...srWarnings, ...behaviorAll.filter((f) => f.kind !== "error"), ...visualAll.filter((f) => f.kind !== "error")];
const sevCount = { critical: 0, serious: 0, moderate: 0, minor: 0 };
errorsAll.forEach((f) => { sevCount[f.severity] = (sevCount[f.severity] || 0) + occ(f); });

// ---------------------------------------------------------------------------
// Raport
// ---------------------------------------------------------------------------
const R = { finalUrl, errorsAll, sevCount, opts, own, httpStatus, viewport, consent, consentReport, axeMain, warningsAll, axeReview, behaviorAll, sr, qualityAll, headings, shotStats, waveLoaded, waveRes, ibmRes, enginesRan, ownErrors, axeErrors, lang, headingFindings, ownWarnings, consentHeadings, consentFindings, srAll, behavior, motion, skipTests, shortcuts, shotsDir, visual, visualAll, activation, dyn: { widgets, dialogs, forms, audio, consistency, pointer, cssOrder }, facts };
// Zgodność kryterium po kryterium (te same numery zgłoszeń co w sekcjach raportu)
R.conformance = buildConformance({
  level: opts.level, labeled: labelFindings(R),
  ctx: { facts, sr, visual, shortcuts, audio, motion, consistency: consistency && !consistency.none ? consistency : null,
    ran: { sr: !!(sr && sr.steps), visual: !!opts.visual, consistency: !!(consistency && !consistency.none), forms: !!opts.forms,
      orientation: !!(visual.orientation && visual.orientation.verdict !== "error"), ocr: !!(visual.ocrInfo && visual.ocrInfo.ok),
      pointer: pointer.some((p) => ["ok", "down", "up-outside"].includes(p.verdict)) },
    ocrReason: visual.ocrInfo && !visual.ocrInfo.ok ? visual.ocrInfo.reason : null },
});
let { md, srTxtPath, readoutText, tabText, now, hostname } = buildMarkdown(R);
const summaryLine = `Błędy: ${errorsAll.length} reguł / ${Object.values(sevCount).reduce((a, b) => a + b, 0)} wystąpień · „to zależy”: ${warningsAll.length} · do weryfikacji (axe): ${axeReview.length} · nagłówki strony: ${headings.page.length}`;

// Znaczniki wymienione w opisach (np. „<button>”, „<a href>”) poza blokami kodu byłyby interpretowane
// jako prawdziwy HTML (w podglądzie Markdown i w raporcie HTML) — zamieniamy je na tekst.
md = escapeStrayHtml(md);
if (opts.out) writeFileSync(opts.out, md, "utf-8");
if (opts.json) {
  const pack = (list, section) => list.map((f) => ({ section, id: f.id, kind: f.kind, level: f.level || null, severity: f.severity || null,
    sc: f.sc || [], count: f.table ? f.table.rows.length : (f.occurrences && f.occurrences.length) || 1,
    by: f.by || null, occBy: (f.occurrences || []).map((o) => o.by || null) }));
  const data = {
    url: finalUrl, level: opts.level, date: now.toISOString(),
    headings: headings.page.map((h) => `H${h.level} ${h.name}`),
    consent: consent ? { vendor: consent.vendor, closed: consentReport.closed } : null,
    tabSteps: sr && sr.steps ? sr.steps.length : null,
    conformance: Object.fromEntries(R.conformance.map((r) => [r.sc, r.status])),
    findings: [
      ...pack(ownErrors, "1"), ...pack(axeErrors, "2"), ...pack(headingFindings, "3"), ...pack(ownWarnings, "4"),
      ...pack(axeReview, "4-review"), ...pack(qualityAll, "5"), ...pack(consentFindings, "6"), ...pack(srAll, "7"), ...pack(behaviorAll, "8"), ...pack(visualAll, "9"),
    ],
  };
  writeFileSync(opts.json, JSON.stringify(data, null, 2), "utf-8");
}
const htmlPath = outBase && opts.html ? outBase + ".html" : "";
let htmlOk = false;
if (htmlPath) {
  try { htmlOk = await writeHtml({ md, htmlPath, outBase, opts, hostname, finalUrl, ENGINE_DIR }); } catch (e) { console.warn(`   Nie udało się zapisać raportu HTML: ${e.message}`); }
}
if (srTxtPath && sr && !sr.error) {
  const head = `SYMULACJA CZYTNIKA EKRANU — ${finalUrl}\n${now.toLocaleString("pl-PL")}\n` +
    `Drzewo dostępności Chrome, zapisane tak, jak zapowiadałby je czytnik. To nie jest zapis z NVDA.\n`;
  writeFileSync(srTxtPath,
    `${head}\n=== KOLEJNOŚĆ KLAWISZA TAB (${sr.steps.length}; ${sr.stopReason}) ===\n\n${tabText}\n\n` +
    `=== ODCZYT W TRYBIE PRZEGLĄDANIA (${sr.lines.length} linii) ===\n\n${readoutText}\n`, "utf-8");
}

console.log("\n==================================================");
console.log(`Strona:  ${finalUrl}${hostname ? "" : ""}`);
console.log(`Ocena:   ${sevCount.critical + sevCount.serious > 0 ? "🔴 poważne bariery" : errorsAll.length ? "🟡 wymaga poprawek" : "🟢 brak automatycznie wykrytych naruszeń"}`);
console.log(summaryLine);
if (consent) console.log(`Baner cookies: ${consent.vendor} — ${consentReport.action}${consentReport.closed ? " (zamknięty)" : ""}`);
console.log(`Testy zachowania: ${behaviorAll.length} ${plural(behaviorAll.length, "problem", "problemy", "problemów")} (${behaviorAll.filter((f) => f.kind === "error").length} ${plural(behaviorAll.filter((f) => f.kind === "error").length, "błąd", "błędy", "błędów")})${skipTests.length ? ` · link pomijający: ${skipTests.map((x) => x.verdict === "works" ? "działa" : "NIE działa").join("/")}` : ""}`);
console.log(`Nadmiarowość/ARIA (poza oceną): ${qualityAll.length} ${plural(qualityAll.length, "problem", "problemy", "problemów")} (${qualityAll.filter((f) => f.level === "risk").length} ryzyko)`);
if (sr && sr.steps) console.log(`Czytnik (symulacja): kolejność Tab — ${sr.steps.length} ${plural(sr.steps.length, "element", "elementy", "elementów")}, ${sr.lists.links.length} ${plural(sr.lists.links.length, "link", "linki", "linków")}, ${srAll.length} ${plural(srAll.length, "uwaga", "uwagi", "uwag")}`);
if (opts.out) console.log(`\n✓ Raport zapisany: ${opts.out}`);
if (srTxtPath && sr && !sr.error) console.log(`✓ Zapis symulacji czytnika: ${srTxtPath}`);
if (htmlOk) console.log(`✓ Raport HTML (ze zrzutami i diagramami): ${htmlPath}`);
if (shotsDir && shotStats.taken) console.log(`✓ Zrzuty ekranu: ${shotsDir}/`);
if (!opts.out) console.log("\n" + md);
console.log("==================================================");

// W trybie podglądu zostaw okno otwarte, żeby można było użyć wtyczki WAVE
if (opts.headed && opts.wait && process.stdin.isTTY) {
  console.log("\nOkno przeglądarki jest otwarte — możesz teraz użyć wtyczki WAVE na badanej stronie.");
  console.log("Naciśnij [Enter], aby zamknąć przeglądarkę i kontynuować...");
  await new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl.once("line", () => { rl.close(); resolve(); });
    context.once("close", () => { rl.close(); resolve(); });
  });
}
await cleanup();
