// The practice lecture's slide deck ("The story of the iPhone", English + Hebrew): the words on each slide, as a PDF or
// PowerPoint reader gives them (one string per slide, one line per text box / bullet). Written for the practice
// lecture (docs/classhub/board-v2-2026-11) so the board v2 can be tried with each way slides arrive:
//   &slides=before   the deck was shared before class → prepared ahead
//   &slides=start    the deck arrives when class starts (at 0:30) → prepared slide by slide, ahead of the lecturer
//   &slides=photos   no deck: classmates drop photos of three slides (Live drops) → read and prepared on the fly
//   &slides=none     no slides at all → the calm board (transcript + syllabus)
// `photos`: which slides a classmate photographs, when (a few seconds after the lecturer says `at`), and who.
export const IPHONE_SLIDES = {
  en: {
    name: "Lecture 7 — The story of the iPhone.pdf",
    syllabus: { course: "Business & Technology History", week: 7, weeks: [
      { n: 5, title: "Network effects", topics: ["platforms", "two-sided markets", "switching costs"] },
      { n: 6, title: "Disruption", topics: ["incumbents", "Nokia", "Kodak"] },
      { n: 7, title: "The story of the iPhone", topics: ["cannibalization", "multi-touch", "carriers", "App Store", "platform"] },
    ] },
    pages: [
      "The story of the iPhone\nLecture 7 · Business & Technology History",
      "Apple before 2007\n• Oct 2001 — the iPod\n• Apr 2003 — the iTunes Store opens, 99¢ a song\n• 2006: iPod ≈ 40% of Apple's revenue",
      "Cannibalization\nCannibalization: a new product takes sales from the company's own existing product\n• Phones were starting to play music\n• “If someone is going to kill the iPod, it had better be us”",
      "The keynote · 9 Jan 2007\n• An iPod with touch controls\n• A revolutionary mobile phone\n• A breakthrough internet communicator\nThree products → one device\nApple Computer → Apple Inc.",
      "The first iPhone\nHad\n• 3.5-inch screen\n• 2 MP camera\n• No keyboard at all\nDidn't have\n• 3G\n• Apps from other developers\n• Copy & paste",
      "Multi-touch\nMulti-touch: a screen that senses several fingers at the same time\n• Keys + stylus → any buttons, several fingers\n• 2005: Apple buys FingerWorks\nThe screen as software",
      "The carrier deal\nCarrier: the company that runs the mobile network and sells you the service\nApple got: control of the software and design; part of the monthly bills\nAT&T got: the only network with the iPhone",
      "The price\n• 29 Jun 2007 — on sale: $499 (4 GB) / $599 (8 GB), 2-year contract\n• Sep 2007 — $599 → $399, early buyers get $100 credit\n• 1 million iPhones in 74 days",
      "The App Store\n• Mar 2008 — the software kit for real apps\n• Jul 2008 — the App Store opens with ~500 apps\nDevelopers 70% · Apple 30%\n• Apr 2009 — 1 billion downloads",
      "Platform & network effects\nPlatform: a product that others build on top of\nNetwork effect: every new user makes the product more valuable for everyone else\niPhone owners → Developers → Apps → iPhone owners",
      "How rivals reacted\nNokia vs BlackBerry vs Google\nNokia: ~40% of all phones (2007) · judged it as hardware\nBlackBerry: business email, keyboard · judged it as hardware\nGoogle: bought Android (2005) · software, many brands\n• Oct 2008 — first Android phone\n• 2014 — Nokia's phones sold to Microsoft",
      "What it did to Apple\n• 2012: iPhone > 50% of Apple's revenue\n• Services: money after the phone is sold\nFor next week: one page — why Nokia didn't see the threat in time (use 2 numbers)",
    ],
    photos: [
      { slide: 5, at: "had a three point five inch screen", who: "Noa" },
      { slide: 8, at: "Take the price", who: "Daniel" },
      { slide: 10, at: "A platform is a product", who: "Tamar" },
    ],
  },
  he: {
    name: "הרצאה 7 — הסיפור של האייפון.pdf",
    syllabus: { course: "היסטוריה של עסקים וטכנולוגיה", week: 7, weeks: [
      { n: 5, title: "אפקט רשת", topics: ["פלטפורמות", "שווקים דו־צדדיים"] },
      { n: 7, title: "הסיפור של האייפון", topics: ["קניבליזציה", "מולטי טאץ'", "מפעילים סלולריים", "חנות האפליקציות"] },
    ] },
    pages: [
      "הסיפור של האייפון\nהרצאה 7 · היסטוריה של עסקים וטכנולוגיה",
      "אפל לפני 2007\n• אוקטובר 2001 — האייפוד\n• אפריל 2003 — חנות איטונס, 99 סנט לשיר\n• 2006: האייפוד ≈ 40% מההכנסות",
      "קניבליזציה\nקניבליזציה: מוצר חדש שלוקח מכירות ממוצר קיים של אותה חברה\n• טלפונים התחילו לנגן מוזיקה",
      "ההשקה · ינואר 2007\n• אייפוד עם מסך מגע\n• טלפון נייד מהפכני\n• מכשיר תקשורת לאינטרנט\nשלושה מוצרים ← מכשיר אחד",
      "האייפון הראשון\nהיה\n• מסך 3.5 אינץ'\n• מצלמה 2 מגה פיקסל\n• בלי מקלדת\nלא היה\n• 3G\n• אפליקציות של מפתחים אחרים\n• העתק־הדבק",
      "מולטי טאץ'\nמולטי טאץ': מסך שמרגיש כמה אצבעות בו זמנית\n• 2005: אפל קונה את FingerWorks\nהמסך כתוכנה",
      "העסקה עם המפעיל\nמפעיל סלולרי: החברה שמפעילה את הרשת ומוכרת לכם את השירות\nאפל קיבלה: שליטה בתוכנה ובעיצוב\nAT&T קיבלה: הרשת היחידה עם אייפון",
      "המחיר\n• יוני 2007 — 499$ / 599$, עם חוזה לשנתיים\n• ספטמבר 2007 — הורדה של 200$\n• מיליון אייפונים ב-74 יום",
      "חנות האפליקציות\n• מרץ 2008 — ערכת הפיתוח\n• יולי 2008 — החנות נפתחת עם ~500 אפליקציות\nמפתחים 70% · אפל 30%",
      "פלטפורמה ואפקט רשת\nפלטפורמה: מוצר שאחרים בונים עליו\nאפקט רשת: כל משתמש חדש הופך את המוצר לשווה יותר לכולם\nבעלי אייפון ← מפתחים ← אפליקציות ← בעלי אייפון",
      "איך המתחרים הגיבו\nנוקיה מול בלקברי מול גוגל\nנוקיה: ~40% מהטלפונים (2007) · חומרה\nבלקברי: מייל עסקי, מקלדת · חומרה\nגוגל: אנדרואיד (2005) · תוכנה",
      "מה זה עשה לאפל\n• 2012: האייפון > 50% מההכנסות\nלשבוע הבא: עמוד אחד — למה נוקיה לא ראתה את האיום",
    ],
    photos: [
      { slide: 5, at: "האייפון הראשון הגיע", who: "נועה" },
      { slide: 8, at: "המחיר", who: "דניאל" },
      { slide: 10, at: "פלטפורמה", who: "תמר" },
    ],
  },
};

