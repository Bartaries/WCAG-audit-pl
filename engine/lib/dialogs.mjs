// A3 — okna dialogowe (2.4.3, 2.1.2, 4.1.2): otwarcie z klawiatury, fokus w oknie, Tab nie ucieka (okno modalne),
// Esc zamyka, fokus wraca do wyzwalacza, tło niedostępne, okno ma nazwę. Wspólne dla raportu i modułu dynamicznego.
import { closeNewDialogs } from "./activation.mjs";

export async function testDialog({ page, ref, isButton = true }) {
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const res = { opened: false };
  const before = await ev(() => window.__wa.dialogList()).catch(() => []);
  await page.mouse.move(1, 1).catch(() => {});
  if (!(await ev((r) => window.__wa.actFocus(r), ref).catch(() => false))) return { error: "nie da się ustawić fokusu na wyzwalaczu" };
  let dlg = null;
  for (const key of isButton ? ["Enter", "Space"] : ["Enter"]) {
    await ev((r) => window.__wa.actFocus(r), ref).catch(() => {});
    await page.keyboard.press(key);
    await page.waitForTimeout(700);
    const now = await ev(() => window.__wa.dialogList()).catch(() => []);
    dlg = now.find((d) => !before.includes(d));
    if (dlg) { res.key = key; break; }
  }
  if (!dlg) return { opened: false, note: "Enter/Spacja nie otworzyły okna dialogowego" };
  res.opened = true;
  const info = await ev(([d, t]) => window.__wa.dialogInfo(d, t), [dlg, ref]);
  Object.assign(res, { name: info.name, modal: info.modal, bgInert: info.bgInert, focusables: info.focusables, focusInside: info.focusInside, snippet: info.snippet, selector: info.selector, dialogRef: dlg });
  if (!info.focusInside) res.focusAt = info.activeDesc ? info.activeDesc.snippet : "<body>";
  // Tab / Shift+Tab: w oknie modalnym fokus nie może wyjść na stronę pod spodem
  if (info.modal || info.bgInert) {
    if (!info.focusInside) await ev((d) => { const el = window.__wa.refEl2(d); const f = el && el.querySelector('a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])'); if (f) f.focus(); }, dlg).catch(() => {});
    const n = Math.min(Math.max(info.focusables, 1) + 2, 25);
    for (const key of ["Tab", "Shift+Tab"]) {
      for (let i = 0; i < n; i++) {
        await page.keyboard.press(key);
        if (!(await ev((d) => window.__wa.focusInside(d), dlg).catch(() => true))) {
          const at = await ev(() => { const r = window.__wa.activeRef(); return r ? window.__wa.describeEl(window.__wa.refEl2(r)).snippet : "<body> (pasek przeglądarki)"; }).catch(() => "?");
          res.escapes = { key, after: i + 1, at };
          break;
        }
      }
      if (res.escapes) break;
    }
  }
  // Esc zamyka? Fokus wraca do wyzwalacza?
  await ev((d) => { const el = window.__wa.refEl2(d); const f = el && el.querySelector('a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])'); if (f && !window.__wa.focusInside(d)) f.focus(); }, dlg).catch(() => {});
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  let after = await ev(([d, t]) => window.__wa.dialogInfo(d, t), [dlg, ref]).catch(() => null);
  res.escCloses = !after || !after.open;
  if (!res.escCloses) {
    // zamknij przyciskiem w oknie i sprawdź powrót fokusu po takim zamknięciu
    await ev((d) => {
      const el = window.__wa.refEl2(d);
      const b = el && [...el.querySelectorAll('button,[role="button"],a')].find((x) => /^(zamknij|close|anuluj|cancel|×|x|✕|ok|rozumiem)\b/i.test((x.getAttribute("aria-label") || x.textContent || "").trim()));
      if (b) { b.focus(); return true; }
      return false;
    }, dlg).catch(() => false);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(500);
    after = await ev(([d, t]) => window.__wa.dialogInfo(d, t), [dlg, ref]).catch(() => null);
    res.closedBy = !after || !after.open ? "przycisk w oknie (Enter)" : null;
  }
  const closed = !after || !after.open;
  if (closed) res.focusReturned = await ev((t) => { const a = window.__wa.activeRef(); const el = window.__wa.refEl2(t); const ae = a && window.__wa.refEl2(a); return !!(el && ae && (el === ae || el.contains(ae))); }, ref).catch(() => false);
  if (!res.focusReturned && closed) res.focusAfter = await ev(() => { const r = window.__wa.activeRef(); return r ? window.__wa.describeEl(window.__wa.refEl2(r)).snippet : "<body> (fokus zgubiony)"; }).catch(() => "?");
  await closeNewDialogs(page, before);
  // werdykt
  const problems = [];
  if (!res.focusInside) problems.push("fokus nie wszedł do okna");
  if (res.escapes) problems.push(`${res.escapes.key} wyprowadza fokus poza okno`);
  if (!res.escCloses) problems.push("Esc nie zamyka okna");
  if (closed && !res.focusReturned) problems.push("fokus nie wrócił do wyzwalacza");
  if (!res.modal && !res.bgInert) problems.push("tło nie jest wyłączone (brak aria-modal / inert)");
  if (!res.name) problems.push("okno nie ma nazwy");
  res.problems = problems;
  return res;
}
