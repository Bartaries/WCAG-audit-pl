// Testy wizualne: widoczność fokusu (2.4.7), przepływ treści przy 320/640 px (1.4.10, 1.4.4), odstępy tekstu (1.4.12),
// kontrast pól formularzy (1.4.11), treść po najechaniu (1.4.13).
import { join } from "node:path";
import { PNG } from "pngjs";
import { plural } from "./wcag.mjs";

// ---------------- 2.4.7: porównanie pikseli elementu z fokusem i bez ----------------
// Role, dla których porównujemy: kontrolki obsługiwane klawiaturą. Pola tekstowe pomijamy — kursor tekstowy jest
// wystarczającym wskaźnikiem fokusu (Understanding 1.4.11, rys. 33; 2.4.7 „insertion point”), a zrzuty robimy z ukrytym kursorem.
const OPERABLE = new Set(["link", "button", "checkbox", "radio", "switch", "tab", "menuitem", "menuitemcheckbox", "menuitemradio", "option",
  "combobox", "listbox", "slider", "spinbutton", "treeitem", "PopUpButton", "ToggleButton", "DisclosureTriangle", "gridcell"]);
export function focusComparable(step) {
  if (!step || !step.ax || step.axIgnored || step.invisible || step.offscreen || step.isFrame) return false;
  if (step.obscured && step.obscured.full) return false; // całkowicie zasłonięty — zgłasza to test 2.4.11, zrzut pokazałby zasłonę
  if (!OPERABLE.has(step.ax.role)) return false;
  if (step.ax.role === "combobox" && step.tag === "input") return false; // pole tekstowe z podpowiedziami
  return true;
}
export async function focusClip(page, ref, pad = 8) {
  const r = await page.evaluate((x) => window.__wa.rectOfRef(x), ref).catch(() => null);
  const vp = page.viewportSize() || { width: 1280, height: 800 };
  if (!r || r.w < 2 || r.h < 2 || r.y + r.h < 0 || r.y > vp.height) return null;
  const x = Math.max(0, Math.floor(r.x - pad)), y = Math.max(0, Math.floor(r.y - pad));
  const w = Math.min(vp.width - x, Math.ceil(r.w + 2 * pad), 1000), h = Math.min(vp.height - y, Math.ceil(r.h + 2 * pad), 500);
  if (w < 4 || h < 4) return null;
  try {
    const buf = await page.screenshot({ clip: { x, y, width: w, height: h }, type: "png", animations: "disabled", caret: "hide", timeout: 5000 });
    return { buf, w, h, x, y };
  } catch { return null; }
}
// mask: prostokąt (współrzędne okna) do pominięcia — element, który w chwili zrzutu B ma fokus (np. sąsiedni link)
export function pngDiff(a, b, mask = null) {
  if (!a || !b) return null;
  const A = PNG.sync.read(a.buf), B = PNG.sync.read(b.buf);
  if (A.width !== B.width || A.height !== B.height) return null;
  let strong = 0, faint = 0;
  const boxes = mask ? (mask.frags && mask.frags.length ? mask.frags : [mask]) : [];
  const m = boxes.map((q) => ({ x1: q.x - 4 - b.x, y1: q.y - 4 - b.y, x2: q.x + q.w + 4 - b.x, y2: q.y + q.h + 4 - b.y }));
  for (let i = 0; i < A.data.length; i += 4) {
    if (m.length) { const p = i / 4, px = p % A.width, py = Math.floor(p / A.width); if (m.some((q) => px >= q.x1 && px <= q.x2 && py >= q.y1 && py <= q.y2)) continue; }
    const d = Math.max(Math.abs(A.data[i] - B.data[i]), Math.abs(A.data[i + 1] - B.data[i + 1]), Math.abs(A.data[i + 2] - B.data[i + 2]));
    if (d > 40) strong++; else if (d > 8) faint++;
  }
  return { strong, faint, px: A.width * A.height };
}
// Zrzut „z fokusem | bez fokusu” obok siebie (dowód w raporcie)
export function sideBySide(a, b) {
  const A = PNG.sync.read(a.buf), B = PNG.sync.read(b.buf);
  const gap = 16, head = 0;
  const out = new PNG({ width: A.width + B.width + gap, height: Math.max(A.height, B.height) + head });
  out.data.fill(255);
  PNG.bitblt(A, out, 0, 0, A.width, A.height, 0, head);
  PNG.bitblt(B, out, 0, 0, B.width, B.height, A.width + gap, head);
  return PNG.sync.write(out);
}
// Ocena: brak zmiany → brak wskaźnika (F78); tylko słaba zmiana → wskaźnik słabo widoczny
export function focusVerdict(d) {
  if (!d) return null;
  if (d.strong >= 12) return "visible";
  if (d.strong + d.faint >= 12) return "faint";
  return "none";
}

