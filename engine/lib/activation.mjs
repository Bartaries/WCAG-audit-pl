// Aktywacja klawiaturą: czy Enter (i Spacja dla przycisków) faktycznie coś robi — w porównaniu z kliknięciem myszą.
// Wspólne dla raportu (testy zachowania, sekcja 8) i modułu dynamicznego.
//
// Efekt = zmiana widocznego tekstu strony, aria-expanded/aria-pressed, widocznych okien, widoczności elementów z
// aria-controls, ruch fokusu, nawigacja albo nowe okno. Przed testem mierzymy „szum” (np. karuzela zmienia tekst
// sama) — wtedy sama zmiana tekstu nie wystarcza jako dowód.
//
// Dodatkowo (gdy klawiatura działa):
//  - 4.1.3: czy czytnik dowie się o zmianie (komunikat aria-live, zmiana stanu ARIA, przeniesienie fokusu, okno),
//  - 4.1.2: czy aria-expanded zgadza się z tym, co się stało (sterowany element pokazał się / ukrył).

const diff = (a, b, noisyText) => {
  const what = [];
  if (!b.connected) what.push("element zniknął (np. zamknięcie okna)");
  if (a.expanded !== b.expanded) what.push(`aria-expanded: ${a.expanded ?? "∅"} → ${b.expanded ?? "∅"}`);
  if (a.pressed !== b.pressed) what.push(`aria-pressed: ${a.pressed ?? "∅"} → ${b.pressed ?? "∅"}`);
  if (a.dialogs !== b.dialogs) what.push(b.dialogs > a.dialogs ? "otwarto okno dialogowe" : "zamknięto okno dialogowe");
  if (a.controls !== b.controls) what.push("zmieniła się widoczność elementu z aria-controls");
  if (a.active !== b.active && b.active) what.push("fokus przeniesiony");
  if (!noisyText && Math.abs(a.text - b.text) > 0) what.push(`zmiana treści (${b.text - a.text > 0 ? "+" : ""}${b.text - a.text} znaków)`);
  if (a.url.split("#")[0] !== b.url.split("#")[0]) what.push("przejście na inną stronę");
  else if (a.url !== b.url) what.push("zmiana adresu (#)");
  return what;
};

// Co usłyszy użytkownik czytnika po zmianie (A1) i czy aria-expanded mówi prawdę (A2)
function analyse(r, noisy) {
  if (!r || !r.a || !r.b || !r.what.length) return null;
  const { a, b, heard } = r;
  const expChanged = a.expanded !== b.expanded;
  const ctlChanged = a.controls !== b.controls;
  const textChanged = !noisy && a.text !== b.text;
  const live = (heard || []).filter((h) => h.type === "live");
  const focusMoved = a.active !== b.active && !!b.active;
  const signals = [];
  if (expChanged || a.pressed !== b.pressed) signals.push("zmiana stanu ARIA");
  if (live.length) signals.push(`komunikat: „${live[0].text}”`);
  if (focusMoved) signals.push("fokus przeniesiony");
  if (a.dialogs !== b.dialogs) signals.push("okno dialogowe");
  if (a.url !== b.url) signals.push("zmiana adresu");
  if (!b.connected) signals.push("element zniknął");
  const contentChanged = textChanged || ctlChanged;
  const out = { announced: !contentChanged || signals.length > 0, signals, live: live.map((l) => l.text), liveHidden: live.some((l) => l.hidden) };
  // A2: niespójny aria-expanded
  if (expChanged && a.controls && !ctlChanged && !textChanged && a.dialogs === b.dialogs) out.mismatch = `aria-expanded zmienił się (${a.expanded} → ${b.expanded}), ale element wskazany przez aria-controls nie pokazał się ani nie ukrył`;
  else if (a.expanded !== null && !expChanged && contentChanged && b.connected) out.mismatch = `treść się ${b.text >= a.text ? "pokazała" : "ukryła"}, ale aria-expanded zostało „${a.expanded}”`;
  return out;
}

