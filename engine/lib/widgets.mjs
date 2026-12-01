// C10 — klawiatura w widżetach złożonych (2.1.1; wzorce ARIA APG): tablist, menu/menubar, listbox, radiogroup, tree,
// combobox. Sprawdza, czy strzałki przenoszą fokus/zaznaczenie i (dla tablist) czy widżet jest jednym przystankiem Tab.
const KEYS = {
  tablist: ["ArrowRight", "ArrowDown"], menubar: ["ArrowRight", "ArrowDown"], radiogroup: ["ArrowDown", "ArrowRight"],
  menu: ["ArrowDown", "ArrowRight"], listbox: ["ArrowDown", "ArrowRight"], tree: ["ArrowDown", "ArrowRight"], combobox: ["ArrowDown", "Alt+ArrowDown"],
};

export async function testWidgetKeys({ page, cand }) {
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const res = { role: cand.role, items: cand.items, tabStops: cand.tabStops };
  if (!(await ev((r) => window.__wa.widgetFocus(r), cand.ref).catch(() => false))) return { ...res, error: "nie da się ustawić fokusu w widżecie" };
  let keys = KEYS[cand.role] || ["ArrowDown", "ArrowRight"];
  if (cand.orientation === "vertical") keys = ["ArrowDown", "ArrowRight"];
  else if (cand.orientation === "horizontal") keys = ["ArrowRight", "ArrowDown"];
  const tried = [];
  for (const key of keys) {
    await ev((r) => window.__wa.widgetFocus(r), cand.ref).catch(() => {});
    const a = await ev((r) => window.__wa.widgetState(r), cand.ref);
    await page.keyboard.press(key);
    await page.waitForTimeout(250);
    const b = await ev((r) => window.__wa.widgetState(r), cand.ref).catch(() => null);
    const moved = !!(b && ((b.active !== a.active && b.active >= 0) || b.desc !== a.desc || b.selected !== a.selected || b.expanded !== a.expanded));
    tried.push({ key, moved });
    if (moved) break;
  }
  res.tried = tried;
  res.arrows = tried.some((t) => t.moved);
  // sprzątanie: menu/combobox — zamknij Esc
  if (cand.role === "combobox" || cand.role === "menu") await page.keyboard.press("Escape").catch(() => {});
  await ev(() => { const a = document.activeElement; if (a && a.blur) a.blur(); }).catch(() => {});
  res.multiStops = cand.role === "tablist" && cand.tabStops > 1;
  return res;
}