// ---------------- 1.4.10 / 1.4.4: szerokość 320 px (= 400% powiększenia) i 640 px (= 200%) ----------------
export async function reflowTests(env) {
  const { page, shotsDir, shotsDirName, viewport, ensureInjected } = env;
  const out = [];
  for (const [width, sc, zoom] of [[320, "1.4.10", "400%"], [640, "1.4.4", "200%"]]) {
    await page.setViewportSize({ width, height: viewport.height });
    await page.waitForTimeout(1200);
    await page.evaluate(() => window.scrollTo(0, 0));
    await ensureInjected();
    const r = await page.evaluate(() => window.__wa.reflowScan()).catch((e) => ({ error: e.message }));
    if (!r || r.error) { out.push({ width, sc, zoom, error: r && r.error }); continue; }
    let shot = null;
    if (shotsDir && (r.hScroll || r.clipped.length)) {
      const marks = [...r.offenders.slice(0, 6).map((o, i) => ({ ref: o.ref, label: `${i + 1}`, color: "#b00020" })), ...r.clipped.slice(0, 4).map((c) => ({ ref: c.ref, label: "ucięte", color: "#8a5a00" }))];
      try {
        await page.evaluate((m) => window.__wa.markAll(m), marks);
        const file = `widok-${width}px.jpg`;
        await page.screenshot({ path: join(shotsDir, file), type: "jpeg", quality: 70, fullPage: false, animations: "disabled" });
        shot = `${shotsDirName}/${file}`;
      } catch { /* trudno */ }
      await page.evaluate(() => window.__wa.shotClear()).catch(() => {});
    }
    out.push({ width, sc, zoom, ...r, shot });
  }
  await page.setViewportSize(viewport);
  await page.waitForTimeout(800);
  await page.evaluate(() => window.scrollTo(0, 0));
  return out;
}

// ---------------- 1.3.4: orientacja — telefon pionowo i poziomo ----------------
export async function orientationTest(env) {
  const { page, shotsDir, shotsDirName, viewport, ensureInjected, restoreViewport = true } = env;
  const cdp = await page.context().newCDPSession(page);
  const res = {};
  try {
    for (const [key, w, h, type, angle] of [["pionowo", 390, 844, "portraitPrimary", 0], ["poziomo", 844, 390, "landscapePrimary", 90]]) {
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: true, screenOrientation: { type, angle } });
      await page.waitForTimeout(1200);
      await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
      await ensureInjected();
      res[key] = await page.evaluate(() => window.__wa.orientationState()).catch((e) => ({ error: e.message }));
      if (shotsDir) {
        const file = `orientacja-${key}.jpg`;
        try { await page.screenshot({ path: join(shotsDir, file), type: "jpeg", quality: 70, animations: "disabled" }); res[key].shot = `${shotsDirName}/${file}`; } catch { /* trudno */ }
      }
    }
  } finally {
    await cdp.send("Emulation.clearDeviceMetricsOverride").catch(() => {});
    await cdp.detach().catch(() => {});
    // Playwright mógłby uznać rozmiar za niezmieniony — ustaw inny, potem właściwy (w oknie modułu: rozmiar okna)
    if (restoreViewport) {
      await page.setViewportSize({ width: viewport.width - 1, height: viewport.height });
      await page.setViewportSize(viewport);
    }
    await page.waitForTimeout(800);
    await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
  }
  const P = res.pionowo || {}, L = res.poziomo || {};
  // zablokowane = komunikat „obróć urządzenie”, obrót strony o 90° albo zniknęła większość treści / kontrolek
  const blocked = (a, b) => !!(a.message && !b.message) || !!a.rotated || (b.text > 200 && a.text < b.text * 0.3) || (b.interactive >= 5 && a.interactive < b.interactive * 0.3);
  res.verdict = P.error || L.error ? "error" : blocked(P, L) ? "blocked-portrait" : blocked(L, P) ? "blocked-landscape" : "ok";
  return res;
}

