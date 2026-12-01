// C8 — pułapka klawiatury (2.1.2): gdy Tab krąży w małym zbiorze elementów albo utknął w ramce,
// próbujemy wyjść: Esc + Tab, potem Shift+Tab. Wynik: jak udało się wyjść albo że się nie da.
const activeRef = (page) => page.evaluate(() => window.__wa.activeRef()).catch(() => null);

export async function escapeProbe(page, cycleRefs, { frame = false } = {}) {
  const inCycle = async () => {
    if (frame) return page.evaluate(() => { const a = document.activeElement; return !!(a && (a.tagName === "IFRAME" || a.tagName === "FRAME")); }).catch(() => true);
    const r = await activeRef(page);
    return !r || cycleRefs.includes(r);
  };
  const n = Math.min((cycleRefs.length || 3) + 3, 40);
  // 1) Tab dalej (np. dłuższa ramka) — czy w ogóle wychodzi do przodu
  for (let i = 0; i < n; i++) { await page.keyboard.press("Tab"); if (!(await inCycle())) return { escaped: true, how: "Tab (po kolejnych naciśnięciach)" }; }
  // 2) Esc, potem Tab
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  await page.keyboard.press("Tab");
  if (!(await inCycle())) return { escaped: true, how: "Esc, potem Tab" };
  // 3) Shift+Tab
  for (let i = 0; i < n; i++) { await page.keyboard.press("Shift+Tab"); if (!(await inCycle())) return { escaped: true, how: "Shift+Tab (do tyłu)" }; }
  return { escaped: false, how: null };
}

// Lekkie przejście Tabem (moduł dynamiczny): bez zrzutów i drzewa dostępności; wykrywa cykl i sprawdza wyjście
export async function trapWalk(page, maxTabs = 300) {
  // start od początku strony (jak w symulacji czytnika): tymczasowy element na górze dokumentu
  await page.evaluate(() => window.__wa.focusStart()).catch(() => {});
  const seen = [];
  let frameRun = 0;
  for (let i = 0; i < maxTabs; i++) {
    await page.keyboard.press("Tab");
    if (i === 0) await page.evaluate(() => window.__wa.focusStartRemove()).catch(() => {});
    const st = await page.evaluate(() => { const a = document.activeElement; return { frame: !!(a && (a.tagName === "IFRAME" || a.tagName === "FRAME")), ref: window.__wa.activeRef() }; }).catch(() => null);
    if (!st) return { steps: seen.length, result: "strona zmieniła się w trakcie" };
    if (st.frame) { if (++frameRun > 60) { const p = await escapeProbe(page, [], { frame: true }); return { steps: seen.length, trap: !p.escaped, frame: true, how: p.how }; } continue; }
    frameRun = 0;
    if (!st.ref) { if (seen.length) return { steps: seen.length, result: "pełny przebieg — fokus opuścił stronę" }; continue; }
    const k = seen.indexOf(st.ref);
    if (k === 0) return { steps: seen.length, result: "pełny przebieg — fokus wrócił na początek" };
    if (k > 0) {
      const cycle = seen.slice(k);
      const p = await escapeProbe(page, cycle);
      const desc = await page.evaluate((r) => { const el = window.__wa.refEl2(r); return el ? window.__wa.describeEl(el) : null; }, st.ref).catch(() => null);
      return { steps: seen.length, trap: !p.escaped, how: p.how, cycle: cycle.length, at: desc };
    }
    seen.push(st.ref);
  }
  return { steps: seen.length, result: `przerwano po ${maxTabs} naciśnięciach Tab` };
}
