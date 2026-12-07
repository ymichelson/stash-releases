// The smart board's brain: turns a lecture (transcript lines + slide changes + drops + "lost" taps + questions) into
// cards, chapter by chapter. Pure and deterministic — plain rules, no AI, no network. Every device that has the shared
// transcript builds the SAME board from it at no cost; only the chapter titles/gists can come from the built-in AI on
// the transcribing computer (passed in as `ai`, each one citing its lines, else the rules' own title is used).
// English + Hebrew cue words. Tests: classhub/live/test/smart-board.test.mjs; quality: classhub/lecture-eval (J22).
//
// When does a card appear? (docs/classhub/LECTURE-AI-QUALITY.md says the same in plain words)
//   The rules read whole SENTENCES: the Mac sends the lecture in pieces cut at pauses, often mid-sentence, so pieces
//   are first joined back into sentences (`sentences`).
//   term      the lecturer defines something: "X is when / the / a …", "what we call X is …", "this is called X",
//             "X, which some books call Y, is …", "we define X as …"; Hebrew "X זה / הוא / היא …", "מה שנקרא X",
//             "זה נקרא X", "X נקראת Y". Not: "the problem is …", "glucose is the gold bar, ATP is the cash" (two in one
//             breath = a comparison), a pronoun or a number as the "term", or a definition shorter than 4 words.
//   example   "for example / for instance / let's do an example / take … / think about a … / imagine …"; Hebrew
//             "לדוגמה / למשל / קחו למשל / נניח ש…"; or "if the price rises 10%… 20%…" (a sum with ≥ 2 numbers).
//             One per run of sentences; the numbers said in the next 2 minutes ride along.
//   exam      the lecturer flags it: "on the exam / final / midterm", "you need to know", "make sure you can",
//             "remember this / the one thing to remember", "I always ask", "comes up every year"; Hebrew "במבחן",
//             "חייבים לדעת", "תדעו בעל פה", "תרשמו את זה", "חשוב מאוד", "שימו לב"; or said twice ≥ 3 minutes apart.
//             Back-to-back flags (within 2 sentences) are one card. On a term's sentence it marks the term instead.
//   asked     the lecturer asks the room ("does anyone know …?", "מי יודע …?"), or asks and a student's answer is
//             acknowledged right after ("No, exactly, …").
//   todo      homework, a deadline, reading for next time; said together (≤ 90 s) = one card.
//   parts     a new part where the lecturer moves on ("Now, …", "Stage two", "Okay, how fast is …?", "עכשיו נעבור…"),
//             or the slide changes; at most 8 minutes; parts get longer as the lecture does (a 90-minute lecture
//             doesn't get 40 columns: a "Now, …" needs a part of ≥ t/5, at most 6 min), and a part never changes once the
//             next one has started.

const MIN = 60_000;
export const MAX_CHAPTER_MS = 8 * MIN;

// ── words ────────────────────────────────────────────────────────────────────────────────────────────────────
const STOP = new Set(("a an the and or but so of to in on at for from by with is are was were be been it its this that these those " +
  "we you i he she they them our your my me us do does did not no yes if then than there here what who why how when which " +
  "as up out about into over again just very really can will would should could let lets let's okay ok now one get got " +
  "של את על עם זה זו זאת הוא היא הם אנחנו אתם כי אם גם רק עוד כל מה מי למה איך כאן שם יש אין לא כן").split(/\s+/));
const NUMWORD = /(\d[\d.,]*%?|\b(one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|sixty|hundred|thousand|million|percent|half|twice|double|fifth|quarter|third)\b|אחוז|חצי|פי\s)/i;
export const words = (s) => String(s ?? "").toLowerCase().replace(/[’']/g, "").match(/[a-z0-9א-ת][a-z0-9א-ת.-]*/g)?.map((w) => w.replace(/[.-]+$/, "")).filter(Boolean) || [];
const stem = (w) => w.replace(/(ing|ed|es|s)$/, "") || w;
export const terms = (s) => [...new Set(words(s).filter((w) => w.length > 2 && !STOP.has(w)).map(stem))];
const clip = (s, n) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); if (t.length <= n) return t;
  const c = t.slice(0, n - 1), sp = c.lastIndexOf(" "); return (sp > n * 0.6 ? c.slice(0, sp) : c).replace(/[\s,.;:]+$/, "") + "…"; };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const fmt = (ms) => { const t = Math.max(0, Math.round(ms / 1000)); return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };
const HE = /[א-ת]/;