export async function testActivation({ page, context, ref, compareClick = true, isButton = true, noiseDone = false }) {
  // tel:, mailto:, sms: — Enter otworzyłby program zewnętrzny (telefon, poczta); nie testujemy
  const proto = await page.evaluate((r) => { const el = window.__wa.refEl2(r); const m = el && /^(tel|mailto|sms|callto|skype|facetime)\s*:/i.exec(el.getAttribute("href") || ""); return m ? m[1].toLowerCase() : null; }, ref).catch(() => null);
  if (proto) return { verdict: "external", note: `link ${proto}: otwiera zewnętrzny program — testu nie uruchomiono` };
  const state = () => page.evaluate((r) => window.__wa.actState(r), ref);
  const popups = [];
  const onPage = (p) => popups.push(p);
  context.on("page", onPage);
  const res = { enter: null, space: null, click: null, nav: null };
  const dialogs0 = await page.evaluate(() => window.__wa.dialogList()).catch(() => []);
  try {
    await page.mouse.move(1, 1).catch(() => {});
    const focusOk = await page.evaluate((r) => window.__wa.actFocus(r), ref);
    if (!focusOk) { res.error = "nie da się ustawić fokusu na elemencie"; return res; }
    // szum tła — strona zmienia się sama? (najpierw zapamiętaj samozmieniające się elementy, potem sprawdź resztę)
    if (!noiseDone) await page.evaluate((ms) => window.__wa.noiseWatch(ms), 1200).catch(() => {});
    const n0 = await state(); await page.waitForTimeout(500); const n1 = await state();
    const noisy = n0.text !== n1.text;
    res.noisy = noisy;
    const press = async (key) => {
      await page.evaluate((r) => window.__wa.actFocus(r), ref);
      const a = await state();
      const pop0 = popups.length;
      await page.evaluate(() => window.__wa.announceStart()).catch(() => {});
      await page.keyboard.press(key);
      await page.waitForTimeout(700);
      const b = await state().catch(() => ({ ...a, connected: false, url: page.url() }));
      const heard = await page.evaluate(() => window.__wa.announceStop()).catch(() => []);
      const what = diff(a, b, noisy);
      if (popups.length > pop0) what.push("otwarto nowe okno/kartę");
      return { what, url: b.url, before: a.url, a, b, heard };
    };
    const back = async (r) => {
      if (r && r.url.split("#")[0] !== r.before.split("#")[0]) {
        res.nav = r.url;
        await page.goto(r.before, { waitUntil: "domcontentloaded" }).catch(() => {});
        await page.waitForTimeout(800);
        return true;
      }
      return false;
    };
    res.enter = await press("Enter");
    if (await back(res.enter)) return res;
    if (!res.enter.what.length && isButton) {
      res.space = await press("Space");
      if (await back(res.space)) return res;
    }
    const kbRes = res.enter.what.length ? res.enter : res.space && res.space.what.length ? res.space : null;
    if (kbRes) {
      res.sr = analyse(kbRes, noisy);
      if (kbRes.b.dialogs > kbRes.a.dialogs) res.opensDialog = true;
    }
    if (!kbRes && compareClick) {
      const pt = await page.evaluate((r) => window.__wa.actPoint(r), ref);
      if (pt && pt.covered) res.covered = pt.covered; // nie klikamy — trafilibyśmy w zasłaniający element (np. „Akceptuję” w banerze)
      else if (pt) {
        // najpierw samo najechanie — zmiany od :hover nie mogą być liczone jako efekt kliknięcia
        await page.mouse.move(1, 1);
        await page.waitForTimeout(300);
        const h0 = await state();
        await page.mouse.move(pt.x, pt.y, { steps: 3 });
        await page.waitForTimeout(500);
        const a = await state();
        const hover = diff(h0, a, noisy);
        if (hover.length) res.hover = hover;
        const pop0 = popups.length;
        await page.mouse.click(pt.x, pt.y);
        await page.waitForTimeout(700);
        const b = await state().catch(() => ({ ...a, connected: false, url: page.url() }));
        const what = diff(a, b, noisy);
        if (popups.length > pop0) what.push("otwarto nowe okno/kartę");
        res.click = { what, url: b.url, before: a.url };
        await page.mouse.move(1, 1).catch(() => {});
        // efekt znika po odsunięciu kursora → to było najechanie (:hover), nie kliknięcie
        if (what.length && what.every((w) => w.startsWith("zmiana treści")) && b.url === a.url) {
          await page.waitForTimeout(400);
          const c = await state().catch(() => null);
          if (c && !diff(a, c, noisy).length) { res.hover = [...(res.hover || []), ...what]; res.click.what = []; }
        }
        await back(res.click);
      }
    }
    // sprzątanie: zamknij to, co się otworzyło (Esc, a gdy nie działa — przycisk „Zamknij”), zamknij nowe karty
    await page.keyboard.press("Escape").catch(() => {});
    await closeNewDialogs(page, dialogs0);
  } finally {
    context.off("page", onPage);
    for (const p of popups) await p.close().catch(() => {});
  }
  // surowe stany nie są potrzebne dalej (raport, UI)
  for (const k of ["enter", "space"]) if (res[k]) { delete res[k].a; delete res[k].b; delete res[k].heard; }
  const kb = (res.enter && res.enter.what.length) || (res.space && res.space.what.length);
  res.verdict = kb ? "ok" : res.click && res.click.what.length ? "mouse-only" : res.hover ? "hover-only" : res.covered ? "covered" : res.click ? "nothing" : "unknown";
  return res;
}

