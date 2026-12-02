// 1.4.5 / 1.1.1 — obrazy tekstu: OCR (Tesseract, polski + angielski) obrazów i teł CSS ze strony.
// Każdy obraz jest renderowany osobno na pustej stronie (bez tekstu HTML nałożonego na obrazek), a zrzut idzie do
// programu tesseract. Logotypy są pomijane (wyjątek w 1.4.5). Bez zainstalowanego tesseract test jest pomijany.
import { execFile } from "node:child_process";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const run = (cmd, args, timeout = 30000) => new Promise((resolve, reject) => {
  execFile(cmd, args, { timeout, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => (err ? reject(Object.assign(err, { stderr })) : resolve(stdout)));
});

export async function ocrAvailable() {
  try {
    const out = await run("tesseract", ["--list-langs"], 10000);
    const langs = out.split("\n").map((l) => l.trim()).filter((l) => /^[a-z_]{3,}$/i.test(l));
    const use = ["pol", "eng"].filter((l) => langs.includes(l));
    return use.length ? { ok: true, langs: use } : { ok: false, reason: "tesseract bez pakietu języka polskiego ani angielskiego" };
  } catch { return { ok: false, reason: "brak programu tesseract (dnf install tesseract tesseract-langpack-pol)" }; }
}

const fold = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l");

// słowa z pewnością ≥ 70 i co najmniej 3 literami — szum (pojedyncze znaki, kreski) odpada
function parseTsv(tsv) {
  const words = [];
  for (const line of tsv.split("\n").slice(1)) {
    const c = line.split("\t");
    if (c.length < 12) continue;
    const conf = parseFloat(c[10]), text = (c[11] || "").trim();
    if (conf >= 70 && /\p{L}{3,}/u.test(text)) words.push(text);
  }
  return words;
}

export async function ocrImages({ context, cands, langs, log = () => {} }) {
  const dir = mkdtempSync(join(tmpdir(), "wcag-ocr-"));
  const p = await context.newPage();
  const out = [];
  try {
    await p.setViewportSize({ width: 1600, height: 1200 }).catch(() => {});
    for (const [i, c] of cands.entries()) {
      const r = { ...c };
      try {
        await p.setContent(`<!doctype html><html><body style="margin:0;background:#fff"><img id="i" alt="" style="display:block;max-width:1600px;max-height:1200px"></body></html>`);
        await p.evaluate((src) => new Promise((ok) => { const im = document.getElementById("i"); im.onload = im.onerror = () => ok(); im.src = src; setTimeout(ok, 8000); }), c.src);
        const size = await p.evaluate(() => { const im = document.getElementById("i"); return { w: im.naturalWidth, h: im.naturalHeight }; });
        if (!size.w || !size.h) { r.error = "obrazu nie udało się wczytać"; out.push(r); continue; }
        const file = join(dir, `obraz-${i}.png`);
        writeFileSync(file, await p.locator("#i").screenshot({ timeout: 10000 }));
        const words = parseTsv(await run("tesseract", [file, "stdout", "-l", langs.join("+"), "--psm", "11", "tsv"]));
        r.words = words.length;
        r.text = words.join(" ").slice(0, 200);
        r.hasText = words.length >= 3 || words.join("").length >= 12;
        if (r.hasText) {
          // czy tekst alternatywny (albo nazwa elementu) zawiera rozpoznane słowa
          const alt = fold(`${c.alt || ""} ${c.name || ""}`);
          const found = words.filter((w) => alt.includes(fold(w).replace(/[^\p{L}\p{N}]/gu, ""))).length;
          r.altCoverage = words.length ? found / words.length : 0;
        }
      } catch (e) { r.error = (e.stderr || e.message || "").toString().split("\n")[0].slice(0, 120); }
      out.push(r);
    }
  } finally {
    await p.close().catch(() => {});
    try { rmSync(dir, { recursive: true, force: true }); } catch { /* trudno */ }
  }
  log(`   OCR: ${out.filter((x) => x.hasText).length} z ${out.length} obrazów zawiera tekst`);
  return out;
}

export function ocrFindings(list) {
  const F = [];
  const withText = (list || []).filter((r) => r.hasText);
  if (!withText.length) return F;
  const short = (u) => { try { const x = new URL(u); return (x.pathname.split("/").pop() || x.hostname).slice(0, 50); } catch { return String(u).slice(0, 50); } };
  const altCell = (r) => (r.kind === "tło CSS" ? (r.name ? `nazwa: „${r.name}”` : "— (tło CSS, brak tekstu alternatywnego)") : r.alt === null ? "brak atrybutu alt" : r.alt === "" ? "alt=\"\" (dekoracja)" : `„${r.alt}”`);
  F.push({
    source: "own", id: "image-of-text", kind: "warning", severity: "moderate",
    title: `Tekst w obrazie (OCR) — ${withText.length}×`, sc: ["1.4.5"],
    what: "Rozpoznawanie tekstu (OCR) znalazło czytelny tekst wewnątrz obrazu lub tła CSS. Logotypy pominięto.",
    why: "TO ZALEŻY: tekst w obrazie nie powiększa się czysto, nie zmienia koloru ani odstępów (ustawienia użytkownika, tryb wysokiego kontrastu), a tłumacze i wyszukiwarki go nie widzą. Wyjątki: logotypy i obrazy, w których forma tekstu jest niezbędna (np. zrzut ekranu, wykres z danymi).",
    fix: "Napisz tekst w HTML i nałóż go na obraz (CSS), zamiast „wypalać” go w grafice — np. banery promocyjne, przyciski, nagłówki z ozdobną czcionką (użyj web fontu).",
    table: { head: ["Rodzaj", "Plik", "Rozpoznany tekst", "Tekst alternatywny"], rows: withText.map((r) => [r.kind, short(r.src), r.text, altCell(r)]) },
    occurrences: withText.map((r) => ({ ...r, note: r.text.slice(0, 80) })),
  });
  const missing = withText.filter((r) => r.kind === "obraz" && r.alt !== null && r.altCoverage < 0.5);
  if (missing.length) F.push({
    source: "own", id: "image-text-not-in-alt", kind: "warning", severity: "moderate",
    title: `Tekst alternatywny nie zawiera tekstu z obrazu — ${missing.length}×`, sc: ["1.1.1"],
    what: "Obraz zawiera czytelny tekst (OCR), ale jego tekst alternatywny tego tekstu nie zawiera (albo obraz jest oznaczony jako dekoracja: alt=\"\").",
    why: "Użytkownik czytnika nie dostaje informacji, którą widzą inni — np. warunków promocji z banera. TO ZALEŻY: jeśli tekst w obrazie jest dekoracyjny albo powtórzony obok w HTML, pusty alt jest w porządku.",
    fix: "Przepisz istotny tekst z obrazu do alt (np. alt=\"Promocja: internet 1 Gb/s za 59 zł przez 12 miesięcy\") albo pokaż go jako zwykły tekst obok obrazu.",
    table: { head: ["Plik", "Rozpoznany tekst", "Tekst alternatywny", "Pokrycie"], rows: missing.map((r) => [short(r.src), r.text, altCell(r), `${Math.round((r.altCoverage || 0) * 100)}% słów`]) },
    occurrences: missing.map((r) => ({ ...r, note: r.text.slice(0, 80) })),
  });
  return F;
}
