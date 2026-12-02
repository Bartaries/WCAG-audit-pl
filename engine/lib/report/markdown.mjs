import { join, basename } from "node:path";
import { SEV_ICON, SEV_PL, scLabel, plural, loc, normTxt, occ } from "../wcag.mjs";
import { WAVE_CATEGORIES, WAVE_PL } from "../engines/wave.mjs";
import { byLine } from "../merge.mjs";
import { renderConformance } from "../conformance.mjs";

// R: wszystkie dane z przebiegu audytu (zob. wcag_auditor.mjs)
export function buildMarkdown(R) {
  const { finalUrl, errorsAll, sevCount, opts, own, httpStatus, viewport, consent, consentReport, axeMain, warningsAll, axeReview, behaviorAll, sr, qualityAll, headings, shotStats, waveRes, enginesRan, ownErrors, axeErrors, lang, headingFindings, ownWarnings, consentHeadings, consentFindings, srAll, behavior, motion, skipTests, shortcuts, shotsDir, visual, visualAll, activation, dyn = {} } = R;
// ---------------------------------------------------------------------------
// Raport Markdown
// ---------------------------------------------------------------------------
const esc = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
const fence = (code, lang = "html") => {
  const s = String(code ?? "");
  const ticks = s.includes("```") ? "````" : "```";
  return `${ticks}${lang}\n${s}\n${ticks}\n`;
};
const MAX_OCC = 8;

function renderFinding(f, label) {
  let r = "";
  const icon = f.kind === "error" ? (SEV_ICON[f.severity] || "🟠") : f.kind === "review" ? "🔍" : f.kind === "quality" ? (f.level === "risk" ? "🧩" : "🔇") : "💡";
  const sevText = f.kind === "error" ? (SEV_PL[f.severity] || f.severity) : f.kind === "review" ? "DO WERYFIKACJI" : f.kind === "quality" ? (f.level === "risk" ? "RYZYKO" : "SZUM DLA CZYTNIKA") : "TO ZALEŻY";
  r += `### [${label}] ${icon} [${sevText}] ${f.title}\n`;
  if (f.sc && f.sc.length) r += `- **Kryteria WCAG 2.2:** ${f.sc.map(scLabel).join("; ")}\n`;
  if (f.levelNote) r += `- **Uwaga:** ${f.levelNote}\n`;
  if (f.basis) r += `- **Podstawa:** ${f.basis}\n`;
  r += `- **Źródło:** ${f.source === "axe" ? `axe-core, reguła \`${f.id}\`` : `reguła własna \`${f.id}\``}\n`;
  const by = byLine(f, enginesRan);
  if (by) r += `- **Wykryte przez:** ${by}\n`;
  r += `\n`;
  if (f.what) r += `> **${f.source === "axe" ? "Co sprawdza reguła" : "Co to oznacza"}:** ${f.what}\n`;
  if (f.why) r += `>\n> **Dlaczego to ważne:** ${f.why}\n`;
  r += `\n`;
  if (f.table) {
    r += `| # | ${f.table.head.join(" | ")} |\n|---|${f.table.head.map(() => "---").join("|")}|\n`;
    f.table.rows.slice(0, 25).forEach((row, i) => { r += `| ${i + 1} | ${row.map(esc).join(" | ")} |\n`; });
    if (f.table.rows.length > 25) r += `\n_…oraz ${f.table.rows.length - 25} ${plural(f.table.rows.length - 25, "kolejny", "kolejne", "kolejnych")}._\n`;
    r += `\n`;
  }
  const list = f.occurrences || [];
  if (list.length) {
    const shown = f.table ? list.slice(0, 2) : list.slice(0, MAX_OCC);
    r += f.table ? `**Przykładowy kod:**\n\n` : `**Wystąpienia:**\n\n`;
    shown.forEach((o, i) => {
      const where = o.selector ? loc(o) : "";
      r += `${i + 1}. ${o.note ? esc(o.note) : ""}${o.note && where ? " — " : ""}${where ? `\`${where}\`` : ""}\n`;
      if (o.snippet) r += `\n${fence(o.snippet).replace(/^/gm, "   ")}\n`;
      if (o.shot) r += `   ![Zrzut ekranu ${esc(o.shotLabel || label)}: element z problemem obwiedziony na czerwono](${o.shot})\n\n`;
      else if (o.shotSkip && shotsDir) r += `   _(brak zrzutu: ${o.shotSkip})_\n\n`;
    });
    if (list.length > shown.length) { const k = list.length - shown.length; r += `_…oraz ${k} ${plural(k, "kolejne wystąpienie", "kolejne wystąpienia", "kolejnych wystąpień")}._\n\n`; }
  }
  if (f.fix) r += `**🛠️ Jak naprawić:** ${f.fix}\n\n`;
  if (f.helpUrl) r += `🔗 Dokumentacja reguły: ${f.helpUrl}\n\n`;
  r += `---\n\n`;
  return r;
}

function outlineText(list, flags) {
  return list.map((h) => {
    const indent = "  ".repeat(Math.max(0, Math.min(h.level, 6) - 1));
    const marks = [];
    if (h.shadow && h.shadow.length) marks.push(`Shadow DOM ${h.shadow[h.shadow.length - 1]}`);
    if (!h.screen) marks.push("ukryty wizualnie, czytany");
    if (h.tag && !/^h[1-6]$/.test(h.tag)) marks.push(`<${h.tag} role="heading">`);
    const f = flags && flags.get(h);
    return `${indent}H${h.level} ${h.name || "(pusty)"}${marks.length ? `   [${marks.join("; ")}]` : ""}${f ? `   ⚠ ${f.join(", ")}` : ""}`;
  }).join("\n");
}

// ---------------- Diagramy Mermaid ----------------
const mmText = (t, max = 48) => {
  let s = normTxt(t);
  if (s.length > max) s = s.slice(0, max - 1) + "…";
  return s.replace(/"/g, "#quot;").replace(/</g, "#lt;").replace(/>/g, "#gt;").replace(/[[\]{}|]/g, " ");
};
const PRINCIPLES = { 1: "1. Postrzegalność", 2: "2. Funkcjonalność", 3: "3. Zrozumiałość", 4: "4. Solidność" };
function principlePie(findings) {
  const cnt = {};
  for (const f of findings) {
    const p = f.sc && f.sc.length ? PRINCIPLES[f.sc[0][0]] : null;
    const k = p || "bez przypisania do WCAG";
    cnt[k] = (cnt[k] || 0) + occ(f);
  }
  const keys = Object.keys(cnt).sort();
  if (!keys.length) return "";
  return "pie showData\n  accTitle: Wystąpienia problemów według zasad WCAG\n  accDescr: " +
    keys.map((k) => `${k}: ${cnt[k]}`).join(", ") + "\n" + keys.map((k) => `  "${mmText(k)}" : ${cnt[k]}`).join("\n");
}
// Punkty orientacyjne z nagłówkami H1–H2 — to, co czytnik pokazuje jako „szkielet” strony
function landmarkMap(lines) {
  if (!lines || !lines.length) return "";
  const out = ["flowchart LR", "  accTitle: Punkty orientacyjne i główne nagłówki strony", "  accDescr: Struktura strony widziana przez czytnik ekranu", '  root(["Strona"])'];
  const stack = []; // {depth, id, count, more}
  let n = 0, rootCount = 0, rootMore = 0;
  const nodes = [];
  for (const l of lines) {
    while (stack.length && stack[stack.length - 1].depth >= l.depth && l.kind === "landmark") stack.pop();
    if (l.kind === "landmark") {
      const id = `L${++n}`;
      const parent = stack.length ? stack[stack.length - 1].id : "root";
      out.push(`  ${id}[["${mmText(l.label + (l.name ? `: ${l.name}` : ""))}"]]`, `  ${parent} --> ${id}`);
      const node = { depth: l.depth, id, count: 0, more: 0 };
      stack.push(node); nodes.push(node);
      continue;
    }
    if (l.kind === "heading" && l.level && l.level <= 2) {
      while (stack.length && stack[stack.length - 1].depth >= l.depth) stack.pop();
      const parent = stack.length ? stack[stack.length - 1] : null;
      const c = parent ? parent.count : rootCount;
      if (c >= 6) { if (parent) parent.more++; else rootMore++; continue; }
      const id = `H${++n}`;
      out.push(`  ${id}("H${l.level}: ${mmText(l.name || "(pusty)")}")`, `  ${parent ? parent.id : "root"} --> ${id}`);
      if (parent) parent.count++; else rootCount++;
    }
  }
  for (const nd of nodes) if (nd.more) out.push(`  M${nd.id}("…i ${nd.more} więcej H1/H2")`, `  ${nd.id} --> M${nd.id}`);
  if (rootMore) out.push(`  Mroot("…i ${rootMore} więcej H1/H2 poza punktami orientacyjnymi")`, "  root --> Mroot");
  out.push("  classDef lm fill:#e8f0fe,stroke:#1a56c4,color:#0b1f44", `  class ${nodes.map((x) => x.id).join(",") || "root"} lm`);
  return n ? out.join("\n") : "";
}

const now = new Date();
const hostname = (() => { try { return new URL(finalUrl).hostname; } catch { return ""; } })();
const waveUrl = `https://wave.webaim.org/report#/${finalUrl}`;
const topProblems = errorsAll.filter((f) => f.severity === "critical" || f.severity === "serious").slice(0, 4).map((f) => f.title.replace(/ — \d+×.*$/, ""));
let status;
if (sevCount.critical + sevCount.serious > 0) {
  status = `> [!CAUTION]\n> **Ocena: 🔴 wykryto poważne bariery** (${sevCount.critical} krytycznych, ${sevCount.serious} poważnych wystąpień). Najważniejsze: ${topProblems.map((t) => `*${t}*`).join("; ")}.`;
} else if (errorsAll.length) {
  status = `> [!WARNING]\n> **Ocena: 🟡 wymaga poprawek** — wykryto naruszenia o wadze umiarkowanej/drobnej.`;
} else {
  status = `> [!NOTE]\n> **Ocena: 🟢 testy automatyczne nie wykazały naruszeń.** To nie oznacza zgodności z WCAG — przejrzyj ostrzeżenia „to zależy” i wykonaj testy ręczne.`;
}

let md = "";
md += `# 📋 Raport audytu dostępności (WCAG 2.2 ${opts.level})\n\n`;
md += `${status}\n\n`;
md += `## 📌 Dane badania\n\n| Parametr | Wartość |\n| :--- | :--- |\n`;
md += `| **Badana strona** | [${esc(finalUrl)}](${finalUrl})${finalUrl !== opts.url ? ` (podano: ${esc(opts.url)})` : ""} |\n`;
md += `| **Tytuł strony** | ${esc(own.meta.title) || "_(brak <title>)_"} |\n`;
md += `| **Data** | ${now.toLocaleString("pl-PL")} |\n`;
md += `| **Standard** | WCAG 2.2, poziom **${opts.level}** |\n`;
md += `| **Kod HTTP** | ${httpStatus ?? "?"} |\n`;
md += `| **Przeglądarka** | Chromium ${opts.headed ? "z oknem podglądu" : "headless (UA zwykłego Chrome)"}, okno ${viewport.width}×${viewport.height}, locale pl-PL |\n`;
md += `| **Baner cookies** | ${consent ? `${esc(consent.vendor)} — ${esc(consentReport.action || "")}${consentReport.closed ? ", zamknięty przed audytem strony" : ""} (zob. sekcja 6)` : "nie wykryto"} |\n`;
md += `| **Shadow DOM** | liczba otwartych shadow root: ${own.stats.shadowRoots} — przechodzone w kolejności renderowania (z obsługą <slot>) |\n`;
md += `| **Silniki** | axe-core ${axeMain.testEngine || ""} (komunikaty PL) · ${enginesRan.wave ? "WAVE (wtyczka WebAIM)" : "WAVE — niedostępny"} · ${enginesRan.ibm ? "IBM Equal Access" : "IBM — niedostępny"} · reguły i testy własne |\n\n`;

md += `## 📊 Podsumowanie\n\n| Kategoria | Problemy (reguły) | Wystąpienia |\n| :--- | :---: | :---: |\n`;
md += `| ${SEV_ICON.critical} Błędy krytyczne | ${errorsAll.filter((f) => f.severity === "critical").length} | ${sevCount.critical} |\n`;
md += `| ${SEV_ICON.serious} Błędy poważne | ${errorsAll.filter((f) => f.severity === "serious").length} | ${sevCount.serious} |\n`;
md += `| ${SEV_ICON.moderate} Błędy umiarkowane | ${errorsAll.filter((f) => f.severity === "moderate").length} | ${sevCount.moderate} |\n`;
md += `| ${SEV_ICON.minor} Błędy drobne | ${errorsAll.filter((f) => f.severity === "minor").length} | ${sevCount.minor} |\n`;
md += `| 💡 Kwestie „to zależy” (decyzja audytora) | ${warningsAll.length} | ${warningsAll.reduce((a, f) => a + occ(f), 0)} |\n`;
md += `| 🔍 axe-core: wymaga ręcznej weryfikacji | ${axeReview.length} | ${axeReview.reduce((a, f) => a + occ(f), 0)} |\n`;
md += `| 👁️ Testy wizualne (sekcja 9, wliczone w wiersze wyżej) | ${visualAll.length} | ${visualAll.reduce((a, f) => a + Math.max(1, f.table ? f.table.rows.length : occ(f)), 0)} |\n`;
md += `| 🎛️ Testy zachowania (sekcja 8, wliczone w wiersze wyżej) | ${behaviorAll.length} | ${behaviorAll.reduce((a, f) => a + Math.max(1, f.table ? f.table.rows.length : occ(f)), 0)} |\n`;
if (sr && sr.steps) md += `| 🗣️ Symulacja czytnika: kolejność Tab | — | ${sr.steps.length} ${plural(sr.steps.length, "element", "elementy", "elementów")} (uwagi z symulacji ujęte w wierszach wyżej, sekcja 7) |\n`;
{
  const qRisk = qualityAll.filter((f) => f.level === "risk"), qNoise = qualityAll.filter((f) => f.level !== "risk");
  md += `| 🧹 Nadmiarowość i nadużycia ARIA (poza oceną WCAG, sekcja 5) | ${qualityAll.length} (${qRisk.length} ryzyko, ${qNoise.length} szum) | ${qualityAll.reduce((a, f) => a + Math.max(1, f.table ? f.table.rows.length : occ(f)), 0)} |\n`;
}
md += `| 🔵 Nagłówki w treści strony | — | ${headings.page.length} (+${headings.overlay.length} w oknach dialogowych, ${headings.hidden.length} ukrytych pominięto) |\n\n`;

{
  const pie = principlePie([...errorsAll, ...warningsAll]);
  if (pie) md += `**Gdzie są problemy — zasady WCAG** (błędy i kwestie „to zależy”, liczba wystąpień):\n\n` + fence(pie, "mermaid") + "\n";
}
if (shotStats.map) {
  md += `<details>\n<summary><b>🗺️ Mapa błędów na całej stronie</b> (numery jak w sekcjach 1–3)</summary>\n\n`;
  md += `![Zrzut całej strony z obwiedzionymi elementami, w których wykryto błędy, i numerami błędów](${shotStats.map})\n\n</details>\n\n`;
} else if (shotStats.mapNote) md += `_Mapa błędów: ${esc(shotStats.mapNote)}._\n\n`;

if (R.conformance) md += renderConformance(R.conformance, opts.level, esc);

md += `## 🌐 WAVE (WebAIM)\n\n`;
if (waveRes && !waveRes.error) {
  const st = waveRes.stats || {};
  md += `Wyniki **z silnika WAVE** (wtyczka WebAIM uruchomiona w tej samej przeglądarce, po zamknięciu banera cookies) — te same liczby co w panelu WAVE. Każdy błąd i alert WAVE jest też w sekcjach 1–5: jako potwierdzenie istniejącego zgłoszenia („wykryte przez”) albo osobne zgłoszenie.\n\n`;
  md += `| Kategoria | Liczba | Pozycje |\n| :--- | :---: | :--- |\n`;
  for (const [cat, label] of WAVE_CATEGORIES) {
    const c = waveRes.categories[cat];
    if (!c) continue;
    const items = c.items.map((it) => `${WAVE_PL[it.id] || it.description} (${it.count})`).join(", ");
    md += `| ${label} | **${c.count}** | ${esc(items) || "—"} |\n`;
  }
  const hidden = ["error", "contrast", "alert"].flatMap((k) => (waveRes.categories[k] ? waveRes.categories[k].items.flatMap((it) => it.occ) : [])).filter((o) => o.sr === false).length;
  md += `\n`;
  if (st.aim !== undefined) md += `Wskaźnik AIM (WAVE): **${st.aim}** / 10 · elementów strony: ${st.totalelements || "?"}${hidden ? ` · błędy i alerty na elementach ukrytych przed czytnikami: ${hidden} (pominięte w zgłoszeniach)` : ""}\n\n`;
} else {
  md += `_Silnik WAVE nie został uruchomiony${waveRes && waveRes.error ? ` (${esc(waveRes.error)})` : ""}._\n\n`;
}
md += `🔗 [Otwórz raport WAVE online](${waveUrl}) (WebAIM bada stronę ze swojego serwera — bez zamykania banera cookies, wyniki mogą się różnić).\n\n`;
md += `<details>\n<summary><b>📖 Jak czytać kategorie WAVE</b></summary>\n\n`;
md += `* **🔴 Errors** — ewidentne błędy (brak alt, brak etykiety pola, pusty link/przycisk, pusty nagłówek).\n`;
md += `* **🟨 Contrast** — tekst o kontraście poniżej 4.5:1 (3:1 dla dużego tekstu).\n`;
md += `* **🟡 Alerts** — elementy podejrzane, które ocenia człowiek („to zależy”).\n`;
md += `* **🟢 Features** — rozwiązania poprawiające dostępność (alt, etykiety, skip link).\n`;
md += `* **🔵 Structure** — nagłówki, listy, regiony (header/nav/main/footer).\n`;
md += `* **🟣 ARIA** — użycie ról i atrybutów ARIA; samo w sobie nie jest błędem.\n\n`;
md += `W panelu WAVE kliknij ikonę i przycisk **(i) Reference**, aby zobaczyć wyjaśnienie (What It Means / Why It Matters / How to Fix It).\n</details>\n\n---\n\n`;

md += `## 1. 🛑 Błędy wykryte regułami semantycznymi\n\n`;
md += ownErrors.length ? ownErrors.map((f, i) => renderFinding(f, `#${i + 1}`)).join("") : `> [!NOTE]\n> Reguły własne nie wykryły błędów (ogólnikowe linki bez kontekstu, język strony, etykiety pól, elementy ARIA nieosiągalne klawiaturą).\n\n`;

md += `## 2. ⚙️ Błędy wykryte przez silniki (axe-core, WAVE, IBM Equal Access)\n\n`;
md += axeErrors.length ? axeErrors.map((f, i) => renderFinding(f, `T#${i + 1}`)).join("") : `> [!NOTE]\n> axe-core nie wykrył naruszeń dla wybranego poziomu.${lang && lang.mergedAxe.length ? " (Błąd html-lang-valid jest opisany w sekcji 1.)" : ""}\n\n`;

md += `## 3. 🔵 Struktura nagłówków\n\n`;
md += `Hierarchia zbudowana z **drzewa dostępności** w kolejności czytania (z Shadow DOM i slotami). Pominięto nagłówki niewidoczne dla czytników (display:none, aria-hidden, inert) oraz nagłówki w banerze cookies i oknach dialogowych — nie należą do struktury treści strony.\n\n`;
md += headings.page.length ? fence(outlineText(headings.page, headings.flags), "text") + "\n" : `_Brak nagłówków w treści strony._\n\n`;
if (headings.overlay.length) {
  md += `**Nagłówki w oknach dialogowych / nakładkach (poza hierarchią strony):**\n\n`;
  md += headings.overlay.map((h) => `- H${h.level} „${esc(h.name)}” — w: ${esc(h.dialog)}`).join("\n") + "\n\n";
}
if (headings.swallowed.length) {
  md += `**Nagłówki wewnątrz przycisków/kontrolek — czytnik nie zapowiada ich jako nagłówków (poza hierarchią):**\n\n`;
  md += headings.swallowed.map((h) => `- H${h.level} „${esc(h.name)}” — w: ${esc(h.swallowedBy)}`).join("\n") + "\n\n";
}
if (headings.hidden.length) {
  md += `<details>\n<summary>Pominięte nagłówki ukryte przed czytnikami (${headings.hidden.length})</summary>\n\n`;
  md += headings.hidden.slice(0, 40).map((h) => `- H${h.level} „${esc(h.name || "(pusty)")}” — \`${esc(loc(h))}\``).join("\n") + "\n\n</details>\n\n";
}
md += headingFindings.length ? headingFindings.map((f, i) => renderFinding(f, `H#${i + 1}`)).join("") : `> [!NOTE]\n> Hierarchia nagłówków nie budzi zastrzeżeń.\n\n`;

md += `## 4. 💡 Kwestie kontekstowe („to zależy”) i elementy do weryfikacji\n\n`;
md += `> [!IMPORTANT]\n> Te punkty nie zawsze są błędem — wymagają oceny audytora w kontekście strony.\n\n`;
md += ownWarnings.length ? ownWarnings.map((f, i) => renderFinding(f, `C#${i + 1}`)).join("") : `_Brak ostrzeżeń z reguł własnych._\n\n`;
if (axeReview.length) {
  md += `### 🔍 Wyniki nierozstrzygnięte (axe-core „needs review”, IBM „potential”)\n\n`;
  md += `Silniki nie potrafiły automatycznie rozstrzygnąć tych testów (np. kontrast tekstu na obrazku lub gradiencie). Sprawdź je ręcznie.\n\n`;
  md += axeReview.map((f, i) => renderFinding(f, `R#${i + 1}`)).join("");
}

md += `## 5. 🧹 Nadmiarowość i nadużycia ARIA\n\n`;
md += `> [!NOTE]\n> Ta sekcja **nie wpływa na ocenę WCAG** — opisuje to, co zauważyłby doświadczony audytor: ARIA i atrybuty, które dublują, zagłuszają albo nadpisują to, co strona już mówi. Zasada: najpierw natywny HTML, ARIA tylko tam, gdzie HTML nie wystarcza. Jak pisze Understanding WCAG 2.2 (2.5.3): *aria-label i aria-labelledby nadpisują widoczny tekst — gdy widoczna etykieta już istnieje, aria-label należy unikać lub używać ostrożnie.*\n>\n> 🧩 **Ryzyko** — może wprowadzić użytkownika w błąd albo przestać działać przy zmianie strony. 🔇 **Szum dla czytnika** — czytnik mówi coś dwa razy albo zbędnie.\n\n`;
if (qualityAll.length) {
  md += `| # | Problem | Rodzaj | Wystąpienia |\n| :---: | :--- | :--- | :---: |\n`;
  qualityAll.forEach((f, i) => { md += `| Q#${i + 1} | ${esc(f.title.replace(/ — \d+×$/, "").replace(/ — \d+$/, ""))} | ${f.level === "risk" ? "🧩 ryzyko" : "🔇 szum"} | ${Math.max(1, f.table ? f.table.rows.length : occ(f))} |\n`; });
  md += `\n` + qualityAll.map((f, i) => renderFinding(f, `Q#${i + 1}`)).join("");
} else {
  md += `_Nie wykryto nadmiarowych atrybutów ani nadużyć ARIA._\n\n`;
}

md += `## 6. 🍪 Baner zgody na cookies\n\n`;
if (!consent) {
  md += `Nie wykryto banera zgody na cookies (znani dostawcy CMP ani nakładka z tekstem o cookies).\n\n`;
} else {
  md += `| Parametr | Wartość |\n| :--- | :--- |\n`;
  md += `| **Dostawca** | ${esc(consent.vendor)} (${esc(consent.how)}) |\n`;
  md += `| **Okno modalne** | ${consent.modal ? "tak (role=dialog / aria-modal)" : "nie"} |\n`;
  md += `| **Przyciski** | ${esc(consent.buttons.join(" · ")) || "—"} |\n`;
  md += `| **Działanie skanera** | ${esc(consentReport.action || "—")}${consentReport.closed ? " — baner zamknięty" : ""} |\n\n`;
  md += `Baner jest badany **osobno**, bo zasłania stronę tylko przy pierwszej wizycie. Jego nagłówki nie są wliczane do struktury strony.\n\n`;
  if (consentReport.shot) md += `![Zrzut ekranu banera zgody na cookies przed jego zamknięciem](${consentReport.shot})\n\n`;
  if (consentHeadings.length) md += `**Nagłówki w banerze:** ${consentHeadings.map((h) => `H${h.level} „${esc(h.name)}”`).join(", ")}\n\n`;
  md += consentFindings.length ? consentFindings.map((f, i) => renderFinding(f, `B#${i + 1}`)).join("") : `> [!NOTE]\n> W banerze nie wykryto problemów.\n\n`;
}

const readoutText = sr && sr.lines ? sr.lines.map((l) => "  ".repeat(Math.min(l.depth, 12)) + l.text).join("\n") : "";
const tabRow = (st, k) => {
  const notes = [];
  if (st.axIgnored) notes.push("⚠ ukryty przed czytnikiem");
  if (!st.axIgnored && st.inAriaHidden) notes.push("⚠ wewnątrz aria-hidden — Chrome ujawnia go dopiero po fokusie (axe: aria-hidden-focus)");
  if (!st.axIgnored && st.invisible) notes.push("⚠ niewidoczny na ekranie");
  if (!st.axIgnored && !st.invisible && st.offscreen) notes.push("⚠ poza oknem");
  if (st.ax && st.ax.unnamed) notes.push("⚠ bez nazwy");
  if (st.frameSteps) notes.push(`ramka: ${st.frameSteps + 1} ${plural(st.frameSteps + 1, "krok", "kroki", "kroków")} Tab wewnątrz`);
  return [String(k), st.ax ? st.ax.text : (st.axIgnored ? "(cisza — element ignorowany)" : "—"), `\`${loc(st)}\``, notes.join("; ")];
};
// Przy zmianie regionu lub nagłówka — linia kontekstu (czytnik przy Tabie ogłosi tylko zmianę regionu, nagłówka nie przeczyta)
const ctxKey = (c) => (c ? `${(c.path || []).join("/")}|${c.heading || ""}` : "");
const ctxLine = (st, prev) => {
  const c = st.ctx;
  if (!c || ctxKey(c) === ctxKey(prev && prev.ctx)) return "";
  const pc = prev && prev.ctx;
  const lmNow = c.landmark ? c.landmark.label + (c.landmark.name ? " „" + c.landmark.name + "”" : "") : "brak regionu";
  const pathNow = (c.path || []).join("/"), pathPrev = pc ? (pc.path || []).join("/") : null;
  let lm;
  if (pc && pathNow === pathPrev) lm = `region bez zmian (${lmNow})`;
  else if (pc && (c.path || []).length < (pc.path || []).length && (c.path || []).every((x, i) => (pc.path || [])[i] === x)) lm = `wyjście z regionu „${pc.landmark ? pc.landmark.label : "?"}” do: ${lmNow} (czytnik nic nie ogłosi)`;
  else lm = `region: ${lmNow}${c.landmark ? " (czytnik to ogłosi)" : " (czytnik nic nie ogłosi)"}`;
  return `     ▸ ${lm} · nagłówek: ${c.heading ? `„${c.heading}” (przy Tabie nieczytany)` : "brak"}\n`;
};
const tabText = sr && sr.steps ? sr.steps.map((st, k) => [tabRow(st, k + 1), ctxLine(st, sr.steps[k - 1])]).map(([r, c]) => `${c}${r[0].padStart(3)}. ${r[1]}${r[3] ? `   [${r[3]}]` : ""}\n     ${r[2].replace(/`/g, "")}`).join("\n") : "";
const srTxtPath = opts.outDir ? join(opts.outDir, "czytnik.txt") : opts.out ? opts.out.replace(/\.md$/i, "") + "_czytnik.txt" : "";

md += `## 7. 🗣️ Symulacja czytnika ekranu\n\n`;
if (!sr) {
  md += `_Pominięto (opcja --no-sr)._\n\n`;
} else if (sr.error) {
  md += `> [!WARNING]\n> Symulacja nie powiodła się: ${esc(sr.error)}\n\n`;
} else {
  md += `> [!IMPORTANT]\n> **To symulacja, nie test z NVDA.** Skaner odczytuje **drzewo dostępności Chrome** — to samo, z którego korzystają NVDA i JAWS w Chrome — i zapisuje je tak, jak czytnik by je zapowiadał (rola, nazwa, stan). Kolejność fokusu pochodzi z **prawdziwych naciśnięć klawisza Tab**. Nie obejmuje to m.in.: sposobu, w jaki NVDA łączy elementy w linie, ogłaszania zmian dynamicznych (aria-live), zachowania w trybie formularza, skrótów klawiszowych widżetów ani zawartości ramek iframe. Wynik nie zastępuje testu ręcznego z NVDA.\n\n`;
  const L = sr.lists;
  const linkNames = new Map();
  L.links.forEach((l) => {
    const k = l.name.toLowerCase();
    if (!linkNames.has(k)) linkNames.set(k, { name: l.name, hrefs: new Set(), count: 0 });
    const g = linkNames.get(k);
    g.count++;
    if (l.href) g.hrefs.add(l.href);
  });
  const ownHeads = [...headings.page, ...headings.overlay];
  const sig = (h) => `H${h.level} ${normTxt(h.name).toLowerCase()}`;
  const diff = (a, b) => { const m = new Map(); b.forEach((h) => m.set(sig(h), (m.get(sig(h)) || 0) + 1)); return a.filter((h) => { const c = m.get(sig(h)) || 0; if (c) { m.set(sig(h), c - 1); return false; } return true; }); };
  const onlyAx = diff(L.headings, ownHeads), onlyOwn = diff(ownHeads, L.headings);

  md += `| Parametr | Wartość |\n| :--- | :--- |\n`;
  md += `| **Kolejność Tab** | ${sr.steps.length} ${plural(sr.steps.length, "element", "elementy", "elementów")} — ${esc(sr.stopReason)} |\n`;
  md += `| **Linki** | ${L.links.length} (${linkNames.size} ${plural(linkNames.size, "różna nazwa", "różne nazwy", "różnych nazw")}) |\n`;
  md += `| **Nagłówki w drzewie dostępności** | ${L.headings.length}${onlyAx.length || onlyOwn.length ? ` — ⚠ różnica względem sekcji 3 (${ownHeads.length})` : " — zgodne z sekcją 3"} |\n`;
  md += `| **Punkty orientacyjne** | ${L.landmarks.length ? esc(L.landmarks.map((l) => l.label + (l.name ? ` „${l.name}”` : "")).join(", ")) : "brak"} |\n`;
  md += `| **Pola formularzy** | ${L.fields.length} |\n`;
  md += `| **Elementy bez nazwy** (zapowiadane tylko rolą) | ${L.unnamed.length}${L.unnamed.length ? " — szczegóły w błędach axe (sekcja 2)" : ""} |\n`;
  if (srTxtPath) md += `| **Pełny zapis** | [${esc(basename(srTxtPath))}](${encodeURI(basename(srTxtPath))}) (w katalogu raportu) |\n`;
  md += `\n`;
  if (onlyAx.length || onlyOwn.length) {
    md += `Różnica w nagłówkach między drzewem dostępności a analizą DOM (np. treść zmieniona w trakcie badania albo baner, który nie został zamknięty):\n\n`;
    if (onlyAx.length) md += `- tylko w drzewie dostępności: ${onlyAx.slice(0, 15).map((h) => `H${h.level} „${esc(h.name)}”`).join(", ")}\n`;
    if (onlyOwn.length) md += `- tylko w analizie DOM: ${onlyOwn.slice(0, 15).map((h) => `H${h.level} „${esc(h.name)}”`).join(", ")}\n`;
    md += `\n`;
  }
  md += srAll.length ? srAll.map((f, i) => renderFinding(f, `S#${i + 1}`)).join("") : `> [!NOTE]\n> Symulacja nie wykazała dodatkowych problemów (fokus na niewidocznych elementach, niezgodność etykiety z nazwą, pułapki fokusu, brak regionu main).\n\n`;

  md += `### 📍 Punkty orientacyjne (NVDA: klawisz D)\n\n`;
  const lmap = landmarkMap(sr.lines);
  if (lmap) md += `Szkielet strony widziany przez czytnik: punkty orientacyjne i nagłówki H1–H2 w ich wnętrzu (do 6 na region).\n\n` + fence(lmap, "mermaid") + "\n";
  md += L.landmarks.length ? L.landmarks.map((l) => `- ${l.label}${l.name ? ` „${esc(l.name)}”` : ""}`).join("\n") + "\n\n" : `_Brak — czytnik nie ma do czego przeskakiwać._\n\n`;

  md += `### 🔗 Lista linków (NVDA: Insert+F7)\n\n<details>\n<summary>Pokaż ${L.links.length} ${plural(L.links.length, "link", "linki", "linków")} pogrupowanych po nazwie</summary>\n\n`;
  md += `| Nazwa (co usłyszy czytnik) | Liczba | Różne cele | Przykładowy cel |\n| :--- | :---: | :---: | :--- |\n`;
  [...linkNames.values()].sort((a, b) => b.count - a.count).slice(0, 200).forEach((g) => {
    const warn = g.hrefs.size > 1 ? " ⚠" : "";
    md += `| ${esc(g.name) || "**— BEZ NAZWY —**"} | ${g.count} | ${g.hrefs.size}${warn} | ${esc([...g.hrefs][0] || "—")} |\n`;
  });
  md += `\n⚠ = ta sama nazwa prowadzi w różne miejsca — na liście linków nie da się ich odróżnić.\n\n</details>\n\n`;

  if (L.fields.length) {
    md += `### ✏️ Pola formularzy (NVDA: klawisz F)\n\n` + L.fields.slice(0, 60).map((t) => `- ${esc(t)}`).join("\n") + "\n\n";
  }

  md += `### ⌨️ Kolejność klawisza Tab (co czytnik powie po każdym naciśnięciu)\n\n<details>\n<summary>Pokaż ${sr.steps.length} ${plural(sr.steps.length, "krok", "kroki", "kroków")}</summary>\n\n`;
  md += `| Nr | Co powie czytnik | Element | Uwagi |\n| :---: | :--- | :--- | :--- |\n`;
  sr.steps.slice(0, 300).forEach((st, k) => { md += `| ${tabRow(st, k + 1).map((c, j) => (j === 2 ? c : esc(c))).join(" | ")} |\n`; });
  if (sr.steps.length > 300) md += `\n_…pełna lista w pliku ${esc(basename(srTxtPath))}._\n`;
  md += `\n</details>\n\n`;

  const MAX_LINES = 400;
  md += `### 📖 Odczyt strony w trybie przeglądania (strzałka w dół)\n\n`;
  md += `Każdy element w osobnej linii, w kolejności drzewa dostępności. Wcięcia oznaczają zagnieżdżenie w punktach orientacyjnych, listach i oknach dialogowych.\n\n`;
  md += `<details>\n<summary>Pokaż ${Math.min(sr.lines.length, MAX_LINES)} z ${sr.lines.length} linii</summary>\n\n`;
  md += fence(sr.lines.slice(0, MAX_LINES).map((l) => "  ".repeat(Math.min(l.depth, 12)) + l.text).join("\n"), "text");
  if (sr.lines.length > MAX_LINES) md += `\n_…pełny zapis w pliku ${esc(srTxtPath ? basename(srTxtPath) : "(użyj -o lub --out-dir, aby zapisać)")}._\n`;
  md += `\n</details>\n\n`;
}

md += `## 8. 🎛️ Testy zachowania strony\n\n`;
md += `Testy, których nie robią axe ani WAVE: skaner naciska klawisze, obserwuje stronę w czasie i odczytuje obsługę zdarzeń JavaScript (także React/Vue). Wyniki są wliczane do oceny WCAG.\n\n`;
{
  const has = (id) => behaviorAll.find((f) => f.id === id);
  const cnt = (id) => { const f = has(id); return f ? Math.max(1, f.table ? f.table.rows.length : occ(f)) : 0; };
  const OK = "✅", BAD = "❌", WARN = "⚠️";
  const rows = [];
  const mouseN = behavior ? behavior.mouse.length : 0;
  rows.push(["Obsługa tylko myszą (listenery JS, React, Vue)", "2.1.1", behavior
    ? (has("mouse-only-handler") ? `${BAD} ${cnt("mouse-only-handler")} ${plural(cnt("mouse-only-handler"), "element", "elementy", "elementów")} bez dostępu z klawiatury` : `${OK} brak`) +
      (has("focusable-no-key-handler") ? `; ${WARN} ${cnt("focusable-no-key-handler")} bez obsługi klawiszy` : "") +
      (has("pointer-handler-unclear") ? `; ${WARN} ${cnt("pointer-handler-unclear")} do sprawdzenia` : "") + ` (sprawdzono ${mouseN} ${plural(mouseN, "klikalny element", "klikalne elementy", "klikalnych elementów")})`
    : "— nie wykonano"]);
  const paused = (motion || []).filter((m) => m.pause);
  rows.push(["Ruch i automatyczne zmiany (7 s obserwacji)", "2.2.2",
    (has("auto-motion-no-pause") ? `${BAD} ${cnt("auto-motion-no-pause")} bez pauzy` : "") + (has("auto-update-no-pause") ? `${has("auto-motion-no-pause") ? "; " : ""}${WARN} ${cnt("auto-update-no-pause")} aktualizowany tekst` : "") +
    (paused.length ? `${has("auto-motion-no-pause") || has("auto-update-no-pause") ? "; " : ""}${OK} ${paused.length} z przyciskiem pauzy (${paused.map((m) => `„${m.pause}”`).join(", ")})` : "") ||
    `${OK} nie wykryto ruchu trwającego ponad 5 s`]);
  rows.push(["Fokus zasłonięty przez inną treść", "2.4.11", sr && sr.steps
    ? (has("focus-obscured") ? `${BAD} ${cnt("focus-obscured")} całkowicie` : `${OK} brak całkowicie zasłoniętych`) + (has("focus-partly-obscured") ? `; ${WARN} ${cnt("focus-partly-obscured")} częściowo (2.4.12 AAA)` : "") + ` (${sr.steps.length} kroków Tab)`
    : "— wymaga symulacji czytnika (bez --no-sr)"]);
  rows.push(["Link „przejdź do treści”", "2.4.1", skipTests.length
    ? skipTests.map((x) => `${x.verdict === "works" ? OK : BAD} „${x.name}” — ${x.verdict === "works" ? "działa (fokus trafia do treści głównej)" : x.verdict === "no-target" ? "cel nie istnieje" : x.verdict === "stays" ? "fokus nie trafia do treści" : x.verdict === "unreachable" ? "nie da się zfokusować" : x.verdict === "navigated" ? "przenosi na inną stronę" : "błąd testu"}`).join("<br>")
    : "— brak linku pomijającego (2.4.1 mogą spełniać punkty orientacyjne i nagłówki)"]);
  {
    const act = activation || [];
    const mo = act.filter((a) => a.verdict === "mouse-only").length, none = act.filter((a) => a.verdict === "nothing").length, ok = act.filter((a) => a.verdict === "ok").length;
    rows.push(["Aktywacja klawiaturą (Enter/Spacja) a myszą", "2.1.1", act.length
      ? [mo ? `${BAD} ${mo} działa tylko myszą` : null, none ? `${WARN} ${none} bez widocznego efektu` : null, ok ? `${OK} ${ok} działa z klawiatury` : null].filter(Boolean).join("; ") + ` (sprawdzono ${act.length})`
      : "— brak wyzwalaczy do sprawdzenia"]);
  }
  {
    const okSr = (activation || []).filter((a) => a.verdict === "ok" && a.sr);
    if (okSr.length) rows.push(["Czy czytnik dowie się o zmianie; zgodność aria-expanded", "4.1.3, 4.1.2",
      [has("change-not-announced") ? `${WARN} ${cnt("change-not-announced")} bez ogłoszenia` : null, has("expanded-state-mismatch") ? `${BAD} ${cnt("expanded-state-mismatch")} niespójny aria-expanded` : null].filter(Boolean).join("; ") || `${OK} każda zmiana jest ogłaszana (stan ARIA, komunikat, fokus lub okno)` + ` (sprawdzono ${okSr.length})`]);
    const trapRes = sr && sr.trap ? (sr.trap.escape && !sr.trap.escape.escaped ? `${BAD} fokus uwięziony — nie da się wyjść (Tab, Esc, Shift+Tab)` : `${WARN} pętla fokusu, wyjście: ${(sr.trap.escape && sr.trap.escape.how) || "?"}`) : sr && sr.steps ? `${OK} brak (${sr.steps.length} kroków Tab)` : "— wymaga symulacji czytnika";
    rows.push(["Pułapka klawiatury", "2.1.2", trapRes]);
    const dl = (dyn.dialogs || []).filter((d) => d.opened);
    rows.push(["Okna dialogowe: fokus, Tab, Esc, powrót fokusu", "2.4.3, 2.1.2", dl.length
      ? dl.map((d) => `${d.problems.length ? (has("dialog-keyboard") && (!d.focusInside || d.escapes || !d.escCloses || d.focusReturned === false) ? BAD : WARN) : OK} „${d.trigger}” — ${d.problems.length ? d.problems.join(", ") : "poprawnie"}`).join("<br>")
      : "— nie znaleziono okien otwieranych z klawiatury"]);
    const wg = dyn.widgets || [];
    rows.push(["Strzałki w widżetach (zakładki, menu, listy)", "2.1.1", wg.length
      ? [has("widget-arrow-keys") ? `${BAD} ${cnt("widget-arrow-keys")} bez obsługi strzałek` : null, wg.filter((w) => w.arrows).length ? `${OK} ${wg.filter((w) => w.arrows).length} działa` : null, has("widget-tab-stops") ? `${WARN} ${cnt("widget-tab-stops")} wiele przystanków Tab` : null].filter(Boolean).join("; ")
      : "— brak widżetów z rolami ARIA"]);
    const fm = dyn.forms || [];
    const FV = { ok: "komunikaty powiązane i ogłoszone", native: "walidacja przeglądarki (dostępna)", "not-announced": "komunikaty nie są ogłaszane", "not-associated": "komunikat niepowiązany z polem", "color-only": "błąd tylko kolorem", "server-only": "sprawdzanie tylko na serwerze — do weryfikacji", "no-reaction": "brak reakcji — do weryfikacji", gone: "formularz zniknął" };
    rows.push(["Błędy w formularzach (wysyłka przy zablokowanej sieci)", "3.3.1, 4.1.3", fm.length
      ? fm.map((f) => f.skipped ? `— „${f.name || f.button}”: ${f.skipped}` : f.error ? `— „${f.name || f.button}”: błąd testu` : `${["ok", "native"].includes(f.verdict) ? OK : ["color-only"].includes(f.verdict) ? BAD : WARN} „${f.name || f.button}” — ${FV[f.verdict] || f.verdict}`).join("<br>")
      : "— brak formularzy z przyciskiem wysyłania (płatności i wyszukiwarki pomijane)"]);
    rows.push(["Dźwięk odtwarzany automatycznie", "1.4.2", (dyn.audio || []).length ? `${has("audio-autoplay") && has("audio-autoplay").kind === "error" ? BAD : WARN} ${(dyn.audio || []).length} źródło dźwięku` : `${OK} brak`]);
    const cs = dyn.consistency;
    rows.push(["Spójność z podstronami (nawigacja, nazwy, pomoc)", "3.2.3, 3.2.4, 3.2.6", !cs ? "— nie wykonano (opcja --consistency)" : cs.none ? `— ${cs.none}`
      : [has("consistent-navigation") ? `${BAD} kolejność nawigacji` : null, has("consistent-identification") ? `${WARN} różne nazwy` : null, has("consistent-help") ? `${BAD} pomoc w innym miejscu` : null].filter(Boolean).join("; ") || `${OK} spójne (porównano: ${cs.pages.join(", ")})`]);
  }
  {
    const pt = (dyn.pointer || []).filter((p) => !["external", "covered", "unknown"].includes(p.verdict));
    const skipped = (dyn.pointer || []).length - pt.length;
    rows.push(["Rezygnacja ze wskazania (naciśnięcie, odsunięcie kursora, puszczenie)", "2.5.2", pt.length
      ? (has("pointer-cancellation") ? `${BAD} ${cnt("pointer-cancellation")} wykonuje akcję przy naciśnięciu` : `${OK} wszystkie czekają na puszczenie na elemencie`) + ` (sprawdzono ${pt.length}${skipped ? `, pominięto ${skipped}: niewidoczne, zasłonięte lub tel:/mailto:` : ""})`
      : skipped ? `${WARN} żadnego z ${skipped} elementów nie dało się sprawdzić (niewidoczne, zasłonięte lub tel:/mailto:) — sprawdź ręcznie` : "— brak elementów do sprawdzenia (z testu aktywacji)"]);
  }
  rows.push(["Skróty jednoklawiszowe", "2.1.4", shortcuts && shortcuts.tested
    ? (shortcuts.found.length ? `${WARN} ${shortcuts.found.map((k) => `„${k.key}”`).join(", ")}` : `${OK} brak`) + ` (sprawdzono ${shortcuts.tested} klawiszy)`
    : "— nie wykonano"]);
  const st = ["page-title-descriptive", "sensory-instructions", "required-visual-only", "required-star-in-name", "required-legend-missing", "paste-blocked", "password-autocomplete-off", "captcha-present"];
  const stHit = [...ownErrors, ...ownWarnings].filter((f) => st.includes(f.id));
  rows.push(["Tytuł strony, instrukcje sensoryczne, pola wymagane, wklejanie hasła, CAPTCHA", "2.4.2, 1.3.3, 1.3.1, 3.3.2, 3.3.8",
    stHit.length ? `${WARN} ${stHit.map((f) => f.title.replace(/ — \d+×$/, "")).join("; ")} — opis w sekcjach 1 i 4` : `${OK} brak problemów` + (behavior && behavior.passwords.length ? ` (pola hasła: ${behavior.passwords.length}, wklejanie działa)` : "")]);
  md += `| Test | Kryterium | Wynik |\n| :--- | :---: | :--- |\n` + rows.map((r) => `| ${r.map((c, i) => (i === 2 ? c : esc(c))).join(" | ")} |`).join("\n") + "\n\n";
}
md += behaviorAll.length ? behaviorAll.map((f, i) => renderFinding(f, `Z#${i + 1}`)).join("") : `> [!NOTE]\n> Testy zachowania nie wykazały problemów.\n\n`;

md += `## 9. 👁️ Testy wizualne\n\n`;
if (!visual || !visual.ran) {
  md += `_Pominięto (opcja --no-visual)._\n\n`;
} else {
  md += `Skaner sprawdza wygląd strony tak, jak zrobiłby to audytor: porównuje zrzuty, zmienia szerokość okna, wstrzykuje style. Wyniki są wliczane do oceny WCAG.\n\n`;
  const OK = "✅", BAD = "❌", WARN = "⚠️";
  const has = (id) => visualAll.find((f) => f.id === id);
  const n = (id) => { const f = has(id); return f ? (f.table ? f.table.rows.length : occ(f)) : 0; };
  const fc = visual.focus || [];
  const rows = [];
  rows.push(["Widoczność fokusu (porównanie pikseli przy każdym kroku Tab)", "2.4.7", fc.length
    ? `${has("focus-not-visible") ? `${BAD} ${n("focus-not-visible")} bez wskaźnika` : `${OK} każdy sprawdzony element ma widoczną zmianę`}${has("focus-faint") ? `; ${WARN} ${n("focus-faint")} słabo widoczny` : ""} (sprawdzono ${fc.length} ${plural(fc.length, "kontrolkę", "kontrolki", "kontrolek")}; pola tekstowe pominięte — kursor jest wskaźnikiem)`
    : "— brak danych (wymaga symulacji czytnika, bez --no-sr)"]);
  for (const r of visual.reflow || []) {
    if (r.error) { rows.push([`Szerokość ${r.width} px (powiększenie ${r.zoom})`, r.sc, `— błąd testu: ${esc(r.error)}`]); continue; }
    const bad = r.offenders.filter((o) => !o.twoD).length, cut = r.clipped.filter((c) => !c.ellipsis).length;
    rows.push([`Szerokość ${r.width} px (powiększenie ${r.zoom})`, r.sc, (r.hScroll ? (bad ? `${BAD} przewijanie w poziomie (strona ${r.docW} px)` : `${WARN} przewijanie tylko przez tabelę/obraz`) : `${OK} brak przewijania w poziomie`) + (cut ? `; ${WARN} ucięty tekst: ${cut}` : "")]);
  }
  rows.push(["Odstępy tekstu (interlinia 1,5; litery 0,12 em; słowa 0,16 em; akapity 2 em)", "1.4.12", (visual.spacing || []).length ? `${WARN} ${visual.spacing.length} ${plural(visual.spacing.length, "element ucina", "elementy ucinają", "elementów ucina")} tekst` : `${OK} tekst się mieści`]);
  rows.push(["Kontrast granicy pól formularzy", "1.4.11", (visual.contrast || []).length ? `${WARN} ${visual.contrast.length} poniżej 3:1` : `${OK} wszystkie pola ≥ 3:1 (lub natywne)`]);
  const hv = visual.hover || [];
  rows.push(["Dymki po najechaniu (Esc, najechanie na dymek)", "1.4.13", hv.length ? (has("hover-content") ? `${BAD} ${n("hover-content")} z ${hv.length} niezgodne` : `${OK} ${hv.length} ${plural(hv.length, "dymek", "dymki", "dymków")} zgodne`) : "— nie znaleziono dymków powiązanych przez aria-describedby"]);
  {
    const o = visual.orientation;
    rows.push(["Orientacja: telefon pionowo i poziomo", "1.3.4", !o || o.verdict === "error" ? `— błąd testu${o && o.error ? ": " + esc(o.error) : ""}`
      : o.verdict === "ok" ? `${OK} treść dostępna w obu orientacjach (pionowo: ${o.pionowo.interactive} kontrolek, poziomo: ${o.poziomo.interactive})` : `${BAD} strona nie działa ${o.verdict === "blocked-portrait" ? "pionowo" : "poziomo"}`]);
    const oc = visual.ocr || [];
    rows.push(["Tekst w obrazach (OCR, bez logotypów)", "1.4.5", !(visual.ocrInfo && visual.ocrInfo.ok) ? `— pominięto: ${esc((visual.ocrInfo && visual.ocrInfo.reason) || "brak OCR")}`
      : oc.length ? (oc.some((r) => r.hasText) ? `${WARN} ${oc.filter((r) => r.hasText).length} z ${oc.length} ${plural(oc.length, "obrazu", "obrazów", "obrazów")} zawiera tekst` : `${OK} w ${oc.length} ${plural(oc.length, "obrazie", "obrazach", "obrazach")} nie ma tekstu`) : "— brak obrazów do sprawdzenia"]);
  }
  rows.push(["Zmiana kontekstu przy samym fokusie", "3.2.1", (visual.onFocus || []).length ? `${BAD} ${visual.onFocus.length}` : sr && sr.steps ? `${OK} brak (${sr.steps.length} kroków Tab)` : "—"]);
  md += `| Test | Kryterium | Wynik |\n| :--- | :---: | :--- |\n` + rows.map((r) => `| ${esc(r[0])} | ${r[1]} | ${r[2]} |`).join("\n") + "\n\n";
  for (const r of visual.reflow || []) if (r.shot && !visualAll.some((f) => (f.occurrences || []).some((o) => o.shot === r.shot))) md += `![Widok strony przy szerokości ${r.width} px z zaznaczonymi elementami wystającymi poza okno](${r.shot})\n\n`;
  { // orientacja: zrzut widoku, w którym strona nie działa
    const o = visual.orientation;
    if (o && /^blocked/.test(o.verdict || "")) { const k = o.verdict === "blocked-portrait" ? "pionowo" : "poziomo"; if (o[k] && o[k].shot) md += `![Strona na telefonie ${k} — widok, w którym treść jest niedostępna](${o[k].shot})\n\n`; }
  }
  md += visualAll.length ? visualAll.map((f, i) => renderFinding(f, `V#${i + 1}`)).join("") : `> [!NOTE]\n> Testy wizualne nie wykazały problemów.\n\n`;
}

md += `## 10. 📝 Zakres i ograniczenia\n\n`;
md += `- Testy automatyczne wykrywają tylko część barier (zwykle szacuje się 30–50%). Ten raport nie jest deklaracją zgodności.\n`;
md += `- Strona była badana w jednym stanie (po ${consent && consentReport.closed ? "zamknięciu banera cookies i " : ""}przewinięciu do końca), w oknie ${viewport.width}×${viewport.height}. Menu, modale i formularze w innych stanach wymagają osobnego sprawdzenia.\n`;
md += `- Testy zachowania (sekcja 8) widzą obsługę zdarzeń dodaną bezpośrednio do elementów oraz w React/Vue; obsługi delegowanej przez jQuery na document nie widać. Ruch obserwowany jest przez 7 s bez interakcji; skróty — przy fokusie na stronie.\n`;
md += `- Testy wizualne (sekcja 9): widoczność fokusu oceniana różnicą pikseli (kontrastu wskaźnika 3:1 nie mierzymy); szerokość 320/640 px symuluje powiększenie zmianą okna; odstępy tekstu wykrywają ucinanie, nie nachodzenie tekstu na siebie; dymki tylko powiązane przez aria-describedby.\n`;
md += `- Do sprawdzenia ręcznie: obsługa klawiaturą w widżetach (Enter, Spacja, Esc, strzałki); prawdziwy czytnik ekranu (NVDA / VoiceOver — sekcja 7 to symulacja na drzewie dostępności); multimedia (napisy, audiodeskrypcja — 1.2.x); błyski (2.3.1); formularze w stanie błędu (3.3.1, 3.3.3).\n`;
  return { md, srTxtPath, readoutText, tabText, now, hostname };
}

export function escapeStrayHtml(src) {
  const ALLOWED = /^<\/?(details|summary|b|br|kbd)\b/i;
  return src.split(/(^[ \t]*`{3,}[^\n]*\n[\s\S]*?^[ \t]*`{3,}[ \t]*$)/m).map((part, i) => {
    if (i % 2 === 1) return part; // blok kodu
    return part.split(/(`+[^`\n]*?`+)/).map((seg, j) => {
      if (j % 2 === 1) return seg; // kod w linii
      // jeden przebieg: pełny znacznik → kod w linii, pojedynczy „<” → &lt;
      return seg.replace(/<\/?[a-zA-Z][^<>\n`]{0,200}>|<(?=[!/a-zA-Z])/g, (m, off, str) => {
        if (m.length > 1) return ALLOWED.test(m) ? m : "`" + m + "`";
        return ALLOWED.test(str.slice(off, off + 12)) ? "<" : "&lt;";
      });
    }).join("");
  }).join("");
}