// Okna otwarte w trakcie testu, których Esc nie zamknął — zamknij, żeby kolejne testy nie trafiały w zasłoniętą stronę
export async function closeNewDialogs(page, before) {
  await page.waitForTimeout(250);
  const now = await page.evaluate(() => window.__wa.dialogList()).catch(() => []);
  const extra = now.filter((x) => !before.includes(x));
  for (const d of extra) await page.evaluate((r) => window.__wa.dialogClose(r), d).catch(() => {});
  if (extra.length) await page.waitForTimeout(300);
}

// 2.5.2 — rezygnacja ze wskazania: naciśnięcie przycisku myszy na elemencie, zjechanie kursorem daleko i puszczenie.
// Poprawnie: nic się nie dzieje (akcja dopiero po puszczeniu na tym samym elemencie — zwykłe „click”).
// Błąd: akcja wykonała się już przy naciśnięciu (mousedown/pointerdown) albo przy puszczeniu poza elementem.
export async function testPointerCancel({ page, context, ref, noiseDone = false }) {
  const proto = await page.evaluate((r) => { const el = window.__wa.refEl2(r); return !!(el && /^(tel|mailto|sms|callto|skype|facetime)\s*:/i.test(el.getAttribute("href") || "")); }, ref).catch(() => false);
  if (proto) return { verdict: "external" };
  const state = () => page.evaluate((r) => window.__wa.actState(r), ref);
  const popups = [];
  const onPage = (p) => popups.push(p);
  context.on("page", onPage);
  const dialogs0 = await page.evaluate(() => window.__wa.dialogList()).catch(() => []);
  const res = {};
  try {
    if (!noiseDone) await page.evaluate((ms) => window.__wa.noiseWatch(ms), 1200).catch(() => {});
    const pt = await page.evaluate((r) => window.__wa.actPoint(r), ref);
    if (!pt) return { verdict: "unknown", error: "element niewidoczny" };
    if (pt.covered) return { verdict: "covered", covered: pt.covered };
    const vp = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }));
    // punkt puszczenia: najdalszy róg okna
    const far = [[5, 5], [vp.w - 5, 5], [5, vp.h - 5], [vp.w - 5, vp.h - 5]].map(([x, y]) => ({ x, y, d: (x - pt.x) ** 2 + (y - pt.y) ** 2 })).sort((a, b) => b.d - a.d)[0];
    await page.mouse.move(far.x, far.y);
    await page.waitForTimeout(300);
    const a = await state();
    const urlA = page.url(), pop0 = popups.length;
    await page.mouse.move(pt.x, pt.y, { steps: 2 });
    await page.mouse.down();
    await page.waitForTimeout(250);
    const mid = await state().catch(() => ({ ...a, connected: false, url: page.url() }));
    await page.mouse.move(far.x, far.y, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(700);
    const b = await state().catch(() => ({ ...a, connected: false, url: page.url() }));
    const clean = (w) => w.filter((x) => x !== "fokus przeniesiony"); // naciśnięcie zwykle ustawia fokus — to nie jest akcja
    res.atDown = clean(diff(a, mid, false));
    res.after = clean(diff(a, b, false));
    if (popups.length > pop0) res.after.push("otwarto nowe okno/kartę");
    // treść zmieniająca się sama (licznik, karuzela) jest wyłączona w actState przez noiseWatch
    if (page.url().split("#")[0] !== urlA.split("#")[0]) {
      res.nav = page.url();
      await page.goto(urlA, { waitUntil: "domcontentloaded" }).catch(() => {});
      await page.waitForTimeout(800);
    } else {
      await page.keyboard.press("Escape").catch(() => {});
      await closeNewDialogs(page, dialogs0);
    }
  } finally {
    context.off("page", onPage);
    for (const p of popups) await p.close().catch(() => {});
  }
  res.verdict = res.atDown && res.atDown.length ? "down" : res.after && res.after.length ? "up-outside" : "ok";
  return res;
}
