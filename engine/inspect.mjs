#!/usr/bin/env node
/**
 * inspect.mjs — inspektor interaktywny WCAG (osobny tryb; nie zmienia raportu wcag_auditor.mjs).
 *
 * Otwiera badaną stronę i okno inspektora. Wybierasz element myszą (przycisk „Wybierz element” albo Alt+Shift+X
 * w oknie strony) lub przechodzisz Tabem — inspektor na żywo pokazuje: co powie czytnik, problemy (axe na żywo,
 * WAVE i IBM po „Skanuj stronę”), pełny kod, selektor/XPath, klawiaturę i widoczność, kontrast, atrybuty ARIA
 * z odwołaniami, obsługę zdarzeń, style i drzewo. Nic nie jest zapisywane do pliku.
 *
 * Użycie:
 *   node inspect.mjs <url> [--level A|AA|AAA] [--dismiss-consent]
 *   node inspect.mjs <url> --selftest "<selektor CSS>"   (bez okien: sprawdzenie działania, wynik w konsoli)
 */
import { existsSync, readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { chromium } from "playwright-core";

import { pageLib } from "./lib/page-lib.js";
import { inspectorPage } from "./lib/inspector-page.js";
import { axSpeak, axProps, axStates } from "./lib/sr-simulation.mjs";
import { scFromAxeTags } from "./lib/wcag.mjs";
import { runWave, WAVE_SC, WAVE_PL } from "./lib/engines/wave.mjs";
import { runIbm, IBM_POTENTIAL_KEEP, IBM_RECOMMEND_KEEP } from "./lib/engines/ibm.mjs";
import { measureFocus, fixSuggestions } from "./lib/inspector-measure.mjs";
import { testActivation, testPointerCancel } from "./lib/activation.mjs";
import { orientationTest } from "./lib/visual.mjs";
import { ocrAvailable, ocrImages } from "./lib/ocr.mjs";
import { testDialog } from "./lib/dialogs.mjs";
import { testWidgetKeys } from "./lib/widgets.mjs";
import { testFormErrors } from "./lib/forms.mjs";
import { trapWalk } from "./lib/keyboard.mjs";
import { collectSubpages, compareConsistency } from "./lib/consistency.mjs";

const require = createRequire(import.meta.url);
const ENGINE_DIR = dirname(fileURLToPath(import.meta.url));
const WAVE_EXT_PATH = process.env.WCAG_WAVE_EXT || join(ENGINE_DIR, "vendor", "wave");

const opts = { url: "", level: "AA", dismissConsent: false, selftest: null };
{
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) {
    if (a[i] === "--level" && a[i + 1]) opts.level = a[++i].toUpperCase();
    else if (a[i] === "--dismiss-consent") opts.dismissConsent = true;
    else if (a[i] === "--selftest" && a[i + 1]) opts.selftest = a[++i];
    else if (!a[i].startsWith("-") && !opts.url) opts.url = a[i];
  }
}
if (!opts.url) { console.error("Użycie: node inspect.mjs <url> [--level AA] [--dismiss-consent]"); process.exit(1); }
if (!/^(https?|file):\/\//i.test(opts.url)) opts.url = "https://" + opts.url;
if (!["A", "AA", "AAA"].includes(opts.level)) opts.level = "AA";
const headless = !!opts.selftest;
const TAGS = ["wcag2a", "wcag21a", "wcag22a", ...(opts.level !== "A" ? ["wcag2aa", "wcag21aa", "wcag22aa"] : []), ...(opts.level === "AAA" ? ["wcag2aaa", "wcag21aaa", "wcag22aaa"] : [])];

const axeSource = readFileSync(require.resolve("axe-core/axe.min.js"), "utf-8");
let axeLocale = null;
try { axeLocale = JSON.parse(readFileSync(require.resolve("axe-core/locales/pl.json"), "utf-8")); } catch { /* po angielsku */ }

// ---------------------------------------------------------------------------
// Przeglądarka: badana strona + okno inspektora (wtyczka WAVE, jeśli jest)
// ---------------------------------------------------------------------------
const userDataDir = mkdtempSync(join(tmpdir(), "wcag-inspect-"));
const hasWave = existsSync(join(WAVE_EXT_PATH, "manifest.json"));
const context = await chromium.launchPersistentContext(userDataDir, {
  headless, channel: headless ? "chromium" : undefined, viewport: headless ? { width: 1280, height: 800 } : null, locale: "pl-PL",
  // autoplay jak u kogoś, kto już odwiedzał stronę — test dźwięku (1.4.2)
  args: [...(hasWave ? [`--disable-extensions-except=${WAVE_EXT_PATH}`, `--load-extension=${WAVE_EXT_PATH}`] : []), "--autoplay-policy=no-user-gesture-required"],
});
const page = context.pages()[0] || (await context.newPage());
const cleanup = async () => {
  try { await context.close(); } catch { /* zamknięte */ }
  try { rmSync(userDataDir, { recursive: true, force: true }); } catch { /* trudno */ }
};

// Biblioteki w każdym dokumencie strony (także po przejściu na inną podstronę)
await page.addInitScript({ content: axeSource });
if (axeLocale) await page.addInitScript((l) => { try { window.axe.configure({ locale: l }); } catch { /* brak axe */ } }, axeLocale);
await page.addInitScript(pageLib);
await page.addInitScript(inspectorPage);
// 1.4.2: zapamiętaj konteksty Web Audio (dźwięk generowany w JS)
await page.addInitScript(() => {
  try {
    const Orig = window.AudioContext || window.webkitAudioContext;
    if (!Orig || Orig.__wa) return;
    window.__waAudioCtx = [];
    const Wrapped = function (...a) { const c = new Orig(...a); window.__waAudioCtx.push(c); return c; };
    Wrapped.prototype = Orig.prototype; Wrapped.__wa = true;
    window.AudioContext = Wrapped;
  } catch { /* brak Web Audio */ }
});

const ui = await context.newPage();
let uiReady = false;
const toUi = async (fn, arg) => { if (uiReady) await ui.evaluate(([f, a]) => window[f] && window[f](a), [fn, arg]).catch(() => {}); };

// ---------------------------------------------------------------------------
// Zbieranie danych o wybranym elemencie
// ---------------------------------------------------------------------------
const cdp = await context.newCDPSession(page);
const measured = new Map(); // ref → { focus, target } — wyniki pomiarów na żądanie
let current = null, token = 0;
let scan = null; // { byRef: Map(ref → [issue]) } po „Skanuj stronę”

async function collect(ref, kind) {
  const my = ++token;
  const data = await page.evaluate((r) => window.__wa && window.__wa.inspectEl(r), ref).catch(() => null);
  if (!data) return { data: null, kind };
  // Drzewo dostępności i listenery (CDP) dla window.__waSel ustawionego przez inspectEl
  let speak = null, listeners = [];
  try {
    const { result } = await cdp.send("Runtime.evaluate", { expression: "window.__waSel" });
    if (result && result.objectId) {
      const ax = await cdp.send("Accessibility.getPartialAXTree", { objectId: result.objectId, fetchRelatives: false });
      const n = (ax.nodes || [])[0];
      if (n) {
        if (n.ignored) speak = { ignored: true, reasons: (n.ignoredReasons || []).map((x) => x.name) };
        else {
          const s = axSpeak(n);
          const p = axProps(n);
          speak = { text: s.text, role: s.role, name: s.name, description: n.description ? n.description.value : "", states: axStates(p) };
        }
      }
      const ev = await cdp.send("DOMDebugger.getEventListeners", { objectId: result.objectId, depth: 0 }).catch(() => ({ listeners: [] }));
      const cnt = {};
      for (const l of ev.listeners || []) cnt[l.type] = (cnt[l.type] || 0) + 1;
      listeners = Object.entries(cnt).map(([t, c]) => (c > 1 ? `${t} ×${c}` : t));
      await cdp.send("Runtime.releaseObject", { objectId: result.objectId }).catch(() => {});
    }
  } catch { /* strona przeładowana */ }
  // axe na żywo — ten element i jego wnętrze
  const axe = await page.evaluate(async (tags) => {
    const el = window.__waSel;
    if (!el || !window.axe) return [];
    const r = await window.axe.run(el, { runOnly: { type: "tag", values: tags }, resultTypes: ["violations", "incomplete"], elementRef: true });
    const out = [];
    for (const [kind, list] of [["error", r.violations], ["review", r.incomplete]]) {
      for (const v of list) {
        const self = v.nodes.filter((n) => n.element === el);
        const inner = v.nodes.length - self.length;
        out.push({ engine: "axe-core (na żywo)", kind, id: v.id, title: v.help, tags: v.tags, url: v.helpUrl,
          note: (self[0] || v.nodes[0] || {}).failureSummary ? (self[0] || v.nodes[0]).failureSummary.split("\n").slice(1).join(" ").trim() : "",
          where: self.length ? (inner ? `ten element + ${inner} wewnątrz` : "ten element") : `${inner} ${inner === 1 ? "element" : "elementów"} wewnątrz` });
      }
    }
    return out;
  }, TAGS).catch(() => []);
  for (const i of axe) i.sc = scFromAxeTags(i.tags || []);
  // wyniki skanu strony dla tego elementu; axe ze skanu pomijamy, jeśli tę samą regułę pokazuje już axe na żywo
  const live = new Set(axe.map((i) => i.title));
  const hits = scan ? (scan.byRef.get(ref) || []).filter((h) => !(h.engine === "axe-core" && live.has(h.title))) : [];
  if (my !== token) return null; // w międzyczasie wybrano inny element
  // kontekst: czy element należy do formularza / widżetu złożonego (pokazuje odpowiednie testy w module)
  const ctx = await page.evaluate((r) => {
    const el = window.__wa.refEl2(r);
    if (!el) return {};
    const w = el.closest('[role="tablist"],[role="menu"],[role="menubar"],[role="listbox"],[role="radiogroup"],[role="tree"],[role="combobox"]');
    const f = el.closest("form");
    const bg = /url\(/.test(getComputedStyle(el).backgroundImage || "");
    return { widget: w ? { ref: window.__wa.reg(w), role: w.getAttribute("role") } : null, form: f ? window.__wa.reg(f) : null, image: el.tagName === "IMG" || (el.tagName === "INPUT" && el.type === "image") || bg };
  }, ref).catch(() => ({}));
  const res = { data, speak, listeners, axe, hits, kind, ctx, scanned: !!scan, ...(measured.get(ref) || {}) };
  res.fixes = fixSuggestions(res);
  return res;
}

async function speakOf(expr) {
  try {
    const { result } = await cdp.send("Runtime.evaluate", { expression: expr });
    if (!result || !result.objectId) return "";
    const ax = await cdp.send("Accessibility.getPartialAXTree", { objectId: result.objectId, fetchRelatives: false });
    await cdp.send("Runtime.releaseObject", { objectId: result.objectId }).catch(() => {});
    const n = (ax.nodes || [])[0];
    return !n ? "" : n.ignored ? "(cisza — element ignorowany przez czytnik)" : axSpeak(n).text;
  } catch { return ""; }
}

async function select(ref, kind) {
  current = ref;
  const d = await collect(ref, kind);
  if (d) await toUi("render", d);
  return d;
}

// ---------------------------------------------------------------------------
// Skan całej strony: axe + WAVE + IBM → lista i indeks po elementach
// ---------------------------------------------------------------------------
async function scanPage() {
  const groups = [];
  const byRef = new Map();
  const add = (g) => { groups.push(g); for (const it of g.items) if (it.ref) { if (!byRef.has(it.ref)) byRef.set(it.ref, []); byRef.get(it.ref).push({ engine: g.engine, kind: g.kind, title: g.itemTitle || g.title, sc: g.sc, note: it.note, url: g.url }); } };
  const axeRes = await page.evaluate(async (tags) => {
    const r = await window.axe.run(document, { runOnly: { type: "tag", values: tags }, resultTypes: ["violations", "incomplete"], elementRef: true });
    const map = (v, kind) => ({ id: v.id, kind, title: v.help, tags: v.tags, url: v.helpUrl,
      items: v.nodes.map((n) => { const d = n.element ? window.__wa.describeEl(n.element) : {}; return { ref: d.ref || null, snippet: d.snippet || n.html, selector: d.selector, note: (n.failureSummary || "").split("\n").slice(1).join(" ").trim() }; }) });
    return [...r.violations.map((v) => map(v, "error")), ...r.incomplete.map((v) => map(v, "review"))];
  }, TAGS).catch(() => []);
  for (const g of axeRes) add({ engine: "axe-core", kind: g.kind, title: g.title, sc: scFromAxeTags(g.tags), url: g.url, items: g.items });
  if (hasWave) {
    await toUi("setStatus", "Skanowanie: WAVE…");
    const w = await runWave({ page, context });
    if (!w.error) for (const [cat, v] of Object.entries(w.categories)) {
      if (!["error", "contrast", "alert"].includes(cat)) continue;
      for (const it of v.items) add({ engine: "WAVE", kind: cat === "alert" ? "warning" : "error", title: WAVE_PL[it.id] || it.description, sc: WAVE_SC[it.id] || [],
        items: it.occ.filter((o) => o.sr !== false).map((o) => ({ ref: o.ref || null, snippet: o.snippet, selector: o.selector, note: o.text ? `„${o.text}”` : "" })) });
    }
  }
  await toUi("setStatus", "Skanowanie: IBM Equal Access…");
  const ibm = await runIbm({ page });
  const ig = new Map();
  for (const x of ibm.items || []) {
    const keep = (x.policy === "VIOLATION" && x.confidence === "FAIL") || (x.confidence === "POTENTIAL" && IBM_POTENTIAL_KEEP.has(x.rule)) || (x.policy === "RECOMMENDATION" && IBM_RECOMMEND_KEEP.has(x.rule));
    if (!keep || x.sr === false) continue;
    const k = `${x.rule}|${x.confidence}`;
    if (!ig.has(k)) ig.set(k, { engine: "IBM Equal Access", kind: x.confidence === "FAIL" && x.policy === "VIOLATION" ? "error" : x.confidence === "POTENTIAL" ? "review" : "warning", title: x.rule, itemTitle: `reguła ${x.rule}`, sc: x.sc || [], items: [] });
    ig.get(k).items.push({ ref: x.ref || null, snippet: x.snippet, selector: x.selector, note: x.message });
  }
  // tytuł grupy na liście strony: reguła + przykładowy komunikat; przy elemencie — komunikat tego konkretnego elementu (note)
  for (const g of ig.values()) { g.title = `${g.title} — ${g.items[0].note}${g.items.length > 1 ? " (i podobne)" : ""}`; add(g); }
  const order = { error: 0, warning: 1, review: 2 };
  groups.sort((a, b) => order[a.kind] - order[b.kind] || b.items.length - a.items.length);
  scan = { byRef };
  return groups.map((g) => ({ ...g, items: g.items.filter((i) => i.snippet || i.ref) }));
}

// ---------------------------------------------------------------------------
// Połączenia: strona → Node (wybór), okno inspektora → Node (polecenia)
// ---------------------------------------------------------------------------
await page.exposeBinding("__waPick", (src, ref, kind) => { select(ref, kind).catch(() => {}); });
await page.exposeBinding("__waPickMode", (src, on) => { toUi("setPickMode", on); });
// Dziennik: dla fokusu dopisujemy, co powie czytnik (drzewo dostępności)
const logSeen = []; // tylko do trybu testowego
await page.exposeBinding("__waLog", async (src, evt) => {
  if (evt.type === "focus") {
    evt.speak = await speakOf("window.__waLastFocus");
    evt.ctx = await page.evaluate(() => window.__wa && window.__wa.focusContext(window.__waLastFocus)).catch(() => null);
  }
  if (opts.selftest) logSeen.push(evt);
  await toUi("logEvent", evt);
});
const pageTests = {}; // wyniki testów całej strony (pułapka, dźwięk, spójność)
const sim = { vision: "none", forcedColors: "none", reducedMotion: "no-preference", colorScheme: "light", width: 0 };
async function applyMedia() {
  await page.emulateMedia({ forcedColors: sim.forcedColors, reducedMotion: sim.reducedMotion, colorScheme: sim.colorScheme }).catch(() => {});
}
await ui.exposeBinding("__ui", async (src, cmd, arg) => {
  try {
    if (cmd === "pick") { await page.evaluate((v) => window.__waInsp && window.__waInsp.setPick(v), !!arg); if (arg) await page.bringToFront(); }
    else if (cmd === "follow") await page.evaluate((v) => window.__waInsp && window.__waInsp.setFollow(v), !!arg);
    else if (cmd === "refresh") { if (current) await select(current, "odświeżenie"); }
    else if (cmd === "select") { const ok = await page.evaluate((r) => window.__waInsp && window.__waInsp.selectRef(r, true), arg); if (!ok) await toUi("setStatus", "Ten element zniknął ze strony."); }
    else if (cmd === "scan") { const g = await scanPage(); await toUi("renderScan", g); if (current) await select(current, "po skanie"); }
    else if (cmd === "vision") { sim.vision = arg; await cdp.send("Emulation.setEmulatedVisionDeficiency", { type: arg }); }
    else if (cmd === "media") { Object.assign(sim, arg); await applyMedia(); }
    else if (cmd === "width") {
      sim.width = arg;
      if (!arg) await cdp.send("Emulation.clearDeviceMetricsOverride");
      else if (arg === "p" || arg === "l") { // telefon pionowo / poziomo (z orientacją ekranu)
        const [w, h] = arg === "p" ? [390, 844] : [844, 390];
        await cdp.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 0, mobile: true, screenOrientation: { type: arg === "p" ? "portraitPrimary" : "landscapePrimary", angle: arg === "p" ? 0 : 90 } });
      }
      else {
        const h = await page.evaluate(() => window.innerHeight);
        await cdp.send("Emulation.setDeviceMetricsOverride", { width: arg, height: h, deviceScaleFactor: 0, mobile: false });
      }
    }
    else if (cmd === "spacing") await page.evaluate((on) => (on ? window.__wa.spacingApply() : window.__wa.spacingRemove()), !!arg);
    else if (cmd === "overlay") { const n = await page.evaluate((a) => window.__waInsp.overlay(a.kind, a.on), arg); return n; }
    else if (cmd === "measureFocus") {
      if (!current) return await toUi("setStatus", "Najpierw wybierz element.");
      await toUi("setStatus", "Mierzę wskaźnik fokusu…");
      const ref = current;
      const r = await measureFocus({ page, cdp });
      measured.set(ref, { ...(measured.get(ref) || {}), focus: r });
      await page.evaluate((x) => window.__waInsp.selectRef(x, false), ref).catch(() => {});
      await select(ref, "pomiar");
    }
    else if (cmd === "activation") {
      if (!current) return await toUi("setStatus", "Najpierw wybierz element.");
      const ref = current;
      await toUi("setStatus", "Testuję: Enter, Spacja, potem kliknięcie myszą…");
      const role = await page.evaluate((x) => window.__wa.inspectEl(x).role, ref).catch(() => "");
      const r = await testActivation({ page, context, ref, isButton: role !== "link" });
      measured.set(ref, { ...(measured.get(ref) || {}), activation: r });
      if (r.nav) await toUi("setStatus", `Element przeniósł na: ${r.nav} — wrócono na stronę, wybierz element ponownie.`);
      else { await page.evaluate((x) => window.__waInsp.selectRef(x, false), ref).catch(() => {}); await select(ref, "test aktywacji"); }
    }
    else if (cmd === "dialog") {
      if (!current) return await toUi("setStatus", "Najpierw wybierz element.");
      const ref = current;
      await toUi("setStatus", "Otwieram okno z klawiatury i sprawdzam: fokus, Tab, Esc, powrót fokusu…");
      const role = await page.evaluate((x) => window.__wa.inspectEl(x).role, ref).catch(() => "");
      const r = await testDialog({ page, ref, isButton: role !== "link" });
      measured.set(ref, { ...(measured.get(ref) || {}), dialog: r });
      await page.evaluate((x) => window.__waInsp.selectRef(x, false), ref).catch(() => {});
      await select(ref, "test okna");
    }
    else if (cmd === "widget") {
      if (!current) return await toUi("setStatus", "Najpierw wybierz element.");
      const ref = current;
      const d = await collect(ref, "widżet");
      const wref = d && d.ctx && d.ctx.widget ? d.ctx.widget.ref : null;
      const cands = await page.evaluate(() => window.__wa.widgetCandidates(100)).catch(() => []);
      const cand = cands.find((c) => c.ref === wref);
      const r = cand ? { ...cand, ...(await testWidgetKeys({ page, cand })) } : { error: "element nie należy do widocznego widżetu z co najmniej dwoma elementami" };
      measured.set(ref, { ...(measured.get(ref) || {}), widget: r });
      await page.evaluate((x) => window.__waInsp.selectRef(x, false), ref).catch(() => {});
      await select(ref, "test widżetu");
    }
    else if (cmd === "form") {
      if (!current) return await toUi("setStatus", "Najpierw wybierz element.");
      const ref = current;
      await toUi("setStatus", "Wysyłam formularz z błędami — sieć zablokowana, nic nie wychodzi ze strony…");
      const fref = await page.evaluate((x) => { const el = window.__wa.refEl2(x); const f = el && el.closest("form"); return f ? window.__wa.reg(f) : null; }, ref).catch(() => null);
      const cands = await page.evaluate(() => window.__wa.formCandidates(100)).catch(() => []);
      const cand = cands.find((c) => c.ref === fref);
      const r = cand ? { ...cand, ...(await testFormErrors({ page, cand })) } : { error: "formularz bez przycisku wysyłania, wyszukiwarka albo formularz płatności — pominięto" };
      measured.set(ref, { ...(measured.get(ref) || {}), form: r });
      await page.evaluate((x) => window.__waInsp.selectRef(x, false), ref).catch(() => {});
      await select(ref, "test formularza");
    }
    else if (cmd === "pointer") {
      if (!current) return await toUi("setStatus", "Najpierw wybierz element.");
      const ref = current;
      await toUi("setStatus", "Naciskam przycisk myszy, odsuwam kursor i puszczam…");
      const r = await testPointerCancel({ page, context, ref });
      measured.set(ref, { ...(measured.get(ref) || {}), pointer: r });
      if (r.nav) await toUi("setStatus", `Element przeniósł na: ${r.nav} — wrócono na stronę, wybierz element ponownie.`);
      else { await page.evaluate((x) => window.__waInsp.selectRef(x, false), ref).catch(() => {}); await select(ref, "test 2.5.2"); }
    }
    else if (cmd === "ocr") {
      const info = await ocrAvailable();
      if (!info.ok) { pageTests.ocr = { error: info.reason }; return await toUi("renderPageTests", pageTests); }
      await toUi("setStatus", "Rozpoznaję tekst w obrazach (OCR)…");
      let cands = await page.evaluate(() => window.__wa.ocrCandidates(30)).catch(() => []);
      if (arg === "element" && current) cands = cands.filter((c) => c.ref === current);
      const res = cands.length ? await ocrImages({ context, cands, langs: info.langs }) : [];
      if (arg === "element" && current) {
        measured.set(current, { ...(measured.get(current) || {}), ocr: res[0] || { error: "element nie jest obrazem ani tłem z obrazkiem (albo to logotyp)" } });
        await select(current, "OCR");
      } else { pageTests.ocr = { list: res }; await toUi("renderPageTests", pageTests); }
    }
    else if (cmd === "orientation") {
      await toUi("setStatus", "Wyświetlam stronę jak na telefonie: pionowo i poziomo…");
      await page.evaluate(() => window.__waInsp && window.__waInsp.mute(true)).catch(() => {});
      try {
        const vp = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
        pageTests.orientation = await orientationTest({ page, viewport: vp, ensureInjected: async () => {}, restoreViewport: headless });
      } finally { await page.evaluate(() => window.__waInsp && window.__waInsp.mute(false)).catch(() => {}); }
      await toUi("renderPageTests", pageTests);
    }
    else if (cmd === "order") {
      pageTests.order = await page.evaluate(() => window.__wa.orderScan(30)).catch(() => []);
      await toUi("renderPageTests", pageTests);
    }
    else if (cmd === "trap") {
      await toUi("setStatus", "Przechodzę stronę klawiszem Tab i szukam pułapek…");
      await page.evaluate(() => window.__waInsp && window.__waInsp.mute(true)).catch(() => {});
      try { pageTests.trap = await trapWalk(page); } finally { await page.evaluate(() => window.__waInsp && window.__waInsp.mute(false)).catch(() => {}); }
      await toUi("renderPageTests", pageTests);
    }
    else if (cmd === "audio") {
      pageTests.audio = await page.evaluate(() => window.__wa.audioScan()).catch(() => []);
      await toUi("renderPageTests", pageTests);
    }
    else if (cmd === "consistency") {
      await toUi("setStatus", "Otwieram podstrony z nawigacji i porównuję…");
      const sig = await page.evaluate(() => window.__wa.siteSignature()).catch(() => null);
      if (sig) {
        const inject = async (p) => { await p.evaluate(axeSource); await p.evaluate(pageLib); };
        const subs = await collectSubpages({ context, sig, inject, max: 3 });
        pageTests.consistency = subs.length ? compareConsistency(sig, subs) : { pages: [sig.url], none: "nie udało się otworzyć żadnej podstrony z nawigacji" };
      }
      await toUi("renderPageTests", pageTests);
    }
    else if (cmd === "measureTarget") {
      if (!current) return await toUi("setStatus", "Najpierw wybierz element.");
      const ref = current;
      const t = await page.evaluate((x) => window.__waInsp.targetInfo(x), ref);
      measured.set(ref, { ...(measured.get(ref) || {}), target: t });
      await select(ref, "pomiar");
    }
  } catch (e) { await toUi("setStatus", `Błąd: ${e.message.split("\n")[0]}`); }
});
page.on("framenavigated", (f) => {
  if (f !== page.mainFrame()) return;
  current = null; scan = null; measured.clear();
  for (const k of Object.keys(pageTests)) delete pageTests[k];
  toUi("pageChanged", f.url());
  // 1.4.2: po chwili sprawdź, czy strona sama odtwarza dźwięk — wpis w dzienniku
  setTimeout(async () => {
    const a = await page.evaluate(() => window.__wa && window.__wa.audioScan()).catch(() => []);
    if (a && a.length) { pageTests.audio = a; await toUi("renderPageTests", pageTests); for (const x of a) await toUi("logEvent", { type: "audio", t: Date.now(), text: `Dźwięk gra automatycznie: ${x.kind}${x.src ? " " + x.src : ""}`, label: x.control ? `sposób zatrzymania: ${x.control}` : "brak sposobu zatrzymania (1.4.2)", ref: x.ref }); }
  }, 4500);
});

