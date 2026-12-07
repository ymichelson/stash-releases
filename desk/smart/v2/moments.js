// The moment catalogue (classhub/DECISIONS.md J26; plain list + how to add one: docs/classhub/MOMENTS.md).
//
// A "moment" is something a good teaching assistant would notice DURING a lecture and put on the board: a definition,
// a worked example, "this will be on the exam", a contrast, a list being counted out, the room getting lost… Each one
// is one entry here — data, not code scattered in the board:
//
//   id        stable name (tests, MOMENTS.md, telemetry-free logs)
//   name      what it is, in plain words (+ he)
//   trigger   when it fires, in plain words (MOMENTS.md shows this)
//   needs     the evidence it reads: transcript · lost (the class's "I'm lost" taps) · questions (the class's questions)
//             · syllabus · slides
//   form      the board form it produces (the board knows how to draw each form: board-v2.js FORMS)
//   slot      where it goes: flow (the middle of the board) · keep (the right column: exam, to-dos, questions, read at
//             home) · timeline (across the top) · into (added to the block it belongs to) · mark (a highlight, no block)
//   prio      1–5. The board is quiet (J25/J26: "a little noisy" was the only complaint): a new block needs a gap since
//             the last one unless its prio ≥ 4; low-prio moments are dropped when the board is busy (director.js)
//   cooldown  lecture ms before the same moment may fire again
//   detect(c) → null | the piece ({ key, …form fields }); c = { s, i, S, lang, next(k), prev(k), ctx }
//   examples  the test cases (classhub/live/test/board-v2-moments.test.mjs runs every one): lines in, what must come out
//
// Pure and deterministic (no DOM, no network, no AI): every device builds the same board from the same transcript.
// Where an AI makes a moment better (plain words, a tidier definition), the rules' version is what everyone sees and
// the AI hook (director.js `polish`) is optional and off by default.
import { words, terms, clip, cap, tidy, lead, numbers, wordNumber, shared, overlap, HE } from "./words.js";
import { timeline } from "../forms.js";

const MIN = 60_000;
const t = (re) => (s) => re.test(s);