// ── pieces → sentences ─────────────────────────────────────────────────────────────────────────────────────────
// The Mac cuts the lecture at pauses (≤ 25 s), so one sentence often spans 2–4 pieces and one piece can end one
// sentence and start the next. A sentence keeps the id and time of the piece it starts in, and the ids of all its pieces.
const DANGLING_HE = new Set(["של", "את", "על", "עם", "אל", "כי", "אבל", "או", "גם", "וגם", "כמו", "זה", "הוא", "היא", "יש", "אין", "לא", "רק", "עוד", "כל", "בין", "אחרי", "לפני", "מה", "איך", "כש", "ש"]);
// a piece that starts like this continues the sentence before it ("…היא מכונה." + "שהופכת חום לתנועה.")
const CONT_HE = /^(?:(?:ו?ש|כש)(?!ימו|לום|ני\b|תי\b|לוש|אלה|בוע|וב\b|ם\b)[א-ת]{2,}|כי|אבל|או|כלומר|שזה|שהוא|שהיא)$/;
const ABBR = /^(e\.g|i\.e|etc|vs|dr|mr|mrs|ms|prof|no)\.$/i;
const MAX_SENTENCE_WORDS = 70;
export function sentences(lines) {
  const segs = [...lines].filter((l) => String(l.text ?? "").trim()).sort((a, b) => a.t_ms - b.t_ms);
  const out = []; let cur = null;
  const start = (l) => { const k = out.filter((s) => s.segment_id === l.segment_id).length;
    cur = { segment_id: l.segment_id, t_ms: l.t_ms, end_ms: l.end_ms ?? l.t_ms, n: l.n, k, ids: [l.segment_id], words: [] }; out.push(cur); };
  segs.forEach((l, li) => {
    const ws = String(l.text).replace(/\s+/g, " ").trim().split(" ");
    const next = segs[li + 1];
    // a long silence before this piece (writing on the board, a break) ends the sentence before it
    const prev = segs[li - 1], gap = prev ? l.t_ms - (prev.end_ms ?? prev.t_ms + 25_000) : 0;
    if (cur && gap > 8_000) { finish(cur); cur = null; }
    if (!cur) start(l); else if (cur.ids.at(-1) !== l.segment_id) { cur.ids.push(l.segment_id); cur.end_ms = l.end_ms ?? l.t_ms; }
    ws.forEach((w, wi) => {
      if (!cur) start(l);
      cur.words.push(w);
      const last = wi === ws.length - 1, ends = /[.?!…]["”')]?$/.test(w) && !ABBR.test(w);
      let cut = ends && !last;
      if (ends && last) {
        // the end of a piece: a real full stop, or the engine's guess at a pause?
        const he = HE.test(w) || HE.test(String(next?.text ?? ""));
        const nextStart = String(next?.text ?? "").trim();
        if (!next) cut = true;
        else if (/[?!]["”')]?$/.test(w)) cut = true;
        else if (he) cut = !DANGLING_HE.has(w.replace(/[.…]+$/, "")) && !CONT_HE.test(nextStart.split(" ")[0] || "");
        else cut = !/^[a-z]/.test(nextStart);   // "… the. loop comes back" — a lower-case start continues
        if (!cut) cur.words[cur.words.length - 1] = w.replace(/\.$/, "");   // the engine's full stop at a pause goes
      }
      if (!cut && cur.words.length >= MAX_SENTENCE_WORDS) cut = true;
      if (cut) { finish(cur); cur = null; }
    });
  });
  if (cur) finish(cur);
  return out.filter((s) => s.text);
  function finish(s) { s.text = s.words.join(" ").trim(); delete s.words; }
}

// ── cue rules (what the lecturer says when something matters) ───────────────────────────────────────────────────
const LEAD = /^(?:(?:okay|ok|so|and|now|alright|right|well|good|basically|then|but|um|uh|אז|ו?עכשיו|טוב|אוקיי|ו?בעצם|כן|אבל)[,\s]+)+/i;
const lead = (s) => s.replace(LEAD, "");
const EXAM = new RegExp([
  "\\b(on|for|in) the (exam|final|midterm|test|quiz)\\b", "\\bexam question\\b", "\\bwill be tested\\b", "\\bi (always|will|might) ask\\b",
  "\\byou (need|have|got) to (know|remember|understand)\\b", "\\bmake sure you (can|know|understand|remember)\\b", "\\bremember (this|that)\\b",
  "\\bif you remember one thing\\b", "\\bthe (number|one thing|thing) i want you to remember\\b", "\\bwrite (this|that) down\\b",
  "\\bcomes up every (year|time)\\b", "\\bclassic exam\\b", "^remember[:,]",
  "יהיה במבחן", "במבחן", "בבחינה", "בבחינות", "למבחן", "שאלת מבחן", "חייבים לדעת", "תדעו בעל פה", "תרשמו את זה", "חשוב מאוד", "הכי חשוב", "^שימו לב", "^תזכרו",
].join("|"), "i");
const EXAM_NOT = /\b(midterm|exam|test) (is|was) graded|grades? (up|tonight)|lost points/i;
const EXAMPLE = /\b(for example|for instance|e\.g\.|(?:is|'s) (?:the|a) (?:classic|good|famous|typical) (?:one|example|case)|let'?s (do|take|look at|try) an? (example|quick example)|here(?:'s| is) an example|take the case|a classic example|as an example)\b|(לדוגמה|לדוגמא|למשל|הנה דוגמה|נסתכל על דוגמה|ניקח דוגמה|דוגמה קלאסית)/i;
const EXAMPLE_LEAD = /^(imagine (that |you |a )|think about (a|an|the) |suppose |say you |let'?s say |take (a|an|the) |like (a|an|when) |נניח ש|דמיינו |תחשבו על |קחו )/i;
const AGAIN = /\b(say it again|in other words|let me explain|simply put|put (?:it )?differently|to make (?:it|this) concrete)\b|(במילים אחרות|שוב, לאט|אסביר שוב|כלומר)/i;
const TODO = /\b(for next (week|time|class)|homework|is due|due (on|next|by|monday|tuesday|wednesday|thursday|friday|saturday|sunday|a week)|deadline|problem set|submit|bring your|read (chapter|the (section|chapter|paper|article))|for (monday|tuesday|wednesday|thursday|friday)[,.]? read|assignment)\b|(לשבוע הבא|שיעורי בית|להגשה|להגיש|עד יום|תקראו|הבוחן|העבודה הבאה|תרגיל \d)/i;
const ASKS = /\b(who can tell me|can anyone|can anybody|can someone|does any(?:one|body) know|any(?:one|body) know|who knows|any guesses|what do you think|why can'?t we|anyone\?|raise your hand)\b|(מי יודע|מישהו יודע|מי יכול להגיד|מה אתם חושבים|למה לדעתכם|יש למישהו)/i;
const ANSWERED = /^(good|yes|no|right|exactly|correct|great|nope|yeah)\b|^(נכון|יפה|בדיוק|מצוין|לא|כן)/i;
const PRAISE = /^(exactly|that'?s (right|correct|it)|correct|precisely|bingo|good answer|great answer|absolutely right)\b|^(בדיוק|נכון מאוד|מצוין)/i;
// "Exactly." / "That's right." / "No." — the lecturer's nod, not an answer. What's left after it must say something.
const NOD = /^(?:(?:no|yes|yeah|yep|nope|right|exactly|correct|good|great|precisely|bingo|absolutely|that'?s (?:right|correct|it)|good answer|great answer|i would|נכון|יפה|בדיוק|מצוין|לא|כן|מאוד)[,.!\s]+)+/i;
/** A card for "the lecturer asked the room" only with a clear, real answer (≥ 5 words after the nod, not "later"). */
export const realAnswer = (q, a) => !!a && words(q).length >= 5 && !LATER.test(a) && words(lead(a).replace(NOD, "").replace(NOD, "")).length >= 5;
const LATER = /\b(come back to this|next week|later in the course)\b|(נחזור לזה|בשבוע הבא)/i;

// ── terms: "X is when …" and friends ─────────────────────────────────────────────────────────────────────────────
const T = "([a-z][a-z0-9'-]*(?:\\s+[a-z0-9][a-z0-9'-]*){0,3}?)";                 // 1–4 words, lower-case after toLowerCase
const COP = "(?:is|are|means|refers to)";
const FILL = "(?:(?:basically|just|simply|essentially|really|actually|exactly|literally|kind of|sort of|like)\\s+)*";
const OPEN = "(?:when|where|what|how|whatever|the|an?|that|any|one|this|our|your|its|their|a way|something|some|any|each|every|how much|no)\\b";
const DEF_EN = [
  // "a referral loop is when …", "customer acquisition cost, CAC, is what …", "the shortest path from A to B is the path …"
  { re: new RegExp(`^(?:(?:in|for|by|according to|under) [^,]{2,40},\\s*)?(?:an?\\s+|the\\s+)?${T}(?:\\s+(?:from|of|in|for|between)\\s+[^,]{1,30}?)?(?:,\\s*([a-z0-9 -]{1,20}),)?\\s+${COP}\\s+${FILL}(${OPEN}.*)$`, "i"), strong: false },
  // "the Krebs cycle, which some books call the citric acid cycle, is a loop …"
  { re: new RegExp(`^(?:an?\\s+|the\\s+)?${T},\\s*(?:which|also)\\b[^,]{3,70},\\s*${COP}\\s+${FILL}(.*)$`, "i"), strong: true },
  // "we define X as …", "X is defined as …", "by X I mean …", "X stands for …"
  { re: new RegExp(`\\bwe (?:define|call) (?:an?\\s+|the\\s+)?${T} (?:as|to be)\\b(.*)$`, "i"), strong: true },
  { re: new RegExp(`^(?:an?\\s+|the\\s+)?${T} (?:is|are) defined (?:as|to be)\\b(.*)$`, "i"), strong: true },
  // "labelling theory says that …", "the law of demand states …"
  { re: new RegExp(`^(?:the\\s+)?([a-z][a-z'-]*(?:\\s+[a-z][a-z'-]*)?\\s+(?:theory|law|principle|effect|model|hypothesis|rule))\\s+(?:says|states|claims|predicts)\\s+(?:that\\s+)?(.*)$`, "i"), strong: true },
  // "what we call a greedy algorithm is one that …"
  { re: new RegExp(`\\bwhat (?:we|you|people|they|\\w+s) call (?:an?\\s+|the\\s+)?${T},?\\s+${COP}\\s+${FILL}(.*)$`, "i"), strong: true },
];
// "… and this step is called relaxation", "an enzyme called ATP synthase", "this is known as …": the term comes last
const CALLED = /\b(?:is|are|'s|was) (?:called|known as|termed|named) (?:an?\s+|the\s+|its\s+|their\s+)?([a-z][a-z0-9'-]*(?:\s+[a-z0-9][a-z0-9'-]*){0,3}?)(?=[,.;!?]|\s+(?:and|but|or|which|because)\b|$)|\b(?:an?|the) [a-z]+ (?:called|named|known as) (?:an?\s+|the\s+)?([a-z][a-z0-9'-]*(?:\s+[a-z0-9][a-z0-9'-]*){0,2}?)(?=[,.;!?]|\s+(?:and|but|or|which|that|is|are|to)\b|$)/i;
const HT = "([א-ת][א-ת'\"-]*(?:\\s+[א-ת0-9][א-ת0-9'\"-]*){0,3}?)";
const DEF_HE = [
  { re: new RegExp(`^${HT}(?:,\\s*[^,]{2,40},)?\\s+(?:זה|זו|זאת|הוא|היא|הם|הן|פירושו|פירושה|מוגדר כ|מוגדרת כ)\\s+(.*)$`), strong: false },
  { re: new RegExp(`^(?:תהליך |המושג |מושג )${HT},\\s*כלומר\\s+(.*)$`), strong: true },
  // "תיאוריית התיוג אומרת ש…", "חוק הביקוש קובע ש…"
  { re: /^((?:תיאוריית|התיאוריה של|חוק|עקרון|אפקט|מודל|גישת)\s+[א-ת"'-]+(?:\s+[א-ת"'-]+)?)\s+(?:אומרת|אומר|טוענת|טוען|קובעת|קובע)\s+ש?(.*)$/, strong: true },
  // past tense: "הלודיטים היו פועלים ששברו מכונות" (only with a "who/that" clause, not "התנאים היו קשים")
  { re: new RegExp(`^${HT}\\s+(?:היו|היה|הייתה)\\s+([א-ת]+\\s+(?:ש|אשר)[א-ת].*)$`), strong: false },
];
// "… מה שנקרא אפקט הבדיקה, כלומר …", "זה נקרא זיכרון כוזב, כש…", "גמישות גדולה מ-1 נקראת ביקוש גמיש"
const CALLED_HE = /(?:מה ש|זה |וזה |ש)?(?:נקרא|נקראת|נקראים|נקראות|קוראים לזה|קוראים לו|קוראים לה)\s+([א-ת][א-ת'"-]*(?:\s+[א-ת][א-ת'"-]*){0,2}?)(?=[,.;!?]|\s+(?:ו|כש|ש|כי)|$)/;
const VERBISH = new Set(["notice", "remember", "look", "see", "think", "note", "imagine", "say", "and", "but", "because", "if", "when", "let", "lets", "there", "here", "that", "this", "it",
  "everything", "anything", "nothing", "everyone", "somebody", "someone", "people", "nobody", "which", "who", "what", "where", "why", "how", "so", "do", "does"]);
const NOT_TERMS = new Set(["key", "problem", "output", "point", "idea", "goal", "thing", "result", "answer", "question", "reason", "loop", "it", "this", "that", "paid",
  "catch", "trick", "issue", "difference", "mistake", "plan", "setup", "set-up", "rule", "deal", "story", "whole point", "whole difference", "whole idea", "bottom line",
  "average", "number", "data", "first", "second", "last", "next", "other", "same", "case", "part", "step", "stage", "first step", "real money", "good news", "bad news", "truth", "fact",
  "class", "course", "lecture", "exam", "homework", "midterm", "final", "today", "solution", "real question", "big question", "main idea", "takeaway", "lab report", "the lab report",
  "התוצאה", "הבעיה", "הנקודה", "השאלה", "השאלה הגדולה", "הרעיון", "המטרה", "התשובה", "הסיבה", "זה", "זו", "זאת", "הדבר", "הפתרון", "התנאים", "ההבדל", "העבודה", "המבחן", "הבוחן", "היום", "מה", "אז", "הוא", "היא", "הם",
  "אנחנו", "אתם", "המספר", "הכל", "כולם", "מי", "וזה", "שזה", "השיעור", "הקורס",
  "right", "exactly", "yes", "no", "good", "correct", "נכון", "בדיוק", "יפה", "כן", "לא",
  "definition", "perspective", "concern", "framework", "conceptual framework", "approach", "intuition", "bottom line", "punchline"]);
const NUMBER_START = /^(one|two|three|four|five|six|seven|eight|nine|ten|\d+|first|second|third|last|both|all|some|many|most|few|several|each|every|half|שני|שתי|שלוש|שלושה|ארבע|כל|הרבה|חלק)\b/i;

function termOf(sentence) {
  // a sentence can hold a false full stop the joining missed ("עכשיו נעבור לגמישות קשתית. גמישות קשתית היא …"): every clause
  for (const part of String(sentence).split(/(?<=[.!?])\s+/)) { const t = termIn(part); if (t) return t; }
  return null;
}
function termIn(sentence) {
  const he = HE.test(sentence);
  const raw = lead(sentence.replace(/^["“]|["”]$/g, "")).trim();
  const tries = [];
  if (he) {
    for (const d of DEF_HE) { const m = raw.match(d.re); if (m) tries.push({ term: m[1], rest: m[2], strong: d.strong }); }
    const c = raw.match(CALLED_HE); if (c) tries.push({ term: c[1], rest: raw, strong: true, called: true });
  } else {
    const low = raw;
    for (const d of DEF_EN) { const m = low.match(d.re); if (m) tries.push({ term: m[1], abbr: d.re === DEF_EN[0].re ? m[2] : null, rest: d.re === DEF_EN[0].re ? m[3] : m[2], strong: d.strong }); }
    const c = low.match(CALLED); if (c) tries.push({ term: c[1] || c[2], rest: low, strong: true, called: true });
  }
  for (const t of tries) {
    let term = String(t.term).trim().toLowerCase().replace(/^(so|now|and|or|but|the|a|an|its|their|our|your|his|her)\s+/, "").replace(/^ו(?=[א-ת]{3,})/, "").replace(/[,.;:]+$/, "");
    // "the definition of an asset is …" defines the asset
    const of = term.match(/^(?:definition|meaning|idea|notion|concept) of (?:an?\s+|the\s+)?(.+)$/); if (of) term = of[1];
    term = term.replace(/(\s+(?:just|really|basically|simply|actually|here|then|now))+$/, "");   // "perfect market just means …"
    const first = term.split(" ")[0];
    if (/--|\d[a-z]|[a-z]\d/.test(term)) continue;   // a caption's typo ("one0"), a cut-off ("v--")
    if (!term || NOT_TERMS.has(term) || NOT_TERMS.has(first) || STOP.has(term) || term.split(" ").every((w) => STOP.has(w))) continue;
    if (VERBISH.has(first) || NUMBER_START.test(term) || /'s$/.test(first) && term.split(" ").length === 1) continue;
    if (he && /^(ה?(זה|הוא|היא|אני|אתם|אנחנו|הם|כל|מי|מה|למה|איך|כאן|שם|יש|אין|לא))$/.test(first)) continue;
    const rest = String(t.rest ?? "").split(/[.!?](?:\s|$)/)[0].trim();   // the first sentence only
    if (words(rest).length < (he ? 3 : 4)) continue;                     // "Virality is the result." is not a definition
    // "Glucose is the gold bar, ATP is the cash": two "X is Y" in one breath is a comparison, not a definition
    if (!t.strong && (raw.match(/\b(is|are|means)\b/gi) || []).length >= 2 && /,\s*\w+\s+(is|are|means)\s+/i.test(raw)) continue;
    if (!t.strong && /\b(like|as if)\b/i.test(rest.split(" ").slice(0, 4).join(" "))) continue;   // "… is like a …" is a picture
    if (/^(the|a|an) (classic|good|great|famous|typical|perfect) (one|example|case)\b/i.test(rest)) continue;   // "Vinegar is the classic one" = an example
    const abbr = t.abbr && /^[a-z0-9-]{2,12}$/i.test(t.abbr.trim()) && t.abbr.trim().split(" ").length === 1 ? t.abbr.trim() : null;
    return { term, abbr, strong: t.strong };
  }
  return null;
}

/** The parts' titles and every rule above read sentences; `lines` are the Mac's pieces. */
function termCards(sents, termHint = null) {
  const out = [];
  for (const s of sents) {
    // the course's own words said with a definition (context.js vocabTerm) when the plain rules find nothing
    const t = termOf(s.text) || termHint?.(s.text); if (!t) continue;
    // "This r is often called the opportunity cost of capital. It's called the interest rate. It's called …": one
    // thing with several names = one card (its other names ride along)
    const prev = out.at(-1);
    if (prev && s.t_ms - prev.t_ms <= 30_000 && /^(?:(?:it'?s|it is|they'?re|this is)\s+)?(?:also\s+)?(?:called|known as|sometimes called)\b/i.test(lead(s.text))) {
      (prev.names ??= []).push(t.term); continue; }
    // the first definition stays: "k-factor above one" after "k-factor", "alpha" after "significance level (alpha)"
    if (out.some((c) => c.term === t.term || c.term.includes(t.term) || c.alias === t.term || (t.abbr && t.abbr === c.term)
      || (t.term.startsWith(c.term + " ") && QUALIFIER.test(t.term.slice(c.term.length + 1))))) continue;
    const shown = t.abbr && t.abbr.length <= 6 ? t.abbr.toUpperCase() : t.abbr;
    out.push({ kind: "term", id: cid("term", s), t_ms: s.t_ms, segment_id: s.segment_id, term: t.term, alias: t.abbr || null, title: cap(t.term) + (shown ? ` (${shown})` : ""), quote: clip(s.text, 280) });
  }
  // how often each term comes back later in the lecture
  for (const c of out) { const k = terms(c.term); c.mentions = sents.filter((s) => s.t_ms > c.t_ms && k.every((w) => terms(s.text).includes(w))).map((s) => s.t_ms); }
  return out;
}
// "k-factor above one" is the k-factor again; "גמישות קשתית" is a new term
const QUALIFIER = /^(above|below|over|under|of|than|in|for|with|at|is|greater|less|bigger|smaller|higher|lower|one|two|zero|\d|מעל|מתחת|גדולה|קטנה|של|ב|כש)\b/i;
const cid = (kind, s) => `${kind}:${s.segment_id}${s.k ? `-${s.k}` : ""}`;
const worked = (s) => /^(if|say|suppose|אם|נניח)\b/i.test(lead(s)) && (s.match(new RegExp(NUMWORD.source, "gi")) || []).length >= 2;
function exampleCards(sents) {
  const out = [];
  let lastAt = -9;
  for (const [i, s] of sents.entries()) {
    const text = lead(s.text);
    if (!EXAMPLE.test(s.text) && !EXAMPLE_LEAD.test(text) && !worked(s.text)) continue;
    if (i - lastAt <= 2) { lastAt = i; continue; }   // "Let's do an example." + "Say you have …": the same example goes on
    lastAt = i;
    let title = text.replace(/^(?:let'?s (?:do|take|look at|try) an? (?:quick )?example[^.:,]*[.:,]?\s*)/i, "").replace(/^(for example|for instance|e\.g\.)[,:]?\s*/i, "")
      .replace(/^(לדוגמה|לדוגמא|למשל)[,:]?\s*/, "");
    if (words(title).length < 4 && sents[i + 1]) title = sents[i + 1].text;   // "Let's do an example." → the next sentence says which
    const facts = sents.slice(i + 1).filter((x) => x.t_ms - s.t_ms <= 2 * MIN && NUMWORD.test(x.text) && !ASKS.test(x.text) && !TODO.test(x.text) && !EXAM.test(x.text)).slice(0, 3);
    out.push({ kind: "example", id: cid("ex", s), t_ms: s.t_ms, segment_id: s.segment_id, title: clip(cap(title), 120), facts: facts.map((f) => ({ t_ms: f.t_ms, segment_id: f.segment_id, text: f.text })) });
  }
  return out;
}
/** Two sentences ≥ 3 minutes apart sharing a run of ≥ 4 words (≥ 2 of them content words — not "going to talk
 *  about") = the lecturer said it twice. `keep(phrase)` can ask for more (the course's words: context.js). Fast on a
 *  90-minute lecture: only sentence pairs that share a 4-word run are compared. */
const TALK = new Set(["going", "talk", "talking", "want", "think", "know", "look", "come", "get", "make", "say", "said", "mean", "need", "thing", "things",
  "way", "actually", "lot", "little", "bit", "kind", "sort", "right", "point", "question", "time", "next", "last", "week", "lecture", "lectures", "today",
  "class", "back", "first", "sure", "something", "everybody", "anybody", "somebody", "really", "course", "able", "tell", "show", "start", "use", "doing", "done"]);
function repeats(sents, keep = null) {
  const out = [];
  const toks = sents.map((s) => words(s.text));
  const seen = new Map();   // 4-word run → the sentences it is in
  const cand = new Map();   // j → earlier i's sharing a run
  toks.forEach((ws, j) => {
    for (let x = 0; x + 4 <= ws.length; x++) {
      const k = ws.slice(x, x + 4).join(" "), at = seen.get(k);
      if (at) for (const i of at) if (sents[j].t_ms - sents[i].t_ms >= 3 * MIN) { const c = cand.get(j) || new Set(); c.add(i); cand.set(j, c); }
      if (!at) seen.set(k, [j]); else if (at.at(-1) !== j) at.push(j);
    }
  });
  for (const [j, is] of [...cand].sort((a, b) => a[0] - b[0])) for (const i of [...is].sort((a, b) => a - b)) {
    if (TODO.test(sents[i].text) || TODO.test(sents[j].text)) continue;   // "… is due on …" every week is not an exam hint
    if (/\?["”]?\s*$/.test(sents[i].text) || /\?["”]?\s*$/.test(sents[j].text)) continue;   // a question asked twice isn't a hint
    const a = toks[i], b = toks[j]; let best = [];
    for (let x = 0; x < a.length; x++) for (let y = 0; y < b.length; y++) {
      let k = 0; while (x + k < a.length && y + k < b.length && a[x + k] === b[y + k]) k++;
      if (k > best.length) best = a.slice(x, x + k);
    }
    const content = best.filter((w) => !STOP.has(w) && !TALK.has(w) && !/^\d/.test(w));
    if (best.length >= 4 && content.length >= 2 && (!keep || keep(best.join(" "))) && !out.some((r) => r.j === j))
      out.push({ i, j, phrase: best.join(" ") });
  }
  return out;
}
function examCards(sents, keep = null) {
  const out = [], rep = repeats(sents, keep);
  for (const [k, s] of sents.entries()) {
    // "who knows the worst way to study for the exam?" asks the room; it doesn't flag anything
    let r = rep.find((x) => x.j === k);
    const cue = EXAM.test(lead(s.text)) && !EXAM_NOT.test(s.text) && !/\?["”]?\s*$/.test(s.text);
    // the same idea said a third, fourth, fifth time is the hint already on the board, not a new one
    if (r && !cue) { const cw = (p) => terms(p).filter((w) => !TALK.has(w)), mine = cw(r.phrase);
      if (out.some((e) => e.phrase && cw(e.phrase).filter((w) => mine.includes(w)).length >= Math.min(2, mine.length))) r = null; }
    if (!cue && !r) continue;
    const prev = out.at(-1);
    if (prev && k - prev.k <= 2) { if (r && !prev.earlier) Object.assign(prev, { why: "both", phrase: r.phrase, earlier: { t_ms: sents[r.i].t_ms, segment_id: sents[r.i].segment_id, text: sents[r.i].text } }); continue; }
    // a bare cue ("שימו לב.", "Write this down.", "This will be on the exam.") carries what it points at: the next
    // sentence after "pay attention / write this down", else the one before
    let quote = s.text;
    if (cue && words(s.text).length < 5) { const fwd = /^(שימו לב|תרשמו|תקשיבו|note|write (this|that) down|listen|remember)/i.test(lead(s.text));
      const o = sents[fwd ? k + 1 : k - 1]; if (o) quote = fwd ? `${s.text} ${o.text}` : `${o.text} ${s.text}`; }
    out.push({ kind: "exam", id: cid("exam", s), k, t_ms: s.t_ms, segment_id: s.segment_id, quote: clip(quote, 280),
      why: cue && r ? "both" : cue ? "said" : "twice", phrase: r?.phrase || null, earlier: r ? { t_ms: sents[r.i].t_ms, segment_id: sents[r.i].segment_id, text: sents[r.i].text } : null });
  }
  return out;
}
/** Explained again later = a sentence after `t` that repeats the topic's words, or says "let me say it again". */
function answerFor(sents, t, topic, until = Infinity) {
  const after = sents.filter((s) => s.t_ms > t && s.t_ms <= until);
  const score = (s) => topic.filter((w) => terms(s.text).includes(w)).length + (AGAIN.test(s.text) ? 2 : 0);
  const best = after.map((s) => [s, score(s)]).filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1] || a[0].t_ms - b[0].t_ms)[0];
  return best ? { t_ms: best[0].t_ms, segment_id: best[0].segment_id, text: best[0].text } : null;
}
/** Single taps (tests) → moments like the server's: one per 30 s window, shown once ≥ 2 taps. */
function tapsToMoments(taps) {
  const by = new Map(); for (const t of taps) { const b = Math.floor(t.t_ms / 30_000); by.set(b, (by.get(b) || 0) + 1); }
  const out = []; let cur = null;
  for (const [b, n] of [...by].sort((x, y) => x[0] - y[0])) {
    if (cur && b * 30_000 - cur.t_ms <= 60_000) cur.count += n; else { cur = { t_ms: b * 30_000, count: n }; out.push(cur); }
  }
  return out.filter((m) => m.count >= 2);
}
function questionCards(sents, { lost = [], lostMoments = null, questions = [], now = Infinity }) {
  const out = [];
  const at = (t) => sents.filter((s) => s.t_ms <= t).at(-1);
  // the lecturer asks the room: a cue ("does anyone know …?"), or a question a student answered ("No, exactly, …")
  for (const [i, s] of sents.entries()) {
    if (!/\?["”]?\s*$/.test(s.text)) continue;
    let nx = sents[i + 1] && sents[i + 1].t_ms - s.t_ms <= 60_000 && ANSWERED.test(lead(sents[i + 1].text).replace(/^(okay|ok)[,\s]+/i, "")) && !/\?\s*$/.test(sents[i + 1].text) ? sents[i + 1] : null;
    // a real room: the question, "Anybody know?", "Yeah?", a student's answer, then the lecturer's "Exactly." (≤ 4 sentences, 45 s)
    if (!nx) nx = sents.slice(i + 2, i + 6).find((x) => x.t_ms - s.t_ms <= 45_000 && PRAISE.test(lead(x.text).replace(/^(okay|ok)[,\s]+/i, ""))) || null;
    if (!ASKS.test(s.text) && !(nx && /^(no|yes|right|exactly|correct|that'?s right|precisely|נכון|בדיוק|לא|כן)\b[,!. ]?/i.test(lead(nx.text)))) continue;
    if (words(s.text).length < 3 && !ASKS.test(s.text)) continue;   // "Yeah?", "What?" — someone in the room, not a question to it
    const last = out.at(-1);
    if (last && s.t_ms - last.t_ms <= 30_000) { if (!last.answer && nx) last.answer = { t_ms: nx.t_ms, segment_id: nx.segment_id, text: nx.text }; continue; }
    if (!realAnswer(s.text, nx?.text)) continue;   // "And why would they do that?" → "Exactly." is no card
    out.push({ kind: "asked", id: cid("asked", s), t_ms: s.t_ms, segment_id: s.segment_id, quote: clip(s.text, 280),
      answer: nx ? { t_ms: nx.t_ms, segment_id: nx.segment_id, text: nx.text } : null, later: !!nx && LATER.test(nx.text) });
  }
  // "I'm lost" moments: the server's anonymous counts per 30 s (≥ 2 people) — or, in tests, single taps counted here.
  // Neighbouring moments within a minute are one card (the larger count: they may be the same people).
  const moments = lostMoments ? [...lostMoments].filter((x) => x.t_ms <= now && x.count >= 2).sort((a, b) => a.t_ms - b.t_ms)
    : tapsToMoments([...lost].filter((x) => x.t_ms <= now));
  for (let k = 0; k < moments.length;) {
    let e = k, n = moments[k].count; while (e + 1 < moments.length && moments[e + 1].t_ms - moments[k].t_ms <= 60_000) { e++; n = Math.max(n, moments[e].count); }
    const s = at(moments[k].t_ms + 29_999);
    if (s) out.push({ kind: "lost", id: cid("lost", s), t_ms: moments[k].t_ms, segment_id: s.segment_id, count: n, quote: clip(s.text, 280),
      answer: answerFor(sents, moments[e].t_ms + 30_000, terms(s.text)) });
    k = e + 1;
  }
  // a classmate's question on the board (no name): answered when a later line covers its words or the moment's topic
  for (const q of questions) {
    if (q.t_ms > now) continue;
    const s = at(q.t_ms), topic = [...new Set([...terms(q.text), ...(s ? terms(s.text) : [])])];
    out.push({ kind: "question", id: `q:${q.id}`, t_ms: q.t_ms, segment_id: s?.segment_id ?? null, text: q.text, mine: !!q.mine,
      answer: answerFor(sents, q.t_ms, topic), still: q.still || 0 });
  }
  return out;
}
function todoCards(sents) {
  const out = [];
  for (const s of sents) {
    const prev = out.at(-1), item = { t_ms: s.t_ms, segment_id: s.segment_id, text: s.text };
    // a sentence right after a to-do that only adds detail ("Use real numbers…") belongs to it
    if (!TODO.test(s.text) || EXAM_NOT.test(s.text)) { if (prev && s.t_ms - prev.last <= 60_000 && /\b(use|make sure|include|guesses|at most|at least|bring)\b/i.test(s.text)) { prev.items.push(item); prev.last = s.t_ms; } continue; }
    if (prev && s.t_ms - prev.last <= 90_000) { prev.items.push(item); prev.last = s.t_ms; continue; }
    out.push({ kind: "todo", id: cid("todo", s), t_ms: s.t_ms, segment_id: s.segment_id, last: s.t_ms, items: [item] });
  }
  return out;
}

// ── parts: when the lecturer moves on (or the slide changes), at least every 8 minutes ────────────────────────────
// The lecturer moves on: "Now, …", "Let's look at …", "Stage two", "Okay, how fast is …?" (English + Hebrew).
const SHIFT = /^(?:(?:okay|ok|so|alright|right|and|well|good)[,\s]+)*(?:now\b|next,|moving on|let'?s (?:move on|talk about|turn to|look at|get to|get into|switch|start with|go to)|the next (?:topic|part|thing|stage|step)|(?:stage|part|step) (?:one|two|three|four|five|\d)\b|the (?:second|third|other|last) (?:thing|part|idea|topic|big)|one (?:more|last) thing|today,? (?:we|is|it'?s)|for next week|to sum up|in summary|to wrap up|so if you remember one thing|so what happens when)/i;
const SHIFT_Q = /^(?:okay|ok|alright|now|so)[,\s]+(?:how|what|why|where|when)\b[^?]{0,80}\?$/i;
const SHIFT_HE = /^(?:אוקיי,?\s+|טוב,?\s+|אז\s+|ו)?(?:עכשיו|נעבור|בואו נדבר|בואו נסתכל|הנושא הבא|היום נדבר|היום אנחנו|לסיכום|לשבוע הבא|ודבר אחרון|דבר אחרון|אז איך)/;
const STRONG = /\b(moving on|next topic|let'?s move on|stage (?:one|two|three|\d)|part (?:two|three|\d))\b|(נעבור ל|הנושא הבא)/i;
export const MIN_CHAPTER_MS = 150_000;
/** The shortest part a weak cue ("Now, …") may start at `t`: 45 s early in a lecture, growing with it (t / 5) up to
 *  6 minutes — a lecturer who says "now" every two minutes gets ~19 parts in 90 minutes, not 45. A strong cue ("let's
 *  move on", "stage two") may start a part after 30 s. */
export const minPartMs = (t) => Math.min(6 * MIN, Math.max(45_000, t / 5));

/** Where part `i`'s column starts on a whiteboard `width` wide: left to right in English, right to left in Hebrew (the
 *  first part on the right, like a Hebrew page). `col`/`gap`/`pad` = the map's column width, gap and margin. */
export function columnX(i, { lang = "en", width, col, gap, pad }) {
  return lang === "he" ? width - pad - col - i * (col + gap) : pad + i * (col + gap);
}
/** The span (x, w) of parts `from`…`to` on the same whiteboard, for the camera. */
export function columnSpan(from, to, o) {
  const a = columnX(from, o), b = columnX(to, o), x = Math.min(a, b);
  return { x, w: Math.max(a, b) + o.col - x };
}

/** Parts of sentences (or of lines: anything with { t_ms, text }). Decided from what came before only, so a part never
 *  changes once the next one has started (the AI's summary of it stays valid). */
export function chapters(lines, focus = []) {
  const segs = [...lines].sort((a, b) => a.t_ms - b.t_ms);
  const cuts = [...focus].sort((a, b) => a.t_ms - b.t_ms);
  const out = []; let cur = null;
  for (const s of segs) {
    const f = cuts.filter((c) => c.t_ms <= s.t_ms + 15_000).at(-1) || null;
    const newFocus = cur && f && f !== cur.focus && cur.lines.length >= 2;
    const tooLong = cur && s.t_ms - cur.t_ms >= MAX_CHAPTER_MS && cur.lines.length >= 2;
    const text = String(s.text || ""), age = cur ? s.t_ms - cur.t_ms : 0;
    const cue = SHIFT.test(text) || SHIFT_HE.test(text) || SHIFT_Q.test(text);
    const moves = cur && !cuts.length && cue && cur.lines.length >= 3 && (age >= minPartMs(s.t_ms) || (STRONG.test(text) && age >= 30_000));
    if (!cur || newFocus || tooLong || moves) { cur = { t_ms: s.t_ms, focus: f, lines: [] }; out.push(cur); }
    cur.lines.push(s);
  }
  return out;
}
function bestLine(lines) {
  const tf = new Map(); for (const s of lines) for (const w of terms(s.text)) tf.set(w, (tf.get(w) || 0) + 1);
  let best = lines[0], score = -1;
  for (const s of lines) { const ws = terms(s.text); const c = ws.reduce((a, w) => a + (tf.get(w) || 0), 0) / Math.max(4, ws.length)
    + (EXAM.test(s.text) ? 3 : 0) + (/\b(key|important|remember)\b/i.test(s.text) ? 1.5 : 0) - (/\?$/.test(s.text) ? 1 : 0) + (termOf(s.text) ? 2 : 0);
    if (c > score) { best = s; score = c; } }
  return best;
}

/**
 * input: { lines, focus, drops, lost, questions, ai, now, live }
 *   ai = { [chapterStartSegmentId]: { title, gist, sources: [segment_id…] } } — the built-in AI's wording, used only when
 *        every source is one of that part's lines (else the rules' wording stays).
 * → { chapters: [{ id, t_ms, end_ms, title, gist, by: 'ai'|'rules', open, cards: [...] }], counts }
 */
export function buildBoard({ lines = [], focus = [], drops = [], lost = [], lostMoments = null, questions = [], ai = {}, now = Infinity, live = false,
  termHint = null, extraCards = [], repeatKeep = null } = {}) {
  const segs = lines.filter((s) => s.t_ms <= now).sort((a, b) => a.t_ms - b.t_ms);
  const sents = sentences(segs);
  const parts = chapters(sents, focus.filter((f) => f.t_ms <= now));
  const rulesExam = examCards(sents, repeatKeep);
  // cards from the course's material (context.js: a slide's key line said aloud) — not where the rules already have one
  const extra = extraCards.filter((c) => c.t_ms <= now && !(c.kind === "exam" && rulesExam.some((e) => Math.abs(e.t_ms - c.t_ms) <= 60_000)));
  const all = [...termCards(sents, termHint), ...exampleCards(sents), ...rulesExam, ...extra, ...questionCards(sents, { lost, lostMoments, questions, now }), ...todoCards(sents),
    ...drops.filter((d) => d.t_ms <= now).map((d) => ({ kind: "drop", id: `drop:${d.id}`, t_ms: d.t_ms, segment_id: null, drop: d }))];
  // an exam flag on (or right after) a term's sentence marks the term instead of making a second card
  for (const e of all.filter((c) => c.kind === "exam")) { const t = all.find((c) => c.kind === "term" && (c.segment_id === e.segment_id && c.id.split(":")[1] === e.id.split(":")[1])); if (t) { t.exam = e.why; e.merged = true; } }
  // a to-do sentence is not also an exam hint ("the midterm is on …")
  for (const e of all.filter((c) => c.kind === "exam" && !c.merged)) if (all.some((c) => c.kind === "todo" && c.items.some((x) => x.segment_id === e.segment_id && x.t_ms === e.t_ms)) && e.why === "said" && !/\b(exam|final|midterm|test)\b.*\b(on|about)\b/i.test(e.quote) ) e.merged = true;
  const cards = all.filter((c) => !c.merged);
  const chs = parts.map((p, i) => {
    const end = parts[i + 1]?.t_ms ?? Infinity, ids = new Set(p.lines.flatMap((s) => s.ids || [s.segment_id]));
    const best = bestLine(p.lines);
    const a = ai[p.lines[0].segment_id] || ai[p.t_ms];
    const ok = a && a.title && (a.sources || []).length && a.sources.every((x) => ids.has(x));
    const open = live && i === parts.length - 1;
    return {
      id: `ch:${p.lines[0].segment_id}`, t_ms: p.t_ms, end_ms: end, open, n: i + 1, unit: p.focus?.unit ?? null,
      // the slide's own title wins (the lecturer's words); the AI names parts without a slide and writes every gist
      // (a topic that runs past 8 minutes: its next part is named by the AI or the rules, not the same slide title again)
      title: (i && parts[i - 1].focus === p.focus ? null : p.focus?.label) || (ok ? a.title : rulesTitle(i, cards.filter((c) => c.t_ms >= p.t_ms && c.t_ms < end), best)),
      gist: ok && a.gist ? a.gist : clip(best.text, 160), gist_segment_id: ok ? a.sources[0] : best.segment_id,
      by: ok ? "ai" : "rules",
      cards: cards.filter((c) => c.t_ms >= (i === 0 ? -Infinity : p.t_ms) && c.t_ms < end).sort((x, y) => x.t_ms - y.t_ms),
    };
  });
  const count = (k) => cards.filter((c) => c.kind === k).length;
  return { chapters: chs, counts: { terms: count("term"), examples: count("example"), exam: count("exam") + cards.filter((c) => c.exam).length,
    questions: count("question") + count("lost") + count("asked"), open: cards.filter((c) => ["question", "lost"].includes(c.kind) && !c.answer).length, todo: count("todo"), drops: count("drop") } };
}

// A part's name without the AI: its first term, else "An example", else the line that best says it, short.
function rulesTitle(i, cards, best) {
  const t = cards.find((c) => c.kind === "term"); if (t) return t.title;
  if (cards.some((c) => c.kind === "example")) return HE.test(best.text) ? "דוגמה" : "An example";
  const e = cards.find((c) => c.kind === "exam" && c.phrase); if (e) return cap(clip(e.phrase.replace(/^(so |again |the key is |the )+/i, ""), 44));
  if (cards.some((c) => c.kind === "todo") && i > 0) return HE.test(best.text) ? "לפעם הבאה" : "For next time";
  return i === 0 ? (HE.test(best.text) ? "פתיחה" : "Opening") : cap(clip(lead(best.text).replace(/[.:]$/, ""), 44));
}

/**
 * The after-class recap built from the map (J22): what each part was about (the AI's one-line summary when it wrote one),
 * its key points (the terms with the lecturer's definition, the examples), then "likely on the exam" and "to do" —
 * every point with its minute. → { headline, parts: [{ title, t_ms, gist, points: [{ text, t_ms }] }], exam, todo, text }
 */
export function mapRecap(board, { lang = "en", title = "", className = "" } = {}) {
  const he = lang === "he";
  const W = he ? { exam: "כנראה במבחן", todo: "לעשות", ex: "דוגמה", parts: "נושאים" } : { exam: "Likely on the exam", todo: "To do", ex: "Example", parts: "Topics" };
  const parts = board.chapters.map((c) => ({ title: c.title, t_ms: c.t_ms, gist: c.gist, by: c.by,
    points: c.cards.flatMap((x) => x.kind === "term" ? [{ t_ms: x.t_ms, text: `${x.title}: ${defOf(x)}` }]
      : x.kind === "example" ? [{ t_ms: x.t_ms, text: `${W.ex}: ${x.title}${x.facts.length ? " — " + x.facts.map((f) => clip(f.text, 90)).join(" ") : ""}` }] : []).slice(0, 4) }));
  const exam = board.chapters.flatMap((c) => c.cards.filter((x) => x.kind === "exam" || x.exam))
    .map((x) => ({ t_ms: x.t_ms, text: x.kind === "term" ? `${x.title}: ${defOf(x)}` : clip(x.quote, 200) }));
  const todo = board.chapters.flatMap((c) => c.cards.filter((x) => x.kind === "todo")).flatMap((x) => x.items).map((x) => ({ t_ms: x.t_ms, text: clip(x.text, 160) }));
  const headline = [className, title].filter(Boolean).join(": ");
  const text = [headline, `${W.parts}: ${parts.map((p) => p.title).join(" · ")}`,
    ...parts.flatMap((p) => [`${p.title} (${fmt(p.t_ms)}): ${p.gist}`, ...p.points.map((x) => `- ${x.text} (${fmt(x.t_ms)})`)]),
    ...(exam.length ? [`${W.exam}:`, ...exam.map((x) => `- ${x.text} (${fmt(x.t_ms)})`)] : []),
    ...(todo.length ? [`${W.todo}:`, ...todo.map((x) => `- ${x.text} (${fmt(x.t_ms)})`)] : [])].join("\n");
  return { headline, parts, exam, todo, text };
}
/**
 * The same recap in the shape the class's server keeps (ch_live_recap_save; classhub/live/recap.mjs `recapForSave`), so
 * the recap everyone sees can be the map's: each part = a chapter (its title + the AI's one-line summary, else the line
 * that best says it, then its terms in the lecturer's words, an example, the to-dos said in it), "likely on the exam" first among the key moments, then the
 * terms. Every time points at a real transcript line (the piece the sentence starts in), as the server checks.
 */
export function mapRecapForSave(board, { lang = "en", title = "", className = "", lines = [] } = {}) {
  const he = lang === "he", r = mapRecap(board, { lang, title, className });
  const chapters = board.chapters.slice(0, 30).map((c) => {
    const ts = [...c.cards.filter((x) => x.kind === "term").slice(0, 3).map((x) => `${x.title}: ${clip(defOf(x), 150)}`),
      ...c.cards.filter((x) => x.kind === "example").slice(0, 1).map((x) => `${he ? "דוגמה" : "Example"}: ${clip(x.title, 120)}`),
      ...c.cards.filter((x) => x.kind === "todo").flatMap((x) => x.items).slice(0, 2).map((x) => `${he ? "לעשות" : "To do"}: ${clip(x.text, 120)}`)];
    return { t_ms: c.t_ms, segment_id: sid(c.id.slice(3)), title: clip(c.title, 80), summary: clip([c.gist, ...ts].join(" "), 590),
      drop_ids: c.cards.filter((x) => x.kind === "drop").map((x) => x.drop.id).slice(0, 20) };
  });
  const moments = [
    ...board.chapters.flatMap((c) => c.cards.filter((x) => x.kind === "exam" || x.exam)).map((x) => ({ x, why: "exam" })),
    ...board.chapters.flatMap((c) => c.cards.filter((x) => x.kind === "term" && !x.exam)).map((x) => ({ x, why: "flagged" })),
  ].slice(0, 10).sort((a, b) => a.x.t_ms - b.x.t_ms)
    .map(({ x, why }) => ({ t_ms: x.t_ms, segment_id: sid(x.segment_id), text: clip(x.kind === "term" ? `${x.title}: ${defOf(x)}` : x.quote, 200), why }));
  const last = lines.at(-1);
  return { lang: he ? "he" : "en", made_by: board.chapters.some((c) => c.by === "ai") ? "ai" : "extractive",
    headline: clip(r.headline || (he ? "סיכום ההרצאה" : "Lecture recap"), 160), summary: clip(board.chapters.map((c) => c.title).join(" · "), 600),
    chapters, key_moments: moments, drop_ids: chapters.flatMap((c) => c.drop_ids).slice(0, 20),
    stats: { lines: lines.length, drops: board.counts.drops, minutes: last ? Math.round((last.end_ms ?? last.t_ms) / MIN) : 0 } };
}

const sid = (v) => (/^\d+$/.test(String(v)) ? Number(v) : v);   // the server's ids are numbers; the demo's are "s12"
// A term's definition in the lecturer's words: the sentence, without the opener ("So, …").
const defOf = (x) => clip(lead(x.quote), 200);

/** The study sheet after class: the same board as plain text (Markdown), every line with its lecture minute. */
export function studySheet(board, { title = "Lecture", className = "" } = {}) {
  const out = [`# ${className ? className + " · " : ""}${title}`, ""];
  const ex = board.chapters.flatMap((c) => c.cards.filter((x) => x.kind === "exam" || x.exam));
  if (ex.length) { out.push("## Likely on the exam"); for (const e of ex) out.push(`- ${e.kind === "term" ? `${e.title}: ${e.quote}` : e.quote} (${fmt(e.t_ms)})`); out.push(""); }
  for (const c of board.chapters) {
    out.push(`## ${c.n}. ${c.title} (${fmt(c.t_ms)})`, c.gist, "");
    for (const x of c.cards) {
      if (x.kind === "term") out.push(`- **${x.title}** — ${x.quote} (${fmt(x.t_ms)})`);
      if (x.kind === "example") { out.push(`- Example: ${x.title} (${fmt(x.t_ms)})`); for (const f of x.facts) out.push(`  - ${f.text} (${fmt(f.t_ms)})`); }
      if (x.kind === "question" || x.kind === "lost") out.push(`- ${x.kind === "lost" ? `${x.count} people were lost at: “${x.quote}”` : `Question: ${x.text}`} → ${x.answer ? `explained at ${fmt(x.answer.t_ms)}: ${x.answer.text}` : "still open"}`);
      if (x.kind === "asked") out.push(`- The lecturer asked: ${x.quote}${x.answer ? ` → ${x.answer.text}` : ""}`);
      if (x.kind === "todo") for (const t of x.items) out.push(`- To do: ${t.text} (${fmt(t.t_ms)})`);
      if (x.kind === "drop") out.push(`- ${x.drop.kind === "slide" ? "Slide" : x.drop.kind === "link" ? "Link" : "Note"}: ${x.drop.title}${x.drop.url ? ` ${x.drop.url}` : ""} (${fmt(x.t_ms)})`);
    }
    out.push("");
  }
  return out.join("\n").trim() + "\n";
}