await ui.goto(pathToFileURL(join(ENGINE_DIR, "lib", "inspector-ui.html")).href);
uiReady = true;
// Okna obok siebie: strona po lewej, inspektor po prawej
if (!headless) {
  try {
    const scr = await ui.evaluate(() => ({ w: window.screen.availWidth, h: window.screen.availHeight, x: window.screen.availLeft || 0, y: window.screen.availTop || 0 }));
    const uiW = Math.min(640, Math.round(scr.w * 0.38));
    const place = async (pg, bounds) => {
      const s2 = await context.newCDPSession(pg);
      const { windowId } = await s2.send("Browser.getWindowForTarget");
      await s2.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "normal" } }).catch(() => {});
      await s2.send("Browser.setWindowBounds", { windowId, bounds }).catch(() => {});
      await s2.detach().catch(() => {});
    };
    await place(page, { left: scr.x, top: scr.y, width: scr.w - uiW, height: scr.h });
    await place(ui, { left: scr.x + scr.w - uiW, top: scr.y, width: uiW, height: scr.h });
  } catch { /* menedżer okien nie pozwala — zostają domyślne */ }
}
await toUi("setLevel", `· WCAG 2.2 ${opts.level}${hasWave ? "" : " · bez WAVE"}`);
await toUi("setUrl", opts.url);