/** When a classmate photographs each slide in this lecture: 4 s after the lecturer first says the photo's `at` words. */
export function photoTimes(deck, lines) {
  return (deck?.photos || []).map((ph) => { const l = lines.find((x) => String(x.text).includes(ph.at)); return l ? { ...ph, t_ms: l.t_ms + 4000 } : null; }).filter(Boolean);
}
/** A phone photo of a slide on the projector: the slide's words on a pale screen, a little tilted, the room around it
 *  dark (colours from the page's tokens). Returns a canvas (the demo uploads it; the Mac practice keeps it local). */
export function slidePhotoCanvas(page) {
  const cs = getComputedStyle(document.documentElement), v = (n) => cs.getPropertyValue(n).trim();
  const c = document.createElement("canvas"); c.width = 960; c.height = 600; const g = c.getContext("2d");
  g.fillStyle = v("--graphite-bottom") || v("--ink"); g.fillRect(0, 0, 960, 600);
  g.save(); g.translate(480, 300); g.rotate(-0.025); g.transform(1, 0.01, -0.02, 1, 0, 0);
  g.fillStyle = v("--paper"); g.fillRect(-410, -250, 820, 500);
  const [title, ...rest] = String(page).split("\n"); g.fillStyle = v("--ink"); g.textBaseline = "top";
  const rtl = /[א-ת]/.test(page); g.direction = rtl ? "rtl" : "ltr"; g.textAlign = rtl ? "right" : "left";
  const x0 = rtl ? 370 : -370;
  g.font = "600 38px -apple-system, 'Helvetica Neue', sans-serif"; g.fillText(title, x0, -210);
  g.font = "400 22px -apple-system, 'Helvetica Neue', sans-serif"; g.fillStyle = v("--ink-2");
  rest.slice(0, 9).forEach((l, i) => g.fillText(l.length > 64 ? l.slice(0, 63) + "…" : l, x0, -140 + i * 40));
  g.restore();
  // the phone's own vignette (a shade of the page's graphite, never a hand-typed colour)
  const grad = g.createRadialGradient(480, 300, 220, 480, 300, 640); grad.addColorStop(0, "transparent"); grad.addColorStop(1, v("--graphite-bottom") || v("--ink"));
  g.globalAlpha = 0.45; g.fillStyle = grad; g.fillRect(0, 0, 960, 600); g.globalAlpha = 1;
  return c;
}
