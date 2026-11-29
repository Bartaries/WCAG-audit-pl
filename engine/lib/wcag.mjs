// Kryteria WCAG 2.2, poziomy, wykrywanie języka i drobne narzędzia wspólne dla modułów

// ---------------------------------------------------------------------------
// WCAG 2.2 — kryteria sukcesu (numer → [nazwa, poziom])
// ---------------------------------------------------------------------------
export const SC = {
  "1.1.1": ["Non-text Content", "A"], "1.2.1": ["Audio-only and Video-only (Prerecorded)", "A"],
  "1.2.2": ["Captions (Prerecorded)", "A"], "1.2.3": ["Audio Description or Media Alternative (Prerecorded)", "A"],
  "1.2.4": ["Captions (Live)", "AA"], "1.2.5": ["Audio Description (Prerecorded)", "AA"],
  "1.2.6": ["Sign Language (Prerecorded)", "AAA"], "1.2.7": ["Extended Audio Description (Prerecorded)", "AAA"],
  "1.2.8": ["Media Alternative (Prerecorded)", "AAA"], "1.2.9": ["Audio-only (Live)", "AAA"],
  "1.3.1": ["Info and Relationships", "A"], "1.3.2": ["Meaningful Sequence", "A"],
  "1.3.3": ["Sensory Characteristics", "A"], "1.3.4": ["Orientation", "AA"],
  "1.3.5": ["Identify Input Purpose", "AA"], "1.3.6": ["Identify Purpose", "AAA"],
  "1.4.1": ["Use of Color", "A"], "1.4.2": ["Audio Control", "A"], "1.4.3": ["Contrast (Minimum)", "AA"],
  "1.4.4": ["Resize Text", "AA"], "1.4.5": ["Images of Text", "AA"], "1.4.6": ["Contrast (Enhanced)", "AAA"],
  "1.4.7": ["Low or No Background Audio", "AAA"], "1.4.8": ["Visual Presentation", "AAA"],
  "1.4.9": ["Images of Text (No Exception)", "AAA"], "1.4.10": ["Reflow", "AA"],
  "1.4.11": ["Non-text Contrast", "AA"], "1.4.12": ["Text Spacing", "AA"],
  "1.4.13": ["Content on Hover or Focus", "AA"], "2.1.1": ["Keyboard", "A"], "2.1.2": ["No Keyboard Trap", "A"],
  "2.1.3": ["Keyboard (No Exception)", "AAA"], "2.1.4": ["Character Key Shortcuts", "A"],
  "2.2.1": ["Timing Adjustable", "A"], "2.2.2": ["Pause, Stop, Hide", "A"], "2.2.3": ["No Timing", "AAA"],
  "2.2.4": ["Interruptions", "AAA"], "2.2.5": ["Re-authenticating", "AAA"], "2.2.6": ["Timeouts", "AAA"],
  "2.3.1": ["Three Flashes or Below Threshold", "A"], "2.3.2": ["Three Flashes", "AAA"],
  "2.3.3": ["Animation from Interactions", "AAA"], "2.4.1": ["Bypass Blocks", "A"], "2.4.2": ["Page Titled", "A"],
  "2.4.3": ["Focus Order", "A"], "2.4.4": ["Link Purpose (In Context)", "A"], "2.4.5": ["Multiple Ways", "AA"],
  "2.4.6": ["Headings and Labels", "AA"], "2.4.7": ["Focus Visible", "AA"], "2.4.8": ["Location", "AAA"],
  "2.4.9": ["Link Purpose (Link Only)", "AAA"], "2.4.10": ["Section Headings", "AAA"],
  "2.4.11": ["Focus Not Obscured (Minimum)", "AA"], "2.4.12": ["Focus Not Obscured (Enhanced)", "AAA"],
  "2.4.13": ["Focus Appearance", "AAA"], "2.5.1": ["Pointer Gestures", "A"], "2.5.2": ["Pointer Cancellation", "A"],
  "2.5.3": ["Label in Name", "A"], "2.5.4": ["Motion Actuation", "A"], "2.5.5": ["Target Size (Enhanced)", "AAA"],
  "2.5.6": ["Concurrent Input Mechanisms", "AAA"], "2.5.7": ["Dragging Movements", "AA"],
  "2.5.8": ["Target Size (Minimum)", "AA"], "3.1.1": ["Language of Page", "A"], "3.1.2": ["Language of Parts", "AA"],
  "3.1.3": ["Unusual Words", "AAA"], "3.1.4": ["Abbreviations", "AAA"], "3.1.5": ["Reading Level", "AAA"],
  "3.1.6": ["Pronunciation", "AAA"], "3.2.1": ["On Focus", "A"], "3.2.2": ["On Input", "A"],
  "3.2.3": ["Consistent Navigation", "AA"], "3.2.4": ["Consistent Identification", "AA"],
  "3.2.5": ["Change on Request", "AAA"], "3.2.6": ["Consistent Help", "A"], "3.3.1": ["Error Identification", "A"],
  "3.3.2": ["Labels or Instructions", "A"], "3.3.3": ["Error Suggestion", "AA"],
  "3.3.4": ["Error Prevention (Legal, Financial, Data)", "AA"], "3.3.5": ["Help", "AAA"],
  "3.3.6": ["Error Prevention (All)", "AAA"], "3.3.7": ["Redundant Entry", "A"],
  "3.3.8": ["Accessible Authentication (Minimum)", "AA"], "3.3.9": ["Accessible Authentication (Enhanced)", "AAA"],
  "4.1.2": ["Name, Role, Value", "A"], "4.1.3": ["Status Messages", "AA"],
};
export const LEVEL_RANK = { A: 1, AA: 2, AAA: 3 };
export const scLabel = (n) => (SC[n] ? `${n} ${SC[n][0]} (${SC[n][1]})` : n);
export const scFromAxeTags = (tags) =>
  tags.map((t) => /^wcag(\d)(\d)(\d+)$/.exec(t)).filter(Boolean).map((m) => `${m[1]}.${m[2]}.${m[3]}`);

