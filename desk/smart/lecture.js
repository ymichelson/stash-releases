// A recorded sample lecture for the smart board prototype (?board=smart): Growth Strategy, week 4, referral loops.
// A fuller version of classhub/live/fixtures/growth-strategy.mjs (same lecture, same slides), written for Stash.
// Times are milliseconds from the start of the lecture. Everything a real class would send is here: the transcript lines
// (from the transcribing computer), the slides it saw change (focus), classmates' drops, "lost" taps and one question.
const m = (min, sec = 0) => (min * 60 + sec) * 1000;

const L = [
  [m(0, 0), "Okay, let's start. Welcome to week four of growth strategy."],
  [m(0, 12), "Last week we looked at activation. Today it is all about referral growth."],
  [m(0, 40), "Quick reminder, the problem set from week three is due on Sunday."],
  [m(1, 30), "So why do some products grow on their own while others keep paying for every user?"],
  [m(2, 34), "Today we will focus on referral growth and why it compounds."],
  [m(2, 48), "A referral loop is when a user invites a friend, the friend joins, and becomes a user who invites again."],
  [m(3, 20), "Notice it is a loop, not a funnel. The output comes back in as input."],
  [m(3, 50), "The loop matters more than any single campaign."],
  [m(4, 30), "A campaign gives you a spike. A loop gives you a slope."],
  [m(5, 21), "The key is to lower the friction of sharing, so the loop is simple and repeatable."],
  [m(5, 40), "If sharing feels like spam, the loop breaks at the very first step."],
  [m(6, 20), "Now, how do we measure a loop?"],
  [m(6, 55), "The k-factor is the number of invites per user times the join rate."],
  [m(7, 30), "A k-factor above one means every cohort brings in a bigger one."],
  [m(8, 5), "Let me say it again, slower. If each user sends four invites and one in four friends joins, the k-factor is exactly one."],
  [m(8, 30), "One times anything stays the same size. Above one, it grows. Below one, it fades out."],
  [m(9, 5), "Let's look at an example. A file-sharing startup added a two-sided reward: both the sender and the friend got extra storage."],
  [m(9, 50), "Before the reward, users sent about two invites each, and thirty-two percent of friends joined."],
  [m(10, 12), "After it, the join rate went from thirty-two to forty percent across three cohorts."],
  [m(10, 45), "And invites per user went from two to almost three."],
  [m(11, 30), "Notice the join rate moved less than the invite rate. People like giving a gift more than receiving one."],
  [m(12, 10), "Who can tell me why paid acquisition gets more expensive over time?"],
  [m(12, 40), "Good, yes, you run out of the cheap audience first. We will come back to this next week."],
  [m(13, 2), "Now compare referral with paid acquisition, where the cost per user keeps rising."],
  [m(13, 40), "Customer acquisition cost, CAC, is what you pay on average to get one new user."],
  [m(14, 40), "Referral users also convert better, because a friend already explained the product."],
  [m(15, 20), "And they stay longer. Retention of referred users was about twenty percent higher in that study."],
  [m(16, 10), "So the customer acquisition cost of a referred user is lower than paid, often by half."],
  [m(16, 50), "Paid is not bad. Paid is how you feed the loop at the start."],
  [m(17, 55), "Now, here is the chart they shared: referral growth, a compounding loop."],
  [m(18, 20), "Month over month growth hit thirty-eight percent once the loop was running."],
  [m(18, 42), "So again, the key is to lower the friction of sharing, and this will be on the exam."],
  [m(19, 10), "Fewer steps, a clear reward, and a message that sounds like the user, not like you."],
  [m(19, 50), "Every extra step in the invite flow loses about a fifth of the people."],
  [m(20, 30), "Remember: you design the loop, you do not design the virality."],
  [m(21, 15), "Virality is the result. The loop is the thing you can actually change."],
  [m(22, 0), "For next week, sketch a loop for a product you use and estimate its k-factor."],
  [m(22, 40), "Use real numbers if you can find them, guesses are fine if you say they are guesses."],
  [m(23, 15), "Bring your loop to the discussion, we will test the ideas together."],
  [m(23, 50), "That's it for today. See you on Tuesday."],
];