// ── shared cues ────────────────────────────────────────────────────────────────────────────────────────────────
const NOT_A_TERM = /^(את|זה|זאת|הוא|היא|הם|אז|כל|יש|אין|מה|וזה|כאן|ו?עכשיו|it|this|that|these|those|there|here|he|she|they|we|you|i|what|which|who|the (?:question|problem|deal|answer|idea|point|thing|reason|price|result|truth|key)|one|everything|nothing|something|that one|the same|the first|part|all|most|some)$/i;
const EXAM = /\b(?:(?:on|for|in) the (?:exam|final|midterm|test|quiz)|will be tested|exam question|you (?:need|have) to know|make sure you (?:know|understand|remember)|remember (?:this|that)(?: one)?(?: for the exam)?)\b|יהיה במבחן|במבחן|בבחינה|למבחן|תזכרו את זה|חייבים לדעת/i;
const TODO = /\b(?:for next (?:week|time|class)|homework|is due|due (?:on|next|by|monday|tuesday|wednesday|thursday|friday|a week)|deadline|problem set|submit|assignment|read (?:chapter|the (?:case|chapter|paper|article)))\b|לשבוע הבא|שיעורי בית|להגשה|להגיש|עד יום|תקראו את/i;
const WHEN = /\b(?:next|this) (?:monday|tuesday|wednesday|thursday|friday|week)|\bby (?:monday|tuesday|wednesday|thursday|friday)|\bnext week\b|\btomorrow\b|יום (?:ראשון|שני|שלישי|רביעי|חמישי|שישי) (?:הבא)?|בשבוע הבא|עד מחר/i;
const ASKS = /\b(?:who can tell me|can anyone|can anybody|can someone|does anyone know|any(?:one|body) know|who knows|any guesses|what do you think|why do you think|anyone\?|raise your hand)\b|מי יודע|מישהו יודע|מי יכול להגיד|מה אתם חושבים|למה לדעתכם/i;
const PRAISE = /^(?:exactly|that'?s (?:right|correct|it)|correct|precisely|right|yes|good|great|בדיוק|נכון|יפה|מצוין)\b[,.!\s]*/i;
const EXAMPLE = /\b(?:for example|for instance|let'?s say|say you|imagine|suppose|take the case|as an example|here'?s an example)\b|לדוגמה|לדוגמא|למשל|נניח ש|דמיינו/i;
const ONE_THING = /\b(?:if you remember one thing|the one thing to remember|the bottom line|the key takeaway|to sum (?:it )?up|in a nutshell|the big idea(?: here)? is)\b|אם תזכרו דבר אחד|בשורה התחתונה|לסיכום|השורה התחתונה/i;
const STRESS = /\b(?:the real (?:innovation|point|reason|lesson|change|story)|the (?:key|most important) (?:point|idea|thing|part)|i want to stress|let me repeat|notice that|this is crucial|the biggest change)\b|הנקודה החשובה|החידוש האמיתי|שימו לב ש|אני חוזר/i;
const CALLBACK = /\b(?:remember (?:last week|last time|when we|the|our)|as we saw|like we (?:said|saw)|we talked about|(?:last|previous) (?:week|lecture|class|time)|in lecture \d+|back in week \d+|earlier in the (?:course|semester))\b|כמו שראינו|בשבוע שעבר|בהרצאה הקודמת|זוכרים ש|דיברנו על/i;
const SKIP = /\b(?:read (?:this|that|it) at home|you(?:'ll| will| can) read (?:this|that|it|the rest)|i(?:'ll| will) skip|let'?s skip|skip (?:this|that|over)|we don'?t have time for|on your own time|it'?s in the slides|read it yourselves|not going to go through)\b|תקראו בבית|תקראו לבד|נדלג|אין לנו זמן ל|זה בשקפים/i;
const CONTRAST_HE = /^(.{6,}?)\s(?:לא|ולא)\s(.{3,}?)(?:,|\s)\s?אלא\s(.{3,})$/;
const SPEAK = /\b(said|says|told|laughed at it|laughed|joked|wrote|called it|announced|walked on stage and said)\b/;
const NAME = /([A-Z][a-z]+\s[A-Z][a-z]+)(?:\s(?:from|of|at)\s([A-Z][\w&]+))?/;
const NUMWORD_PLURAL = /\b(two|three|four|five|six|seven|2|3|4|5|6|7)\s+((?:[a-z]+\s)?(?:products|reasons|things|steps|ways|parts|stages|ideas|types|kinds|lessons|questions|problems|devices|factors|forces|rules|principles|options|mistakes))\b|(שתי|שני|שלוש|שלושה|ארבע|ארבעה|חמש|חמישה)\s+(סיבות|דברים|שלבים|דרכים|חלקים|מוצרים|רעיונות|סוגים|שאלות|בעיות|עקרונות)/i;
const ORDINAL = /^(?:first(?:ly)?|second(?:ly)?|third(?:ly)?|fourth|finally|lastly|ראשית|שנית|שלישית|ולבסוף)\b[,:]?\s*/i;
const FORMULA = /\b([A-Za-z][\w ]{0,30}?)\s(?:equals|is equal to|=)\s(.{3,80})|(.{2,40}?)\s(?:divided by|times|multiplied by)\s(.{2,40})|\bthe formula (?:is|for)\b|(.{2,40}?)\sשווה ל(.{2,60})/i;

/** The words a sentence and its continuation say (a sentence the Mac cut in two at a pause). */
const joined = (c, k = 1) => [c.s.text, ...Array.from({ length: k }, (_, j) => c.next(j + 1)?.text).filter(Boolean)].join(" ");
const ids = (...ss) => ss.filter(Boolean).flatMap((s) => s.ids || [s.segment_id]);

// ── the catalogue ──────────────────────────────────────────────────────────────────────────────────────────────
export const MOMENTS = [
  {
    id: "definition", name: "A definition is given", he: "הגדרה",
    trigger: "“X is …”, “what we call X is when …”, “X means …” — a term and its meaning in the lecturer's words",
    needs: ["transcript"], form: "term", slot: "flow", prio: 3, cooldown: 5_000,
    detect(c) {
      const s = lead(c.s.text);
      let m = s.match(/^(?:what we call |we call |so )?(?:an? |the )?([A-Za-z][\w&.'-]*(?:\s[\w&.'-]+){0,3}?)\s(?:is|are|means|refers to)\s((?:when|what|how|a|an|the|any|someone|something|basically)\b.{12,})$/i);
      if (m && /\bwhat we call\b/i.test(c.prev(1)?.text || "") && !m[1]) m = null;
      if (!m) { const w = s.match(/^(?:what we call|we call)\s([\w-]+(?:\s[\w-]+){0,2})\s(?:is|means)\s(.{12,})$/i); if (w) m = [w[0], w[1], w[2]]; }
      // the term was said at the end of the sentence before ("… it had better be us. What we call cannibalization" + "is when …")
      if (!m) { const p = c.prev(1)?.text.match(/(?:what we call|we call|is called|known as)\s([\w-]+(?:\s[\w-]+){0,2})$/i), d = s.match(/^(?:is|means)\s(.{12,})$/i); if (p && d) m = [s, p[1], d[1]]; }
      if (!m && HE.test(s)) { const h = s.match(/^(?:מה ש(?:נקרא|אנחנו קוראים)\s)?([א-ת"'-]+(?:\s[א-ת"'-]+){0,2})\s(?:זה|הוא|היא|הם|פירושו|פירושה)\s(.{12,})$/); if (h) m = h; }
      if (!m) return null;
      const term = m[1].trim().replace(/^(?:an?|the)\s/i, ""), def = tidy(m[2]);
      if (NOT_A_TERM.test(term) || words(term).length > 4 || words(def).length < 5 || /\b(?:I|you|we)\b/.test(term)) return null;
      if (/^(?:the|a|an)\s(?:same|other|only|first|biggest|real)\b/i.test(def) && words(def).length < 8) return null;
      return { key: `term:${terms(term).join(" ")}`, term: cap(term), def: clip(def.replace(/\.$/, ""), 220), evidence: ids(c.s) };
    },
    examples: [
      { lines: ["A carrier is the company that runs the mobile network and sells you the service, like AT&T or Verizon in the United States."], expect: { term: "Carrier" } },
      { lines: ["So if someone is going to kill the iPod, it had better be us. What we call cannibalization", "is when a company's new product takes sales away from its own existing product."], expect: { term: "Cannibalization" } },
      { lines: ["It is a rare decision for a company that is winning."], expect: null },
      { lang: "he", lines: ["ספק סלולרי הוא החברה שמפעילה את הרשת ומוכרת לכם את השירות."], expect: { term: "ספק סלולרי" } },
    ],
  },
  {
    id: "worked-example", name: "A worked example with numbers", he: "דוגמה עם מספרים",
    trigger: "“for example / let's say / imagine …” followed by at least two numbers; a share (“40 percent of …”) is drawn as a bar",
    needs: ["transcript"], form: "example", slot: "flow", prio: 2, cooldown: 60_000,
    detect(c) {
      if (!EXAMPLE.test(c.s.text)) return null;
      const text = joined(c, /[,:]$|\b(?:was|is|were|of|the)$/.test(c.s.text.trim()) ? 1 : 0), ns = numbers(text);
      const share = ns.find((n) => n.unit === "%" && n.value > 0 && n.value < 100);
      if (ns.length < 2 && !share) return null;
      const of = share && text.slice(share.index).match(/(?:percent|%)\s+of\s+([\w' ]{3,40}?)(?:[,.;]|$|\s(?:so|and|which))/i);
      return { key: `ex:${c.s.t_ms}`, title: clip(tidy(text.replace(EXAMPLE, "")), 150), nums: ns.map((n) => n.text),
        bar: share ? { pct: share.value, label: of ? cap(of[1].trim()) : "", of: of?.[1] } : null, evidence: ids(c.s, c.next(1)) };
    },
    examples: [
      { lines: ["For example, by 2006 the iPod was", "around forty percent of Apple's revenue, so a music player was carrying a computer company."], expect: { bar: { pct: 40 } } },
      { lines: ["For example, a student came to class late."], expect: null },
    ],
  },
  {
    id: "emphasis", name: "The lecturer stresses or repeats a point", he: "המרצה מדגיש",
    trigger: "“the real innovation / the key point / notice that …”, or the same phrase said twice within three minutes",
    needs: ["transcript"], form: "mark", slot: "mark", prio: 1, cooldown: 90_000,
    detect(c) {
      const st = c.s.text.match(STRESS);
      if (st) { const before = c.s.text.slice(0, st.index).replace(/[,\s]*(?:is|was)?\s*$/i, "").split(/[.;:,]/).filter((x) => words(x).length >= 2).pop()?.trim() || "";
        const phrase = words(before).length >= 2 ? before : c.s.text.slice(st.index + st[0].length).replace(/^\s*(?:is|was|:)?\s*/, "").split(/[,.;]/)[0];
        if (words(phrase).length >= 2) return { key: `em:${terms(phrase).join(" ")}`, phrase: clip(tidy(phrase), 90), why: st[0].toLowerCase(), evidence: ids(c.s) }; }
      // the same phrase (3+ content words in a row) said again within 3 minutes
      const mine = grams(c.s.text);
      for (let k = 1; k <= 8; k++) { const p = c.prev(k); if (!p || c.s.t_ms - p.t_ms > 3 * MIN) break;
        const hit = grams(p.text).find((g) => mine.includes(g)); if (hit) return { key: `em:${hit}`, phrase: hit, why: "said twice", evidence: ids(p, c.s) }; }
      return null;
    },
    examples: [
      { lines: ["That idea,", "the screen as software, is the real innovation, more than any single feature."], expect: { phrase: "The screen as software" } },
      { lines: ["The deal was simple."], expect: null },
    ],
  },
  {
    id: "exam", name: "“This will be on the exam”", he: "“זה יהיה במבחן”",
    trigger: "“on the exam / remember this one for the exam / you need to know …” — the claim that follows (or comes just before) goes in the exam card, with the minute",
    needs: ["transcript"], form: "exam", slot: "keep", prio: 5, cooldown: 15_000,
    detect(c) {
      const m = c.s.text.match(EXAM); if (!m) return null;
      let claim = c.s.text.slice(m.index + m[0].length).replace(/^[\s:,—-]+/, "").replace(/^(?:ש|כי|ש-)?(?:זה|את זה)?\s*[:,]?\s*/, "");
      if (words(claim).length < 5) claim = `${claim} ${c.next(1)?.text || ""}`.trim();
      if (words(claim).length < 5) claim = c.prev(1)?.text || "";
      // "… so the whole screen can become whatever the app needs. That idea," — stop at a dangling "That idea,"
      claim = claim.replace(/\s(?:That|This) (?:idea|point),?$/i, "").replace(/,\s*(?:and|so)$/i, "");
      if (words(claim).length < 5) return null;
      return { key: `exam:${c.s.t_ms}`, text: clip(tidy(claim), 200), said: clip(m[0], 40), evidence: ids(c.s, c.next(1)) };
    },
    examples: [
      { lines: ["This will be on the exam: the iPhone replaced the keyboard with software,", "so the whole screen can become whatever the app needs. That idea,"], expect: { text: /replaced the keyboard with software/ } },
      { lines: ["The exam is on Thursday."], expect: null },
      { lang: "he", lines: ["זה יהיה במבחן: האייפון החליף את המקלדת בתוכנה, והמסך כולו נהיה מה שהאפליקציה צריכה."], expect: { text: /החליף את המקלדת/ } },
    ],
  },
  {
    id: "contrast", name: "A contrast or comparison", he: "השוואה / ניגוד",
    trigger: "“not X, but Y”, “X, not Y”, “unlike X …”, “whereas”, “they judged it as X, and the real fight was Y” → two sides",
    needs: ["transcript"], form: "compare", slot: "flow", prio: 3, cooldown: 90_000,
    detect(c) {
      const s = lead(c.s.text).replace(/[.!]$/, ""); let a, b, ha = "Not", hb = "But";
      let m = s.match(/^(.*?)\bwas not (?:the |a )?(.{3,40}?),\s*(?:it was|but) (?:the |a )?(.{3,60})$/i);
      if (m) { a = m[2]; b = m[3]; }
      if (!m && (m = s.match(/\b(?:as|like) an? (.{3,30}?),\s*not (?:as )?an? (.{3,30})$/i))) { a = m[2]; b = m[1]; }
      if (!m && (m = s.match(/\bunlike ([\w ]{3,30}?),\s*(.{8,90})$/i))) { a = m[1]; b = m[2]; ha = cap(m[1]); hb = "This one"; }
      if (!m && (m = s.match(/^(.{6,80}?),?\s*whereas\s(.{6,80})$/i))) { a = m[1]; b = m[2]; ha = "On one side"; hb = "On the other"; }
      if (!m && (m = s.match(/judged it as (\w+),?\s*and the real (?:fight|game|change|story) was (?:about )?(.{3,50})$/i))) { a = m[1]; b = m[2]; ha = "They saw"; hb = "The real fight"; }
      if (!m && HE.test(s) && (m = s.match(CONTRAST_HE))) { a = m[2]; b = m[3]; ha = "לא"; hb = "אלא"; }
      if (!m && HE.test(s) && (m = s.match(/בניגוד ל(.{3,30}?),\s*(.{8,90})$/))) { a = m[1]; b = m[2]; ha = m[1]; hb = "כאן"; }
      if (!a || !b || words(a).length < 1 || words(b).length < 1) return null;
      return { key: `cmp:${terms(a + " " + b).slice(0, 4).join(" ")}`, a: { h: ha, text: clip(tidy(a), 70) }, b: { h: hb, text: clip(tidy(b), 90) }, line: clip(tidy(s), 160), evidence: ids(c.s) };
    },
    examples: [
      { lines: ["Now, the biggest change was not the phone,", "it was the store."], expect: { a: { text: "Phone" }, b: { text: "Store" } } },
      { lines: ["I want to tell it as a business story, not as a gadget story."], expect: { a: { text: "Gadget story" }, b: { text: "Business story" } } },
      { lines: ["They judged it as hardware, and the real fight was about software and apps."], expect: { a: { text: "Hardware" } } },
      { lines: ["The phone was not cheap."], expect: null },
    ],
  },
  {
    id: "cause-effect", name: "A cause → effect chain", he: "סיבה ← תוצאה",
    trigger: "“X, so Y”, “because”, “which led to”, “as a result”, “that is why” — both sides at least three words; links that follow on join the chain",
    needs: ["transcript"], form: "chain", slot: "flow", prio: 2, cooldown: 120_000,
    detect(c) {
      const s = lead(c.s.text).replace(/[.!]$/, "");
      const m = s.match(/^(.{12,}?),?\s(?:so|so that|which led to|and as a result|as a result|that is why|therefore|which meant)\s(.{12,})$/i)
        || s.match(/^(.{12,}?),?\s(?:ולכן|ובגלל זה|כך ש|מה שהוביל ל)\s?(.{10,})$/);
      if (!m) return null;
      const a = m[1].split(/[.;:]/).pop(), b = m[2].split(/[.;]/)[0];
      if (words(a).length < 3 || words(b).length < 3 || /\?$/.test(s) || ASKS.test(s) || TODO.test(s) || EXAMPLE.test(s) || PRAISE.test(s)) return null;
      if (/^(?:an?\s|the\s)?[\w-]+(?:\s[\w-]+){0,3}\s(?:is|are|means)\s(?:a|an|the|when)\b/i.test(s)) return null;   // a definition (that moment says it)
      const steps = [clip(tidy(a), 70), clip(tidy(b), 70)];
      // the next sentence carries it on ("… so it spread to many brands" → "and many price levels") — one more link
      const n = c.next(1); if (n && /^(?:and so|so|which|and that|that|ולכן)\b/i.test(lead(n.text)) && words(n.text).length >= 3) steps.push(clip(tidy(n.text.replace(/^(?:and so|so|which|and that|that)\s/i, "")), 70));
      return { key: `chain:${terms(steps.join(" ")).slice(0, 4).join(" ")}`, steps, evidence: ids(c.s) };
    },
    examples: [
      { lines: ["Android was given to many phone makers, so it spread to many brands"], expect: { steps: ["Android was given to many phone makers", "It spread to many brands"] } },
      { lines: ["So let's go back to Apple before 2007."], expect: null },
    ],
  },
  {
    id: "list", name: "A list being counted out", he: "רשימה",
    trigger: "“three products: …”, “two reasons …”, “first … second … third” — the items as they come, in one block",
    needs: ["transcript"], form: "list", slot: "flow", prio: 3, cooldown: 60_000,
    detect(c) {
      const m = c.s.text.match(NUMWORD_PLURAL);
      if (m) {
        const n = m[1] ? (wordNumber(m[1]) ?? Number(m[1])) : ({ "שתי": 2, "שני": 2, "שלוש": 3, "שלושה": 3, "ארבע": 4, "ארבעה": 4, "חמש": 5, "חמישה": 5 })[m[3]];
        const what = m[2] || m[4];
        const rest = (c.s.text.slice(m.index + m[0].length) + " " + (c.next(1)?.text || "")).replace(/^[\s.:,—-]+/, "");
        const items = rest.split(/,\s*(?:and\s+)?|\sand\s(?=an?\s|the\s)|;|\.\s/).map((x) => tidy(x.replace(/\.$/, "").split(/\.\s/)[0])).filter((x) => words(x).length >= 1 && words(x).length <= 7).slice(0, n);
        if (items.length < Math.min(n, 2)) return null;
        return { key: `list:${terms(what).join(" ")}`, title: cap(`${m[1] || m[3]} ${what}`), n, items: items.map((x) => clip(x, 48)), evidence: ids(c.s, c.next(1)) };
      }
      // "First, … Second, … Third, …" across sentences
      if (/^first(?:ly)?\b|^ראשית/i.test(lead(c.s.text))) {
        const items = [c.s, c.next(1), c.next(2), c.next(3)].filter((x) => x && ORDINAL.test(lead(x.text))).map((x) => clip(tidy(lead(x.text).replace(ORDINAL, "")), 60));
        if (items.length >= 2) return { key: `list:${c.s.t_ms}`, title: `${items.length} points`, n: items.length, items, evidence: ids(c.s) };
      }
      return null;
    },
    examples: [
      { lines: ["he was introducing three products. An iPod with touch controls,", "a revolutionary mobile phone, and a breakthrough internet communicator."], expect: { n: 3, items: ["An iPod with touch controls", "A revolutionary mobile phone", "A breakthrough internet communicator"] } },
      { lines: ["First, price matters.", "Second, the network matters.", "Third, the apps matter most."], expect: { n: 3 } },
      { lines: ["There are many products in the store."], expect: null },
    ],
  },
  {
    id: "date", name: "A date → the timeline", he: "תאריך ← ציר זמן",
    trigger: "a date with what happened (“On January 9, 2007, …”, “in July 2008 the App Store opened”) — a dot on the timeline across the top",
    needs: ["transcript"], form: "timeline", slot: "timeline", prio: 2, cooldown: 0, light: true,
    detect(c) {
      const t1 = timeline([{ segment_id: c.s.segment_id, t_ms: c.s.t_ms, text: joined(c, words(c.s.text).length < 8 ? 1 : 0) }], { lang: c.lang, min: 1 });
      const d = t1[0]; if (!d) return null;
      return { key: `date:${d.year}-${d.month}-${d.day}`, when: d.when, label: d.label, year: d.year, month: d.month, day: d.day, evidence: ids(c.s) };
    },
    examples: [
      { lines: ["and in July 2008 the App Store opened", "with about five hundred apps."], expect: { when: "Jul 2008" } },
      { lines: ["So let's go back to Apple before 2007."], expect: null },
    ],
  },
  {
    id: "formula", name: "A formula", he: "נוסחה",
    trigger: "“X equals Y”, “X divided by Y”, “the formula is …” — written as a formula, centred",
    needs: ["transcript"], form: "formula", slot: "flow", prio: 3, cooldown: 60_000,
    detect(c) {
      const s = lead(c.s.text).replace(/[.!]$/, ""), m = s.match(FORMULA); if (!m) return null;
      if (m[5] && !/חלקי|כפול|פלוס|מינוס|בריבוע|\b[a-z]\b/i.test(s)) return null;   // "יותר שווה ל…" is "worth more", not maths
      let expr = null;
      if (m[1] && m[2]) expr = `${tidy(m[1])} = ${m[2].trim()}`;
      else if (m[3] && m[4]) expr = `${tidy(m[3])} ${/divided/.test(m[0]) ? "÷" : "×"} ${m[4].trim()}`;
      else if (m[5] && m[6]) expr = `${m[5].trim()} = ${m[6].trim()}`;
      else if (/the formula/i.test(m[0])) expr = clip(tidy(`${s.slice(m.index + m[0].length)} ${c.next(1)?.text || ""}`), 90);
      if (!expr || words(expr).length < 3) return null;
      expr = expr.replace(/\bdivided by\b/gi, "÷").replace(/\b(?:times|multiplied by)\b/gi, "×").replace(/\bplus\b/gi, "+").replace(/\bminus\b/gi, "−").replace(/\bsquared\b/gi, "²");
      return { key: `f:${terms(expr).join(" ")}`, expr: clip(expr, 90), line: clip(tidy(s), 140), evidence: ids(c.s) };
    },
    examples: [
      { lines: ["Present value equals the cash flow divided by one plus r to the power t."], expect: { expr: /Present value = the cash flow ÷ one \+ r/ } },
      { lang: "he", lines: ["גמישות שווה לשינוי באחוזים בכמות חלקי השינוי באחוזים במחיר."], expect: { expr: /גמישות =/ } },
      { lines: ["The deal was simple."], expect: null },
    ],
  },
  {
    id: "asks-room", name: "The lecturer asks the room — and the real answer", he: "המרצה שואל את הכיתה",
    trigger: "“who can tell me why …?” followed by “Exactly, because …” (a real answer of five words or more) → question + answer",
    needs: ["transcript"], form: "qa", slot: "flow", prio: 3, cooldown: 60_000,
    detect(c) {
      const s = c.s.text, m = s.match(ASKS); if (!m) return null;
      const q = s.slice(m.index).split(/\?/)[0] + "?";
      // the answer: after the question mark in the same sentence, or the next sentence, after the nod
      const after = s.split("?").slice(1).join("?").trim(), cand = [after, c.next(1)?.text, c.next(2)?.text].filter(Boolean).join(" ");
      if (!PRAISE.test(cand.trim())) return null;
      const a = cand.trim().replace(PRAISE, "").replace(/^because\s/i, "Because ");
      if (words(a).length < 5) return null;
      return { key: `qa:${c.s.t_ms}`, q: clip(cap(q.replace(/\s+/g, " ")), 140), a: clip(cap(a.split(/(?<=[.!])\s(?=[A-Z])/)[0].replace(/\s+(?:Remember|Now)\b.*$/, "")), 200), evidence: ids(c.s, c.next(1), c.next(2)) };
    },
    examples: [
      { lines: ["and more apps attract more buyers. Who can tell me why that loop is so", "hard for a competitor to break? Exactly, because the apps you", "bought and the habits you built stay on the iPhone,", "so switching costs you something."], expect: { q: /Who can tell me why that loop/, a: /Because the apps you bought/ } },
      { lines: ["Who can tell me why?", "Let's come back to this next week."], expect: null },
    ],
  },
  {
    id: "lost", name: "Students got lost → plain words", he: "הכיתה הלכה לאיבוד ← במילים פשוטות",
    trigger: "two or more “I'm lost” taps within a minute → the idea being explained, said again in plain words (rules: the clearest sentence of the last 90 s; the AI may rewrite it, off by default)",
    needs: ["transcript", "lost"], form: "plain", slot: "flow", prio: 5, cooldown: 120_000, byTaps: true,
    detect(c) {
      const tap = (c.ctx.lost || []).find((x) => (x.count || 1) >= 2 && x.t_ms >= c.s.t_ms && x.t_ms < (c.next(1)?.t_ms ?? Infinity)); if (!tap) return null;
      // the idea on the table: the definition said in the last ~minute (the newest), plus the sentence that explains why
      // ("… and that is why …", "because …") from just before or just after the taps
      const pool = c.S.filter((x) => x.t_ms > tap.t_ms - 60_000 && x.t_ms <= tap.t_ms + 15_000);
      const DEF = /^(?:an?\s|the\s)?[\w-]+(?:\s[\w-]+){0,3}\s(?:is|are|means)\s(?:a|an|the|when)\b|^[א-ת"'-]+(?:\s[א-ת"'-]+){0,2}\s(?:זה|הוא|היא)\s/i;
      const WHY = /\b(?:that is why|that's why|because|which means|so that)\b|זאת הסיבה|כי |כלומר/i;
      const def = pool.filter((x) => DEF.test(lead(x.text))).at(-1), why = pool.filter((x) => x !== def && WHY.test(x.text) && !ASKS.test(x.text)).at(-1);
      const pick = [def, why].filter(Boolean).sort((a, b) => a.t_ms - b.t_ms);
      if (!pick.length) { const near = pool.filter((x) => words(x.text).length >= 8 && !ASKS.test(x.text)).at(-1); if (near) pick.push(near); }
      if (!pick.length) return null;
      const idea = terms(pick[0].text).filter((w) => w.length > 4).slice(0, 3);
      return { key: `lost:${tap.t_ms}`, count: tap.count, text: clip(pick.map((x) => plain(x.text).replace(/\.?$/, ".")).join(" "), 260), about: idea, at_ms: tap.t_ms, evidence: ids(...pick) };
    },
    examples: [
      { lines: ["Most smartphones back then had a keyboard and a stylus,", "or a screen you pressed hard with one point. Apple's screen was capacitive,", "it reacted to the light touch of your finger, and that is why scrolling felt physical."],
        lost: [{ t_ms: 21_000, count: 3 }], expect: { count: 3, text: /light touch of your finger/ } },
      { lines: ["Apple's screen was capacitive."], lost: [{ t_ms: 1_000, count: 1 }], expect: null },
    ],
  },
  {
    id: "class-question", name: "A question from the class, answered", he: "שאלה מהכיתה שנענתה",
    trigger: "a classmate asked on the board (no name); the lecturer's sentence that answers it (shares the question's key words, up to 5 min later — or just before) is put under it",
    needs: ["transcript", "questions"], form: "question", slot: "keep", prio: 4, cooldown: 0, byQuestions: true,
    detect(c) {
      const q = (c.ctx.questions || []).find((x) => x.t_ms >= c.s.t_ms && x.t_ms < (c.next(1)?.t_ms ?? Infinity)); if (!q) return null;
      const qt = terms(q.text).filter((w) => !/^(say|again|mean|explain|what|whi|how)$/.test(w));
      const near = c.S.filter((x) => x.t_ms >= q.t_ms - 2 * MIN && x.t_ms <= q.t_ms + 5 * MIN);
      const best = near.map((x) => ({ x, n: shared(qt, terms(x.text)).length + (/\b(?:is|means)\b|זה|הוא/.test(x.text) ? 0.5 : 0) + (x.t_ms > q.t_ms ? 0.3 : 0) }))
        .sort((a, b) => b.n - a.n)[0];
      const ok = best && best.n >= 1.5;
      return { key: `q:${q.t_ms}`, q: clip(q.text, 160), a: ok ? clip(tidy(best.x.text), 200) : null, a_ms: ok ? best.x.t_ms : null, at_ms: q.t_ms, evidence: ok ? ids(best.x) : [] };
    },
    examples: [
      { lines: ["A carrier is the company that runs the mobile network and sells you the service.", "In 2007 the carriers were the bosses of the phone business."],
        questions: [{ t_ms: 12_000, text: "Can you say again what carrier means?" }], expect: { a: /company that runs the mobile network/ } },
    ],
  },
  {
    id: "callback", name: "A callback to an earlier lecture or syllabus topic", he: "חיבור להרצאה קודמת",
    trigger: "“remember last week / as we saw / in lecture 3 …”, or a topic from an earlier week of the syllabus is named → a small link to that week",
    needs: ["transcript", "syllabus"], form: "callback", slot: "into", prio: 2, cooldown: 120_000,
    detect(c) {
      const said = CALLBACK.test(c.s.text);
      const earlier = (c.ctx.syllabus?.weeks || []).filter((w) => c.ctx.syllabus.week == null || w.n < c.ctx.syllabus.week);
      const mine = terms(c.s.text);
      const hit = earlier.map((w) => ({ w, n: shared(mine, terms(`${w.title} ${(w.topics || []).join(" ")}`)).length })).sort((a, b) => b.n - a.n)[0];
      if (!said && !(hit && hit.n >= 2)) return null;
      const ref = hit && hit.n >= 1 ? `Week ${hit.w.n} · ${hit.w.title}` : clip(c.s.text.match(CALLBACK)[0], 40);
      return { key: `cb:${ref}`, ref: cap(ref), text: clip(tidy(c.s.text), 150), evidence: ids(c.s) };
    },
    examples: [
      { lines: ["Remember last week, when we talked about network effects and platforms?"], ctx: { syllabus: { week: 7, weeks: [{ n: 5, title: "Network effects", topics: ["platforms", "two-sided markets"] }] } }, expect: { ref: "Week 5 · Network effects" } },
      { lines: ["The deal was simple."], expect: null },
    ],
  },
  {
    id: "skipped", name: "A slide skipped or rushed", he: "שקף שדילגו עליו",
    trigger: "“you'll read this at home / I'll skip this / we don't have time for …” → “Read at home” with what was on that slide (from the prepared slides when there are any)",
    needs: ["transcript", "slides"], form: "skipped", slot: "keep", prio: 3, cooldown: 60_000,
    detect(c) {
      const m = c.s.text.match(SKIP); if (!m) return null;
      const about = tidy(c.s.text.replace(SKIP, "").replace(/^(?:this|the|that)\s/i, "")) || "";
      return { key: `skip:${c.s.t_ms}`, text: clip(about && words(about).length >= 2 ? about : "This part", 120), slide: c.ctx.slideAt?.(c.s.t_ms) ?? null, evidence: ids(c.s) };
    },
    examples: [
      { lines: ["The rest of the numbers you'll read at home, it's in the slides."], expect: { text: /rest of the numbers/i } },
      { lang: "he", lines: ["את הטבלה הזאת תקראו בבית."], expect: {} },
    ],
  },
  {
    id: "homework", name: "Homework or a deadline", he: "שיעורי בית / הגשה",
    trigger: "“for next week / is due / submit / homework …” → a to-do in the right column, with the day when it was said",
    needs: ["transcript"], form: "todo", slot: "keep", prio: 4, cooldown: 30_000,
    detect(c) {
      if (!TODO.test(c.s.text) && !TODO.test(`${c.s.text} ${c.next(1)?.text || ""}`.slice(0, 120))) return null;
      const text = [c.s.text, c.next(1)?.text, c.next(2)?.text].filter(Boolean).join(" ");
      if (!TODO.test(text.slice(0, c.s.text.length + 60))) return null;
      const when = (text.match(WHEN) || [])[0] || "";
      const parts = text.split(/(?<=[.!?])\s+/), k = parts.findIndex((p) => TODO.test(p));
      let what = parts.slice(Math.max(0, k - (k > 0 && !/[.!?]$/.test(parts[k - 1]) ? 1 : 0)), k + 1).join(" ");
      // "For next week," then the task in the sentences after it
      if (words(what).length < 6) what = parts.slice(k, k + 3).join(" ");
      what = what.replace(/^.*?\b(?:before i forget|let'?s get started)[,.]?\s*/i, "").replace(/\b(?:that'?s it for today|thank you|see you next week)\b.*$/i, "");
      return { key: `todo:${terms(what).slice(0, 3).join(" ")}`, text: clip(tidy(what), 180), when: cap(when), evidence: ids(c.s, c.next(1)) };
    },
    examples: [
      { lines: ["Okay, good morning everyone, let's get started. Before I forget, the case study on Nokia", "is due next Thursday, so please start reading it this weekend."], expect: { when: "Next Thursday" } },
      { lines: ["The iPhone went on sale in June."], expect: null },
    ],
  },
  {
    id: "anecdote", name: "A story or a quote worth remembering", he: "סיפור / ציטוט",
    trigger: "a named person + said / laughed / told (“Steve Ballmer from Microsoft laughed at it on TV; he said it was …”) → the quote, with who said it",
    needs: ["transcript"], form: "quote", slot: "into", prio: 3, cooldown: 90_000,
    detect(c) {
      const text = joined(c, 2), sp = text.match(SPEAK); if (!sp) return null;
      const who = text.slice(0, sp.index).match(new RegExp(NAME.source + "[^.;]{0,40}$")); if (!who || /^(The|This|That|Then|And|So|Now|Apple|It)$/.test(who[1])) return null;
      let q = text.slice(sp.index + sp[0].length).replace(/^\s*(?:on (?:TV|stage)[;,]?\s*he said|that)?\s*/i, "").replace(/^(?:it was|it's)\s/i, "");
      q = q.split(/\.\s|;|\sAnd then\b/)[0].replace(/\s+(?:and would|and that)\b.*$/i, "");
      if (words(q).length < 5 || /^(?:he|she|they) (?:was|were|is)\b/i.test(q)) return null;
      return { key: `q:${who[1]}`, who: who[1] + (who[2] ? `, ${who[2]}` : ""), quote: clip(q.trim(), 110), evidence: ids(c.s, c.next(1)) };
    },
    examples: [
      { lines: ["Steve Ballmer from Microsoft", "laughed at it on TV; he said it was the most expensive", "phone in the world and would not"], expect: { who: "Steve Ballmer, Microsoft", quote: /the most expensive phone in the world/ } },
      { lines: ["The deal was simple."], expect: null },
    ],
  },
  {
    id: "one-thing", name: "The takeaway (“if you remember one thing”)", he: "השורה התחתונה",
    trigger: "“if you remember one thing / the bottom line / to sum up …” → one big line, marked",
    needs: ["transcript"], form: "onething", slot: "flow", prio: 5, cooldown: 300_000,
    detect(c) {
      const text = joined(c, 2), m = text.match(ONE_THING); if (!m || m.index > c.s.text.length) return null;
      const claim = text.slice(m.index + m[0].length).replace(/^\s*(?:from today|is|:|,)\s*/i, "").replace(/^(?:from today[,:]?\s*)/i, "").split(/\.\s|\sFor next\b/)[0];
      if (words(claim).length < 5) return null;
      return { key: "one", text: clip(tidy(claim), 180), evidence: ids(c.s, c.next(1)) };
    },
    examples: [
      { lines: ["So if you remember", "one thing from today: the iPhone won because Apple", "controlled the whole experience and then opened it to developers."], expect: { text: /The iPhone won because Apple controlled the whole experience/ } },
    ],
  },
  {
    id: "key-number", name: "A number worth keeping", he: "מספר לזכור",
    trigger: "a striking number with what it counts (“one million iPhones in 74 days”, “developers keep seventy percent”) — kept quietly in the numbers line; a 70/30 split is drawn as a bar",
    needs: ["transcript"], form: "number", slot: "keep", prio: 1, cooldown: 45_000, light: true,
    detect(c) {
      const s = c.s.text, ns = numbers(s);
      const pct = ns.filter((n) => n.unit === "%");
      if (pct.length >= 2 && Math.abs(pct[0].value + pct[1].value - 100) < 0.5) {
        const parts = s.split(/,|\band\b/).filter((x) => numbers(x).some((n) => n.unit === "%"));
        const lab = (x) => tidy(x.replace(/\b(?:keeps?|gets?|takes?)\b.*$/i, "").replace(/\s(?:מקבל|מקבלת|לוקח|לוקחת|שומר|שומרת)\b.*$/, "").replace(/^.*?:\s*/, "").replace(/^(?:the|ו)\s?/i, "")) || "";
        return { key: `split:${pct[0].value}`, split: [{ label: lab(parts[0] || ""), pct: pct[0].value }, { label: lab(parts[1] || ""), pct: pct[1].value }], evidence: ids(c.s) };
      }
      const big = ns.find((n) => n.value >= 1e6 || (n.unit && /iphones?|downloads|apps|days/.test(n.unit) && n.value >= 50));
      if (!big) return null;
      const around = s.slice(Math.max(0, big.index - 30), big.index + big.text.length + 40).replace(/^[^ ]* /, "").split(/[,.;]/)[0];
      return { key: `n:${big.value}`, value: big.value, text: clip(tidy(around), 60), evidence: ids(c.s) };
    },
    examples: [
      { lines: ["The deal was simple: the developer sets the price, the developer keeps seventy percent,", "and Apple keeps thirty percent."], join: true, expect: { split: [{ pct: 70 }, { pct: 30 }] } },
      { lines: ["Still, Apple sold its one millionth iPhone in seventy-four days."], expect: { value: 1e6 } },
      { lines: ["He was ten minutes late."], expect: null },
    ],
  },
];

export const BY_ID = Object.fromEntries(MOMENTS.map((m) => [m.id, m]));

/** Run the whole catalogue over the lecture's sentences → found moments in lecture order (each once, cooldowns kept).
 *  ctx: { lang, lost: [{t_ms,count}], questions: [{t_ms,text}], syllabus, slideAt(t_ms) }, `upTo` = only sentences
 *  whose look-ahead is complete (live: the newest sentences wait for the next two to arrive). */
export function findMoments(S, ctx0 = {}, { live = false } = {}) {
  const out = [], last = new Map(), keys = new Set(), ctx = { ...ctx0, lost: lostClusters(ctx0.lost) };
  const n = live ? Math.max(0, S.length - 2) : S.length;
  for (let i = 0; i < n; i++) {
    const c = { s: S[i], i, S, lang: ctx.lang || (HE.test(S[i].text) ? "he" : "en"), next: (k) => S[i + k] || null, prev: (k) => S[i - k] || null, ctx };
    for (const m of MOMENTS) {
      let p = null; try { p = m.detect(c); } catch { p = null; }
      if (!p || keys.has(`${m.id}|${p.key}`)) continue;
      const t_ms = p.at_ms ?? S[i].t_ms;
      if (m.cooldown && t_ms - (last.get(m.id) ?? -Infinity) < m.cooldown) continue;
      keys.add(`${m.id}|${p.key}`); last.set(m.id, t_ms);
      out.push({ id: `m:${m.id}:${p.key}`, moment: m.id, form: m.form, slot: m.slot, prio: m.prio, light: !!m.light, t_ms, ...p });
    }
  }
  return out.sort((a, b) => a.t_ms - b.t_ms);
}

/** "I'm lost" taps (one per person, or already counted) → moments: taps within a minute of the first are one moment. */
export function lostClusters(taps = []) {
  const out = [];
  for (const x of [...taps].sort((a, b) => a.t_ms - b.t_ms)) {
    const c = out.at(-1), n = x.count || 1;
    if (c && x.t_ms - c.first < 60_000) { c.count += n; c.t_ms = x.t_ms; } else out.push({ first: x.t_ms, t_ms: x.t_ms, count: n });
  }
  return out.map(({ t_ms, count }) => ({ t_ms, count }));
}

// ── helpers ─────────────────────────────────────────────────────────────────────────────────────────────────────
function grams(s) {
  const ws = String(s).toLowerCase().replace(/[^a-z0-9א-ת\s'-]/g, " ").split(/\s+/).filter(Boolean), out = [];
  const content = (w) => w.length > 3 && !/^(that|this|with|from|have|they|were|what|when|then|there|their|about|would|could|because|which|every|those|these)$/.test(w);
  for (let i = 0; i + 2 < ws.length; i++) { const g = ws.slice(i, i + 3); if (g.filter(content).length >= 2 && content(g[0]) && content(g[2])) out.push(g.join(" ")); }
  return out;
}
/** Rules' "plain words": the clause that carries the meaning, without asides and hedges. */
export function plain(s) {
  return tidy(String(s).replace(/\([^)]*\)/g, "").replace(/\b(?:basically|essentially|actually|reportedly|of course|you know|kind of|sort of)\b,?\s*/gi, "")
    .replace(/\s+/g, " "));
}