// Ogólnikowe nazwy linków/przycisków (porównywane po normalizacji: małe litery, bez strzałek i kropek)
export const GENERIC_NAMES = [
  "sprawdź", "sprawdz", "sprawdź szczegóły", "zobacz", "zobacz więcej", "zobacz wiecej", "zobacz szczegóły",
  "więcej", "wiecej", "więcej informacji", "szczegóły", "szczegoly", "kliknij", "kliknij tutaj", "kliknij tu",
  "tutaj", "tu", "wybierz", "kup", "kup teraz", "dalej", "czytaj", "czytaj więcej", "czytaj dalej",
  "przeczytaj", "przeczytaj więcej", "dowiedz się", "dowiedz się więcej", "zamów", "zamow", "otwórz",
  "pobierz", "przejdź", "pokaż", "pokaż więcej", "rozwiń", "link", "start", "info",
  "click here", "click", "here", "read more", "more", "more info", "see more", "details", "check", "buy",
  "select", "learn more", "go", "view", "open", "download", "continue",
];

// ---------------------------------------------------------------------------
// Wykrywanie języka treści (proste listy słów funkcyjnych)
// ---------------------------------------------------------------------------
export const STOPWORDS = {
  pl: "i w z na się nie do to że jest o jak po od dla za czy przez oraz ale lub są może tym tak już tylko też jego jej które który która można będzie przy",
  en: "the and of to in is for that with on as are be this by you your or from at it an not can will have more all our",
  de: "der die und das ist mit für den von zu nicht sie ein eine auf auch es im dem werden sich bei oder wir",
  fr: "le la les et des est pour une dans que qui en du sur pas au par plus vous nous ce avec sont",
  es: "el la los las y de que en es para por con una un del se su al lo como más pero sus",
  it: "il la le di che è per una un del della con non sono gli si da come anche più nel alla",
  cs: "a je se na v že to pro jsou jako by být který které ale také není",
  nl: "de het een en van is dat op te in voor met zijn niet aan er ook als bij",
  pt: "o a os as e de que em é para com um uma do da não por se mais no na",
};
export const LANG_NAMES = { pl: "polski", en: "angielski", de: "niemiecki", fr: "francuski", es: "hiszpański", it: "włoski", cs: "czeski", nl: "niderlandzki", pt: "portugalski" };
export function detectLanguage(text) {
  const words = (text.toLowerCase().match(/\p{L}+/gu) || []).slice(0, 4000);
  if (words.length < 40) return null;
  const scores = Object.entries(STOPWORDS).map(([lang, list]) => {
    const set = new Set(list.split(" "));
    return [lang, words.reduce((acc, w) => acc + (set.has(w) ? 1 : 0), 0)];
  }).sort((a, b) => b[1] - a[1]);
  const [[best, s1], [, s2]] = scores;
  if (s1 < 15 || s1 < s2 * 1.5) return null;
  return best;
}

// polska odmiana: 1 → one, 2–4 (bez 12–14) → few, reszta → many
export const plural = (n, one, few, many) => (n === 1 ? one : (n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? few : many));
export const normTxt = (s) => String(s ?? "").replace(/[\s​ ]+/g, " ").trim();
export const tri = (v) => v === true || v === "true";

// ---------------------------------------------------------------------------
// Budowa wyników
// ---------------------------------------------------------------------------
export const SEV_ICON = { critical: "🔴", serious: "🟠", moderate: "🟡", minor: "⚪" };
export const SEV_PL = { critical: "KRYTYCZNY", serious: "POWAŻNY", moderate: "UMIARKOWANY", minor: "DROBNY" };
export const loc = (o) => (o.shadow && o.shadow.length ? `Shadow DOM: ${o.shadow.join(" › ")} › ${o.selector}` : o.selector);

export const SEV_ORDER = { critical: 0, serious: 1, moderate: 2, minor: 3 };
export const bySeverity = (a, b) => (SEV_ORDER[a.severity] ?? 9) - (SEV_ORDER[b.severity] ?? 9);
export const occ = (f) => Math.max(1, f.occurrences ? f.occurrences.length : 1);

// Poziom: błąd kryterium powyżej wybranego poziomu → ostrzeżenie
export function applyLevelFor(f, level) {
  if (f.kind !== "error" || !f.sc || !f.sc.length) return f;
  const lowest = Math.min(...f.sc.map((n) => LEVEL_RANK[(SC[n] || [])[1]] || 1));
  if (lowest > LEVEL_RANK[level]) {
    return { ...f, kind: "warning", levelNote: `kryterium poziomu ${(SC[f.sc[0]] || [])[1]} — poza wybranym poziomem ${level}` };
  }
  return f;
}