console.log(`Moduł dynamicznej oceny zgodności WCAG: ${opts.url}`);
try {
  await page.goto(opts.url, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForLoadState("load", { timeout: 15000 }).catch(() => {});
} catch (e) {
  console.error(`Nie udało się otworzyć strony: ${e.message.split("\n")[0]}`);
  if (headless) { await cleanup(); process.exit(1); }
}
if (opts.dismissConsent) {
  for (let t = 0; t < 10; t++) {
    const c = await page.evaluate(() => window.__wa.findConsent()).catch(() => null);
    if (c) { const h = await page.evaluateHandle(() => window.__wa.consentButton()); const el = h.asElement(); if (el) await el.click().catch(() => {}); break; }
    await page.waitForTimeout(500);
  }
}

// ---------------------------------------------------------------------------
// Tryb testowy (bez okien) — sprawdza cały przepływ i wypisuje wynik
// ---------------------------------------------------------------------------
if (opts.selftest) {
  const errs = [];
  ui.on("pageerror", (e) => errs.push(e.message));
  const ref = await page.evaluate((sel) => { const el = document.querySelector(sel); return el ? window.__wa.reg(el) : null; }, opts.selftest);
  if (!ref) { console.error(`Selftest: nie znaleziono ${opts.selftest}`); await cleanup(); process.exit(1); }
  const d = await select(ref, "test");
  const groups = await scanPage();
  await toUi("renderScan", groups);
  const d2 = await select(ref, "po skanie");
  // nowe funkcje: pomiary, nakładki, symulacje, dziennik
  const call = (cmd, arg) => ui.evaluate(([c, a]) => window.__ui(c, a), [cmd, arg]);
  await page.evaluate((r) => window.__waInsp.selectRef(r, true), ref);
  await call("measureFocus"); await call("measureTarget"); await call("activation");
  const m = measured.get(current) || {};
  // testy dynamiczne na przypadkach ze strony testowej (gdy są)
  const dyn = {};
  const pickRef = (sel) => page.evaluate((x) => { const el = document.querySelector(x); return el ? window.__wa.reg(el) : null; }, sel).catch(() => null);
  for (const [k, sel, cmd] of [["dialogBad", "#dlg-bad-open", "dialog"], ["dialogGood", "#dlg-good-open", "dialog"], ["widgetBad", "#tabs-bad [role=tab]", "widget"], ["widgetGood", "#tabs-good [role=tab]", "widget"], ["formBad", "#fb-tel", "form"], ["formGood", "#fg-mail", "form"], ["pointerBad", "#fav-down", "pointer"], ["pointerGood", "#more-ok", "pointer"]]) {
    const r = await pickRef(sel);
    if (!r) continue;
    await page.evaluate((x) => window.__waInsp.selectRef(x, true), r);
    await call(cmd);
    const v = (measured.get(r) || {})[cmd];
    dyn[k] = v ? (cmd === "dialog" ? v.problems : cmd === "widget" ? { arrows: v.arrows, multiStops: v.multiStops } : { verdict: v.verdict, blocked: v.blocked }) : null;
  }
  { const r = await pickRef('img[src="baner-promocja.svg"]'); if (r) { await page.evaluate((x) => window.__waInsp.selectRef(x, true), r); await call("ocr", "element"); const v = (measured.get(r) || {}).ocr; dyn.ocrElement = v ? { hasText: v.hasText, text: v.text, altCoverage: v.altCoverage } : null; } }
  await call("audio"); await call("trap"); await call("orientation"); await call("order"); await call("ocr", "page");
  dyn.orientation = pageTests.orientation ? pageTests.orientation.verdict : null;
  dyn.order = (pageTests.order || []).map((c) => `${c.how}: ${c.visual.join(" → ")}`);
  dyn.ocr = pageTests.ocr ? (pageTests.ocr.error || (pageTests.ocr.list || []).map((r) => `${r.src.split("/").pop()}: ${r.hasText ? r.text : "bez tekstu"}`)) : null;
  dyn.widthAfter = await page.evaluate(() => window.innerWidth);
  dyn.audio = (pageTests.audio || []).map((a) => `${a.kind} ${a.src} — ${a.control || "brak"}`);
  dyn.trap = pageTests.trap ? { trap: pageTests.trap.trap, how: pageTests.trap.how, steps: pageTests.trap.steps } : null;
  await page.evaluate((r) => window.__waInsp.selectRef(r, true), ref);
  const ov = { headings: await call("overlay", { kind: "headings", on: true }), landmarks: await call("overlay", { kind: "landmarks", on: true }), taborder: await call("overlay", { kind: "taborder", on: true }) };
  if (process.env.WCAG_INSPECT_SHOT) await page.screenshot({ path: process.env.WCAG_INSPECT_SHOT.replace(/\.png$/, "-strona.png") });
  for (const k of Object.keys(ov)) await call("overlay", { kind: k, on: false });
  await call("vision", "deuteranopia"); await call("media", { forcedColors: "active" }); await call("width", 320);
  const w320 = await page.evaluate(() => window.innerWidth);
  await call("vision", "none"); await call("media", { forcedColors: "none" }); await call("width", 0);
  await page.evaluate(async () => {
    const live = document.createElement("div"); live.setAttribute("aria-live", "polite"); document.body.append(live);
    await new Promise((r) => setTimeout(r, 1600));
    live.textContent = "Dodano do koszyka";
    const b = document.createElement("button"); b.textContent = "Tymczasowy"; b.setAttribute("aria-expanded", "false"); document.body.append(b);
    b.focus(); await new Promise((r) => setTimeout(r, 100));
    b.setAttribute("aria-expanded", "true"); await new Promise((r) => setTimeout(r, 100));
    b.remove();
  });
  await page.waitForTimeout(800);
  const d3 = await select(ref, "po pomiarach");
  await ui.evaluate(() => window.showTab("t-el", false));
  const uiCheck = await ui.evaluate(() => ({ sections: document.querySelectorAll("#element details, #element section").length, code: (document.querySelector("#element pre") || {}).textContent?.length || 0, scanItems: document.querySelectorAll("#scanlist li").length }));
  if (process.env.WCAG_INSPECT_SHOT) { await ui.setViewportSize({ width: 560, height: 1500 }); await ui.screenshot({ path: process.env.WCAG_INSPECT_SHOT, fullPage: false }); }
  await ui.addScriptTag({ content: axeSource });
  const uiA11y = await ui.evaluate(async () => (await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] } })).violations.map((v) => `${v.id} (${v.nodes.length})`));
  console.log(JSON.stringify({
    element: { tag: d.data.tag, role: d.data.role, name: d.data.name, speak: d.speak, outerLen: d.data.outerLen, selector: d.data.selector, xpath: d.data.xpath,
      tabbable: d.data.tabbable, contrast: d.data.contrast, idrefs: d.data.idrefs, listeners: d.listeners, handlers: d.data.handlers, ancestors: d.data.ancestors.length, children: d.data.childCount },
    axeLive: d.axe.map((i) => `${i.kind}:${i.id} (${i.where})`),
    scan: { groups: groups.length, byEngine: groups.reduce((a, g) => ({ ...a, [g.engine]: (a[g.engine] || 0) + 1 }), {}) },
    hitsAfterScan: (d2.hits || []).map((h) => `${h.engine}: ${h.title}`),
    focus: m.focus ? { visible: m.focus.visible, aaa: m.focus.aaa, changed: m.focus.changed, strong3: m.focus.strong3, required: m.focus.required, error: m.focus.error } : null,
    target: m.target, dyn, activation: m.activation ? { verdict: m.activation.verdict, enter: m.activation.enter, click: m.activation.click, hover: m.activation.hover } : null, overlays: ov, width320: w320, fixes: (d3.fixes || []).map((f) => f.title),
    log: logSeen.map((e) => `${e.type}: ${e.text || e.speak || e.attr + " " + e.from + "→" + e.to || e.label}`),
    ui: uiCheck, uiA11yViolations: uiA11y, uiJsErrors: errs,
  }, null, 2));
  await cleanup();
  process.exit(0);
}

console.log("Okno inspektora jest otwarte obok strony. Zamknij oba okna (lub Ctrl+C), żeby zakończyć.");
await new Promise((resolve) => {
  context.on("close", resolve);
  page.on("close", resolve);
  process.on("SIGINT", resolve);
});
await cleanup();
process.exit(0);