export const lecture = Object.freeze({
  className: "Growth Strategy",
  title: "Week 4 · Referral loops",
  lang: "en",
  minutes: 24,
  lines: L.map(([t_ms, text], n) => ({ segment_id: `s${n}`, n, t_ms, end_ms: (L[n + 1]?.[0] ?? t_ms + 8000) - 200, text })),
  // when the slide on the projector changed (the transcribing computer sees it through the drops / screen)
  focus: [
    { t_ms: m(2, 30), label: "Referral loop" },
    { t_ms: m(6, 15), label: "Measuring the loop" },
    { t_ms: m(9, 0), label: "Example: two-sided reward" },
    { t_ms: m(13, 0), label: "Referral vs paid" },
    { t_ms: m(17, 50), label: "Lower the friction" },
    { t_ms: m(21, 55), label: "For next week" },
  ],
  // classmates' drops (the slide photos are drawn by the prototype; ocr = what the dropping computer read on it)
  drops: [
    { id: "d1", t_ms: m(2, 52), who: "Noa", kind: "slide", title: "Referral loop slide", ocr: "User → Invites friend → Friend joins → User", art: "loop" },
    { id: "d2", t_ms: m(7, 5), who: "Daniel", kind: "note", title: "k = invites per user × join rate" },
    { id: "d3", t_ms: m(10, 30), who: "Lior", kind: "link", title: "K-factor explained", url: "https://example.com/k-factor-explained" },
    { id: "d4", t_ms: m(18, 25), who: "Tamar", kind: "slide", title: "Referral growth chart", ocr: "Referral Growth · A compounding loop · +38% MoM", art: "chart" },
  ],
  // anonymous "I'm lost" taps (counts per 30 s; the class sees a moment once ≥ 2 people tapped there)
  lost: [
    { t_ms: m(7, 0) }, { t_ms: m(7, 10) }, { t_ms: m(7, 20) }, { t_ms: m(7, 35) },
  ],
  // a classmate asks the class on a card (no name on the board, J19)
  questions: [
    { id: "q1", t_ms: m(7, 40), text: "Why multiply the invites by the join rate?" },
  ],
});

// The same idea in Hebrew (Rubik on screen, J18): Microeconomics, week 6, elasticity. Written for Stash.
const H = [
  [m(0, 0), "שלום לכולם, היום נדבר על גמישות של ביקוש."],
  [m(0, 25), "בשבוע שעבר דיברנו על היצע וביקוש, ועל נקודת שיווי המשקל."],
  [m(1, 10), "תזכורת: תרגיל 2 להגשה עד יום חמישי."],
  [m(2, 40), "גמישות היא כמה הכמות המבוקשת משתנה כשהמחיר משתנה."],
  [m(3, 30), "אם המחיר עולה ב-10 אחוז והכמות יורדת ב-20 אחוז, הגמישות היא 2."],
  [m(4, 30), "במילים אחרות, הגמישות מודדת כמה הקונים רגישים למחיר."],
  [m(5, 10), "גמישות גדולה מ-1 נקראת ביקוש גמיש, וקטנה מ-1 ביקוש קשיח."],
  [m(5, 50), "עכשיו נעבור לגמישות קשתית."],
  [m(6, 20), "גמישות קשתית היא שינוי באחוזים בין שתי נקודות על העקומה, מחושב לפי הממוצע."],
  [m(7, 0), "לדוגמה, מחיר הקפה בקפיטריה עלה מ-8 ל-10 שקלים, והמכירות ירדו מ-300 ל-200 כוסות ביום."],
  [m(7, 40), "התוצאה היא גמישות של בערך 1.8, כלומר ביקוש גמיש."],
  [m(9, 10), "מי יודע למה מוצרים בסיסיים פחות גמישים?"],
  [m(9, 30), "נכון, כי אין להם תחליף טוב. נחזור לזה בשבוע הבא."],
  [m(11, 0), "לסיכום, גמישות קשתית היא שינוי באחוזים בין שתי נקודות, וזה יהיה במבחן."],
  [m(11, 40), "תשתמשו בממוצע ולא בנקודת ההתחלה, אחרת התשובה תצא שונה."],
  [m(12, 20), "לשבוע הבא, תרגיל 3 להגשה עד יום ראשון."],
  [m(12, 50), "זהו להיום, תודה רבה."],
];
export const hebrewLecture = Object.freeze({
  className: "מיקרו כלכלה",
  title: "שבוע 6 · גמישות",
  lang: "he",
  minutes: 13,
  lines: H.map(([t_ms, text], n) => ({ segment_id: `h${n}`, n, t_ms, end_ms: (H[n + 1]?.[0] ?? t_ms + 8000) - 200, text })),
  focus: [],
  drops: [
    { id: "hd1", t_ms: m(2, 50), who: "נועה", kind: "slide", title: "שקף: גמישות", ocr: "גמישות = שינוי בכמות / שינוי במחיר", art: "chart" },
    { id: "hd2", t_ms: m(7, 10), who: "דניאל", kind: "note", title: "קפה: 8→10 ₪, 300→200 כוסות" },
  ],
  lost: [{ t_ms: m(3, 35) }, { t_ms: m(3, 45) }, { t_ms: m(3, 55) }],
  questions: [{ id: "hq1", t_ms: m(4, 0), text: "למה 20 חלקי 10 ולא 10 חלקי 20?" }],
});