export function orientationFindings(o) {
  if (!o || !o.verdict || o.verdict === "ok" || o.verdict === "error") return [];
  const bad = o.verdict === "blocked-portrait" ? "pionowo" : "poziomo", good = bad === "pionowo" ? "poziomo" : "pionowo";
  const B = o[bad] || {}, G = o[good] || {};
  const reason = B.message ? `komunikat: „${B.message}”` : B.rotated ? "strona obrócona o 90°" : `widać ${B.text} znaków tekstu i ${B.interactive} kontrolek zamiast ${G.text} i ${G.interactive}`;
  return [{
    source: "own", id: "orientation-locked", kind: "error", severity: "serious",
    title: `Strona nie działa w orientacji ${bad === "pionowo" ? "pionowej" : "poziomej"}`, sc: ["1.3.4"],
    what: `Skaner wyświetlił stronę jak na telefonie: pionowo (390 × 844 px) i poziomo (844 × 390 px). W układzie ${bad === "pionowo" ? "pionowym" : "poziomym"}: ${reason}.`,
    why: "Osoby, które mają telefon lub tablet zamocowany na stałe (np. na wózku), nie mogą go obrócić — strona musi działać w obu orientacjach.",
    fix: "Usuń komunikat „obróć urządzenie” i style ukrywające treść w jednej orientacji (@media (orientation: …)). Zablokowanie orientacji jest dopuszczalne tylko, gdy jest niezbędne (np. czek bankowy, pianino).",
    table: { head: ["Orientacja", "Tekst (znaki)", "Kontrolki", "Komunikat / obrót"], rows: [["pionowo", String(o.pionowo.text), String(o.pionowo.interactive), o.pionowo.message || (o.pionowo.rotated ? "obrót o 90°" : "—")], ["poziomo", String(o.poziomo.text), String(o.poziomo.interactive), o.poziomo.message || (o.poziomo.rotated ? "obrót o 90°" : "—")]] },
    occurrences: [],
  }];
}

// ---------------- 1.4.12: odstępy tekstu ----------------
export async function textSpacingTest(env) {
  const { page, shotsDir, shotsDirName } = env;
  await page.evaluate(() => { window.scrollTo(0, 0); window.__wa.spacingApply(); });
  await page.waitForTimeout(600);
  const items = await page.evaluate(() => window.__wa.spacingScan()).catch(() => []);
  let shot = null;
  if (shotsDir && items.length) {
    const prep = await page.evaluate((ref) => window.__wa.shotPrep(ref, "1.4.12", 50), items[0].ref).catch(() => null);
    if (prep && prep.clip) {
      try { await page.screenshot({ path: join(shotsDir, "odstepy-tekstu.jpg"), clip: prep.clip, type: "jpeg", quality: 72 }); shot = `${shotsDirName}/odstepy-tekstu.jpg`; } catch { /* trudno */ }
    }
    await page.evaluate(() => window.__wa.shotClear()).catch(() => {});
  }
  await page.evaluate(() => { window.__wa.spacingRemove(); window.scrollTo(0, 0); });
  if (items.length && shot) items[0].shot = shot;
  return items;
}

