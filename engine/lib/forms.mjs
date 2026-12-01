// B5 — błędy w formularzach (3.3.1, 3.3.3, 4.1.3): wysyłka formularza z pustymi/błędnymi polami przy ZABLOKOWANEJ sieci.
// Na czas testu przerywane jest każde żądanie inne niż GET, każde xhr/fetch i każda nawigacja głównej ramki —
// nic nie wychodzi z przeglądarki. Po teście wartości pól wracają do poprzednich.

export async function testFormErrors({ page, cand }) {
  const ev = (fn, arg) => page.evaluate(fn, arg);
  if (await ev(() => window.__wa.hasServiceWorker()).catch(() => true)) {
    return { skipped: "strona ma aktywny service worker — jego żądań nie da się pewnie zablokować, pominięto dla bezpieczeństwa" };
  }
  const blocked = [];
  const handler = (route) => {
    const req = route.request();
    const nav = req.isNavigationRequest() && req.frame() === page.mainFrame();
    if (req.method() !== "GET" || nav || ["xhr", "fetch", "eventsource", "websocket", "ping"].includes(req.resourceType())) {
      let u = req.url();
      try { const x = new URL(u); u = x.pathname; } catch { /* zostaw */ }
      blocked.push(`${req.method()} ${u}${nav ? " (przejście na stronę)" : ""}`);
      return route.abort("blockedbyclient");
    }
    return route.continue();
  };
  // sendBeacon i WebSocket nie przechodzą przez route — wyłącz je na czas testu
  await ev(() => {
    window.__waBeacon = navigator.sendBeacon;
    try { navigator.sendBeacon = () => true; } catch { /* tylko do odczytu */ }
  }).catch(() => {});
  await page.route("**/*", handler);
  let res;
  try {
    const prep = await ev((r) => window.__wa.formPrepare(r), cand.ref);
    if (!prep) return { error: "formularz zniknął" };
    await ev(() => window.__wa.announceStart()).catch(() => {});
    const urlBefore = page.url();
    await ev(([r, s]) => window.__wa.formSubmit(r, s), [cand.ref, cand.submitRef]);
    await page.waitForTimeout(1200);
    const heard = await ev(() => window.__wa.announceStop()).catch(() => []);
    const out = await ev((r) => window.__wa.formResult(r), cand.ref).catch(() => ({ gone: true }));
    res = { ...out, touched: prep.touched.length, blocked: [...new Set(blocked)].slice(0, 5), navigated: page.url() !== urlBefore,
      live: heard.filter((h) => h.type === "live").map((h) => h.text).slice(0, 3) };
  } finally {
    await page.unroute("**/*", handler).catch(() => {});
    await ev((r) => window.__wa.formRestore(r), cand.ref).catch(() => {});
    await ev(() => { if (window.__waBeacon) try { navigator.sendBeacon = window.__waBeacon; } catch { /* trudno */ } }).catch(() => {});
    await ev(() => { const a = document.activeElement; if (a && a.blur) a.blur(); }).catch(() => {});
  }
  // werdykt
  const custom = res.errLines && res.errLines.length;
  const identified = res.nativeInvalid > 0 || res.ariaInvalid > 0 || custom;
  res.announced = res.nativeInvalid > 0 || res.live.length > 0 || res.focusField;
  if (res.gone) res.verdict = "gone";
  else if (res.nativeInvalid > 0 && !custom && !res.ariaInvalid) res.verdict = "native";
  else if (identified) res.verdict = (res.ariaInvalid > 0 || res.linked > 0) ? (res.announced ? "ok" : "not-announced") : "not-associated";
  else if (res.colorOnly > 0) res.verdict = "color-only";
  else if (res.blocked.length) res.verdict = "server-only";
  else res.verdict = "no-reaction";
  return res;
}
