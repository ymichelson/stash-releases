// The class privacy note students see before they join (classhub/privacy/FIRST-CLASS-NOTE.md, Jonathan's answers J19).
// Shown on the join card (live.js lookup) with the button "Join and agree", and as a fold-out line where a found course
// is joined (course-ui.js). Words already in both languages, so the page's translator leaves them alone.
// Twin: StashCore ClassHubPrivacyNote.swift (the Mac desk, first open + invite sheet); a test keeps them word for word.
// Rules for these words: never "Mac" (say computer), no lecturer line, no data-centre place (that's in the full policy).

export const PRIVACY_NOTE = Object.freeze({
  en: Object.freeze({
    title: "Before you join — privacy in this class",
    points: [
      ["Only this class sees what you add,", "and your first name. No email, no phone number, no password."],
      ["Lectures may be transcribed.", "Anyone in the class can turn a lecture into text on their computer. Only the text is shared with the class; no audio is recorded or kept. You always see who is transcribing. If you speak in class, your words may be in it."],
      ["The exam guide", "is written on a classmate’s computer from what the class shared, and kept for the class. Nobody sees whose computer. No AI company is involved."],
      ["WhatsApp:", "files, photos and links from the course group may be brought in. Never message text or phone numbers."],
      ["Leave or delete any time.", "Your own items are deleted; notes you put on the shared board and transcripts stay for the class, without your name."],
    ],
    age: "For people 16 and older.",
    join: "Join and agree",
    ok: "OK",
    more: "More about privacy",
    agreeLine: "Joining means you agree to the class privacy note.",
    read: "Read it",
    moreText: [
      "Classmates see your first name (and a colour or photo, only if you add one) and what you add: notes, photos, files, links, board notes. Nothing from your clipboard or phone is shared unless you add it. You can hide a classmate.",
      "Transcribing happens on the transcribing person’s computer: the sound is dropped as it is heard, and only the text goes to the class. The class owner can switch transcribing off. The text doesn’t say who spoke.",
      "The exam guide is written with Stash’s built-in AI on one member’s computer, only from what the class shared. Our server checks every line against the class’s material before storing it.",
      "A WhatsApp group is read on the class rep’s own device; only files, photos and links upload. Sender names only if the rep chooses.",
      "Things you delete are gone for everyone at once. Transcripts and the exam guide stay as long as the class does. A class nobody uses is deleted after 18 months.",
      "To leave or delete: ⋯ → Profile → Your data (Download my data, Delete my data), or Leave in the course.",
    ],
  }),
  he: Object.freeze({
    title: "לפני שמצטרפים — פרטיות בקורס הזה",
    points: [
      ["רק חברי הקורס רואים", "מה שאתם מוסיפים, ואת השם הפרטי שלכם. בלי מייל, בלי מספר טלפון, בלי סיסמה."],
      ["ייתכן שההרצאות יתומללו.", "כל אחד בקורס יכול להפוך הרצאה לטקסט על המחשב שלו. רק הטקסט משותף עם הקורס; שום הקלטה לא נשמרת. תמיד רואים מי מתמלל. מי שמדבר בשיעור — הדברים שלו יכולים להופיע בטקסט."],
      ["מדריך המבחן", "נכתב על המחשב של מישהו מהקורס, ממה שהקורס שיתף, ונשמר לכל הקורס. אף אחד לא רואה על איזה מחשב. שום חברת AI לא מעורבת."],
      ["WhatsApp:", "אפשר לייבא קבצים, תמונות וקישורים מקבוצת הקורס. אף פעם לא טקסט של הודעות או מספרי טלפון."],
      ["אפשר לעזוב או למחוק בכל רגע.", "הפריטים שלכם נמחקים; פתקים שהוספתם ללוח המשותף ותמלולים נשארים לקורס, בלי השם שלכם."],
    ],
    age: "מגיל 16 ומעלה.",
    join: "מסכימים ומצטרפים",
    ok: "הבנתי",
    more: "עוד על פרטיות",
    agreeLine: "הצטרפות פירושה הסכמה להודעת הפרטיות של הקורס.",
    read: "לקריאה",
    moreText: [
      "חברי הקורס רואים את השם הפרטי שלכם (וצבע או תמונה, רק אם הוספתם) ואת מה שאתם מוסיפים: הערות, תמונות, קבצים, קישורים, פתקים על הלוח. שום דבר מה־clipboard או מהטלפון לא משותף אם לא הוספתם אותו. אפשר להסתיר מישהו מהקורס.",
      "התמלול נעשה על המחשב של מי שמתמלל: הצליל נזרק ברגע שנשמע, ורק הטקסט עובר לקורס. פותחי הקורס יכולים לכבות תמלול. הטקסט לא אומר מי דיבר.",
      "מדריך המבחן נכתב עם ה־AI המובנה של Stash על המחשב של אחד החברים, רק ממה שהקורס שיתף. השרת שלנו בודק כל שורה מול החומר של הקורס לפני שהוא נשמר.",
      "קבוצת WhatsApp נקראת על המכשיר של נציג/ת הקורס; עולים רק קבצים, תמונות וקישורים. שמות השולחים רק אם הנציג/ה בוחרים.",
      "מה שאתם מוחקים נעלם לכולם מיד. תמלולים ומדריך המבחן נשארים כל עוד הקורס קיים. קורס שאף אחד לא משתמש בו נמחק אחרי 18 חודשים.",
      "לעזיבה או מחיקה: ⋯ ← פרופיל ← הנתונים שלכם (הורדת הנתונים שלי, מחיקת הנתונים שלי), או עזיבה בתוך הקורס.",
    ],
  }),
});

