// ---------------------------------------------------------------------------
// Testy po przejściu Tabem: link pomijający (2.4.1) i skróty jednoklawiszowe (2.1.4, na końcu — mogą zmienić stronę)
// ---------------------------------------------------------------------------
export async function skipLinkTests(env) {
  const { page, quality, settle, ensureInjected } = env;
  const out = [];
  const list = ((quality && quality.skipLinks) || []).slice(0, 3);
  for (const s of list) {
    const res = { name: s.name, role: s.role, href: s.href, selector: s.selector, shadow: s.shadow, snippet: s.snippet, ref: s.ref };
    try {
      await page.keyboard.press("Escape").catch(() => {});
      const focused = await page.evaluate((ref) => {
        window.scrollTo(0, 0);
        const a = document.activeElement; if (a && a.blur) a.blur();
        const el = window.__wa.refEl(ref);
        if (!el) return false;
        el.focus();
        return (el.getRootNode().activeElement || document.activeElement) === el;
      }, s.ref);
      if (!focused) { res.verdict = "unreachable"; out.push(res); continue; }
      const before = page.url();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(450);
      if (page.url().split("#")[0] !== before.split("#")[0]) {
        res.verdict = "navigated"; res.to = page.url(); out.push(res);
        await page.goto(before, { waitUntil: "domcontentloaded" }).catch(() => {});
        await settle(4000); await ensureInjected();
        break; // po powrocie numery elementów (ref) są nieaktualne — kolejnych linków nie testujemy
      }
      res.afterEnter = await page.evaluate((h) => window.__wa.skipResult(h), s.href);
      await page.keyboard.press("Tab");
      await page.waitForTimeout(150);
      res.afterTab = await page.evaluate((h) => window.__wa.skipResult(h), s.href);
      const ok = res.afterEnter.inTarget || res.afterTab.inTarget || (res.afterTab.after && !res.afterTab.inBanner);
      res.verdict = !res.afterEnter.targetExists ? "no-target" : ok ? "works" : "stays";
    } catch (e) { res.verdict = "error"; res.error = e.message; }
    out.push(res);
  }
  await page.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); window.scrollTo(0, 0); }).catch(() => {});
  return out;
}
export async function shortcutTests(env) {
  const { page, finalUrl, settle } = env;
  const KEYS = "abcdefghijklmnopqrstuvwxyz0123456789/?.,".split("");
  const found = [];
  let navigated = null;
  await page.keyboard.press("Escape").catch(() => {});
  await page.evaluate(() => { window.scrollTo(0, 0); window.__wa.keyReset(); window.__wa.keyProbeStart(); });
  await page.waitForTimeout(400);
  // szum tła (zmiany DOM bez żadnej akcji) — próg dla zmian przypisanych klawiszowi
  await page.evaluate(() => window.__wa.keyReset());
  await page.waitForTimeout(1000);
  const idle = (await page.evaluate(() => window.__wa.keyState())).mut;
  const threshold = Math.max(3, Math.ceil(idle * 0.25) * 3 + 2);
  const probe = async (key) => {
    await page.evaluate(() => window.__wa.keyReset());
    const b = await page.evaluate(() => window.__wa.keyState());
    await page.keyboard.press(key);
    await page.waitForTimeout(250);
    const a = await page.evaluate(() => window.__wa.keyState()).catch(() => null);
    if (!a) return { nav: page.url() };
    const fx = [];
    if (a.url.split("#")[0] !== b.url.split("#")[0]) return { nav: a.url };
    if (a.active && a.active !== b.active) fx.push(`fokus przeniesiony na: „${a.active}”`);
    if (Math.abs(a.y - b.y) > 40) fx.push(`przewinięcie strony o ${a.y - b.y}px`);
    if (a.mut >= threshold) fx.push(`zmiana treści strony (${a.mut} zmian DOM)`);
    return { fx, domOnly: fx.length === 1 && a.mut >= threshold };
  };
  for (const key of KEYS) {
    let r = await probe(key);
    if (r.nav) { navigated = { key, to: r.nav }; found.push({ key, effects: [`przejście na inną stronę: ${r.nav}`] }); break; }
    if (!r.fx.length) continue;
    if (r.domOnly) { // potwierdź powtórzeniem, żeby nie przypisać klawiszowi przypadkowej zmiany
      await page.keyboard.press("Escape").catch(() => {});
      await page.waitForTimeout(300);
      const r2 = await probe(key);
      if (r2.nav || !r2.fx || !r2.fx.length) continue;
    }
    found.push({ key, effects: r.fx });
    await page.keyboard.press("Escape").catch(() => {});
    await page.evaluate(() => { window.scrollTo(0, 0); window.__wa.keyReset(); }).catch(() => {});
  }
  await page.evaluate(() => window.__wa.keyProbeStop()).catch(() => {});
  if (navigated) {
    await page.goto(finalUrl, { waitUntil: "domcontentloaded" }).catch(() => {});
    await settle(4000);
  }
  return { found, tested: KEYS.length, navigated };
}