// ---------------- 1.4.13: dymki po najechaniu ----------------
export async function hoverTests(env) {
  const { page } = env;
  const cands = await page.evaluate(() => window.__wa.hoverCandidates()).catch(() => []);
  const out = [];
  for (const c of cands.slice(0, 6)) {
    try {
      await page.mouse.move(1, 1);
      await page.waitForTimeout(150);
      const box = await page.evaluate((ref) => { const el = window.__wa.refEl(ref); if (!el) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, c.trig);
      if (!box) continue;
      await page.mouse.move(box.x, box.y);
      await page.waitForTimeout(500);
      const shown = await page.evaluate((ref) => window.__wa.tipVisible(ref), c.tip);
      if (!shown || !shown.vis) continue; // nie pojawia się po najechaniu — nie testujemy
      const res = { ...c, dismissible: null, hoverable: null };
      // da się zamknąć bez ruszania myszą (Esc)?
      await page.keyboard.press("Escape");
      await page.waitForTimeout(250);
      res.dismissible = !(await page.evaluate((ref) => window.__wa.tipVisible(ref), c.tip)).vis;
      // da się najechać na dymek, a on nie znika?
      await page.mouse.move(1, 1); await page.waitForTimeout(200);
      await page.mouse.move(box.x, box.y); await page.waitForTimeout(500);
      const again = await page.evaluate((ref) => window.__wa.tipVisible(ref), c.tip);
      if (again && again.vis) {
        await page.mouse.move(again.x, again.y, { steps: 5 });
        await page.waitForTimeout(400);
        res.hoverable = (await page.evaluate((ref) => window.__wa.tipVisible(ref), c.tip)).vis;
      }
      out.push(res);
    } catch { /* element zniknął */ }
  }
  await page.mouse.move(1, 1).catch(() => {});
  return out;
}

// ---------------- Wnioski (sekcja 9) ----------------
export function visualFindings(v) {
  const F = [];
  const sec = (f) => F.push({ source: "own", section9: true, ...f });
  const none = (v.focus || []).filter((x) => x.verdict === "none");
  const faint = (v.focus || []).filter((x) => x.verdict === "faint");
  const row = (x) => [String(x.k), x.text, `${x.diff.strong} px wyraźnej zmiany, ${x.diff.faint} px słabej`];
  if (none.length) sec({
    id: "focus-not-visible", kind: "error", severity: "serious",
    title: `Brak widocznego wskaźnika fokusu — ${none.length}×`, sc: ["2.4.7"],
    what: "Element obsługiwany klawiaturą wygląda tak samo z fokusem i bez niego — porównano piksele obu stanów przy prawdziwym przejściu klawiszem Tab (zrzuty z ukrytym kursorem tekstowym; pola tekstowe pominięte, bo kursor jest wskaźnikiem fokusu). Udokumentowany błąd F78.",
    why: "Osoba korzystająca z klawiatury nie widzi, gdzie jest — naciśnięcie Enter uruchomi „coś” w nieznanym miejscu.",
    fix: "Nie usuwaj obrysu (outline: none) bez zastępstwa. Dodaj np. :focus-visible { outline: 2px solid currentColor; outline-offset: 2px; } z kontrastem co najmniej 3:1.",
    table: { head: ["Nr Tab", "Element", "Różnica pikseli"], rows: none.map(row) },
    occurrences: none.map((x) => ({ ...x.step, note: `Tab nr ${x.k}: ${x.text}`, shot: x.shot, shotLabel: x.shot ? "z fokusem | bez fokusu" : undefined })),
  });
  if (faint.length) sec({
    id: "focus-faint", kind: "warning", severity: "moderate",
    title: `Wskaźnik fokusu słabo widoczny — ${faint.length}×`, sc: ["2.4.7", "2.4.13"],
    what: "Z fokusem element zmienia się tylko nieznacznie (np. lekka zmiana odcienia tła).",
    why: "TO ZALEŻY: 2.4.7 (AA) wymaga, by fokus był widoczny; subtelna zmiana koloru łatwo umyka, a na poziomie AAA (2.4.13) wskaźnik musi mieć kontrast 3:1 i odpowiedni rozmiar. Oceń zrzuty.",
    fix: "Dodaj wyraźny obrys :focus-visible (np. 2px, kontrast ≥ 3:1).",
    table: { head: ["Nr Tab", "Element", "Różnica pikseli"], rows: faint.map(row) },
    occurrences: faint.map((x) => ({ ...x.step, note: `Tab nr ${x.k}: ${x.text}`, shot: x.shot, shotLabel: x.shot ? "z fokusem | bez fokusu" : undefined })),
  });
  for (const r of v.reflow || []) {
    if (r.error) continue;
    const bad = r.offenders.filter((o) => !o.twoD);
    if (r.hScroll && bad.length) sec({
      id: r.width === 320 ? "reflow-320" : "resize-200", kind: "error", severity: "serious",
      title: `Przy ${r.width} px (powiększenie ${r.zoom}) strona przewija się w poziomie — ${bad.length} ${plural(bad.length, "element wystaje", "elementy wystają", "elementów wystaje")}`, sc: [r.sc],
      what: `Okno ma ${r.vw} px szerokości, a strona ${r.docW} px. Elementy poniżej wystają poza okno i nie są w przewijanym kontenerze.${r.width === 320 ? " 320 px to szerokość odpowiadająca powiększeniu 400% na ekranie 1280 px." : " 640 px to odpowiednik powiększenia 200%."}`,
      why: "Osoby słabowidzące powiększają stronę — przy przewijaniu w dwóch kierunkach gubią się w tekście i tracą treść z prawej strony.",
      fix: "Używaj szerokości względnych (max-width: 100%), łam długie słowa i adresy (overflow-wrap: anywhere), tabele i szerokie treści umieść w kontenerze z overflow-x: auto.",
      table: { head: ["Element", "Szerokość", "Prawa krawędź", "Przyczyna"], rows: bad.map((o) => [o.text || o.selector, `${o.w}px`, `${o.right}px`, o.textOverflow ? "tekst (np. długie słowo) nie mieści się w polu" : "element szerszy niż okno"]) },
      occurrences: bad.slice(0, 1).map((o, i) => ({ ...o, note: o.text, shot: i === 0 ? r.shot : undefined, shotLabel: `widok ${r.width} px` })).concat(bad.slice(1)),
    });
    const twoD = r.offenders.filter((o) => o.twoD);
    if (r.hScroll && !bad.length && twoD.length) sec({
      id: `reflow-${r.width}-2d`, kind: "warning", severity: "minor",
      title: `Przy ${r.width} px wystaje tylko treść dwuwymiarowa (tabela, obraz, mapa) — ${twoD.length}×`, sc: [r.sc],
      what: "Przewijanie w poziomie wynika z treści, która z natury wymaga dwóch wymiarów.",
      why: "TO ZALEŻY: 1.4.10 dopuszcza przewijanie w dwóch kierunkach dla tabel, map, diagramów — ale nie dla całej strony. Lepiej umieścić je w kontenerze z overflow-x: auto.",
      fix: "Owiń tabelę/obraz w element z overflow-x: auto.",
      table: { head: ["Element", "Szerokość"], rows: twoD.map((o) => [o.text || o.selector, `${o.w}px`]) },
      occurrences: twoD,
    });
    const cut = r.clipped.filter((c) => !c.ellipsis);
    if (cut.length) sec({
      id: `clipped-${r.width}`, kind: "warning", severity: "moderate",
      title: `Przy ${r.width} px tekst jest ucinany — ${cut.length}×`, sc: [r.sc],
      what: "Element z overflow: hidden nie mieści tekstu — część treści jest niewidoczna.",
      why: "TO ZALEŻY: jeśli ucięta treść nie jest dostępna inaczej, to utrata informacji przy powiększeniu (F69, F102).",
      fix: "Pozwól tekstowi się zawijać (white-space: normal, height: auto) zamiast ucinać.",
      table: { head: ["Tekst", "Ucięte"], rows: cut.map((c) => [c.text, `${c.cut}px`]) },
      occurrences: cut,
    });
  }
  if ((v.spacing || []).length) sec({
    id: "text-spacing-clipped", kind: "warning", severity: "serious",
    title: `Po zwiększeniu odstępów tekst jest ucinany — ${v.spacing.length}×`, sc: ["1.4.12"],
    what: "Wstrzyknięto odstępy z WCAG (interlinia 1,5; odstęp liter 0,12 em; słów 0,16 em; akapitów 2 em). Te elementy zaczęły ucinać tekst (wcześniej mieściły go). Udokumentowany błąd F104.",
    why: "TO ZALEŻY: osoby z dysleksją i słabowidzące stosują własne odstępy (rozszerzenia, style użytkownika). Jeśli ucięty tekst to treść, a nie dekoracja — to błąd 1.4.12.",
    fix: "Nie ustawiaj stałej wysokości kontenerów z tekstem (height → min-height), nie ucinaj overflow: hidden.",
    table: { head: ["Tekst", "Ucięte"], rows: v.spacing.map((c) => [c.text, `${c.cut}px`]) },
    occurrences: v.spacing,
  });
  if ((v.contrast || []).length) sec({
    id: "control-boundary-contrast", kind: "warning", severity: "moderate",
    title: `Pole formularza słabo odróżnia się od tła — ${v.contrast.length}×`, sc: ["1.4.11"],
    what: "Ani obramowanie, ani tło pola nie ma kontrastu 3:1 z tłem strony.",
    why: "TO ZALEŻY: 1.4.11 wymaga 3:1 dla elementów potrzebnych do rozpoznania kontrolki. Jeśli pole wyróżnia coś innego (np. widoczna etykieta i tekst w środku) — może przejść; osoby słabowidzące mogą jednak nie zauważyć, gdzie kliknąć.",
    fix: "Daj polu obramowanie o kontraście ≥ 3:1 z tłem (np. #767676 na białym).",
    table: { head: ["Pole", "Najlepszy kontrast", "Czym"], rows: v.contrast.map((c) => [c.name, `${c.ratio}:1`, c.how]) },
    occurrences: v.contrast,
  });
  const hov = (v.hover || []).filter((h) => h.dismissible === false || h.hoverable === false);
  if (hov.length) sec({
    id: "hover-content", kind: "error", severity: "serious",
    title: `Dymek pokazywany po najechaniu nie spełnia 1.4.13 — ${hov.length}×`, sc: ["1.4.13"],
    what: "Treść pokazana po najechaniu myszą: nie znika po Esc (bez ruszania myszą) albo znika, gdy przesunąć na nią kursor. Udokumentowane błędy F95 i F114.",
    why: "Osoby z lupą ekranową muszą przesunąć kursor na dymek, żeby go przeczytać; inni muszą móc go zamknąć, gdy zasłania treść.",
    fix: "Zamykaj dymek klawiszem Esc i nie chowaj go, gdy kursor jest nad nim (np. wspólny kontener dla wyzwalacza i dymka).",
    table: { head: ["Element", "Esc zamyka", "Można najechać"], rows: hov.map((h) => [h.name, h.dismissible ? "tak" : "**nie**", h.hoverable === null ? "—" : h.hoverable ? "tak" : "**nie**"]) },
    occurrences: hov,
  });
  if (v.onFocus && v.onFocus.length) sec({
    id: "change-on-focus", kind: "error", severity: "serious",
    title: `Sam fokus zmienia kontekst (nowa strona lub okno) — ${v.onFocus.length}×`, sc: ["3.2.1"],
    what: "Przejście klawiszem Tab na element spowodowało przejście na inną stronę lub otwarcie okna, bez naciśnięcia Enter.",
    why: "Użytkownik klawiatury i czytnika traci miejsce na stronie tylko dlatego, że „przechodził obok”.",
    fix: "Zmieniaj kontekst dopiero po aktywacji (Enter/kliknięcie), nie w obsłudze focus.",
    table: { head: ["Nr Tab", "Co się stało"], rows: v.onFocus.map((x) => [String(x.k), x.what]) },
    occurrences: [],
  });
  return F;
}