export const noteWords = lang => PRIVACY_NOTE[lang === "he" ? "he" : "en"];

const escHtml = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** The note as HTML: title, five points, age line, and "More about privacy" folded. Its own lang/dir, so it reads
 *  right inside an English or a Hebrew page. */
export function noteHtml(lang, { title = true } = {}) {
  const w = noteWords(lang), he = lang === "he";
  return `<section class="pn" lang="${he ? "he" : "en"}" dir="${he ? "rtl" : "ltr"}" aria-label="${escHtml(w.title)}">
    ${title ? `<h3 class="pn-t">${escHtml(w.title)}</h3>` : ""}
    <ul class="pn-list">${w.points.map(([lead, rest]) => `<li><b>${escHtml(lead)}</b> ${escHtml(rest)}</li>`).join("")}</ul>
    <p class="pn-age">${escHtml(w.age)}</p>
    <details class="pn-more"><summary>${escHtml(w.more)}</summary>${w.moreText.map(p => `<p>${escHtml(p)}</p>`).join("")}</details>
  </section>`;
}

/** One quiet line + the note folded, for places with their own Join buttons (found courses). */
export function agreeLineHtml(lang) {
  const w = noteWords(lang), he = lang === "he";
  return `<details class="pn-line" lang="${he ? "he" : "en"}" dir="${he ? "rtl" : "ltr"}"><summary>${escHtml(w.agreeLine)} <u>${escHtml(w.read)}</u></summary>${noteHtml(lang)}</details>`;
}

export const NOTE_CSS = `
  .pn { margin:14px 0 0; padding:14px 14px 10px; border-radius:12px; background:var(--well); font-size:14px; line-height:1.45; }
  .pn-t { margin:0 0 8px; font-size:16px; font-weight:600; }
  .pn-list { margin:0; padding:0 0 0 18px; display:flex; flex-direction:column; gap:7px; }
  .pn[dir="rtl"] .pn-list { padding:0 18px 0 0; }
  .pn-list b { font-weight:600; }
  .pn-age { margin:8px 0 0; color:var(--ink2); font-size:13px; }
  .pn-more { margin:6px 0 0; color:var(--ink2); font-size:13px; }
  .pn-more summary, .pn-line summary { cursor:pointer; color:var(--ink); padding:6px 0; }
  .pn-more p { margin:6px 0 0; }
  .pn-line { margin:12px 0 0; font-size:13px; color:var(--ink2); }
  .pn-line .pn { margin-top:6px; }`;
