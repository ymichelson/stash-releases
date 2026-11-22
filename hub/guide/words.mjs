// The guide's own words, English and Hebrew. Item text is never translated — it stays as the class wrote it.
// Rule for which language (same as every Class Hub feature): Hebrew when the class name is Hebrew.

const W = {
  en: {
    guide: 'Exam guide',
    builtFrom: (n, v) => `Built from the ${n} items your class saved most · version ${v}`,
    updated: 'Updated',
    startHere: 'Start here',
    examFocus: 'Exam focus',
    whatPeopleSaid: 'What classmates wrote about the exam',
    week: (n) => (n === 0 ? 'Before term' : `Week ${n}`),
    lecture: (n) => `Lecture ${n}`,
    other: 'More',
    keyTerms: 'Key terms',
    savedBy: (n) => (n === 1 ? 'saved by 1' : `saved by ${n}`),
    new: 'New',
    alsoIn: 'also in',
    onExam: 'On the exam',
    notOnExam: 'Not on the exam',
    examQuestion: 'Past exam question',
    inShort: 'In short',
    leftOut: (n) => (n === 1 ? '1 more item in the class isn’t in this guide.' : `${n} more items in the class aren’t in this guide.`),
    empty: 'Nothing saved yet. The guide fills in as the class adds and saves things.',
    open: 'Open',
    mainIdeas: (list) => `Main ideas: ${list}.`,
    aiNote: 'Summaries written by AI from the items linked next to them.',
    focus: (q, on, off) => [q && `${q} question${q === 1 ? '' : 's'} from past exams`, on && `${on} thing${on === 1 ? '' : 's'} classmates say will be on the exam`,
      off && `${off} they say won\u2019t be`].filter(Boolean).join(' · ') + '.',
    roles: { past_exam: 'Past exam', exam_tips: 'Exam tips', summary: 'Summary', lecture: 'Lecture', tutorial: 'Tutorial', homework: 'Homework',
      solution: 'Solution', note: 'Note', photo: 'Photo', link: 'Link', file: 'File' },
  },
  he: {
    guide: 'מדריך למבחן',
    builtFrom: (n, v) => `נבנה מ-${n} הפריטים שהכיתה שמרה הכי הרבה · גרסה ${v}`,
    updated: 'עודכן',
    startHere: 'להתחיל כאן',
    examFocus: 'לקראת המבחן',
    whatPeopleSaid: 'מה חברים לכיתה כתבו על המבחן',
    week: (n) => (n === 0 ? 'לפני תחילת הסמסטר' : `שבוע ${n}`),
    lecture: (n) => `הרצאה ${n}`,
    other: 'עוד',
    keyTerms: 'מושגי מפתח',
    savedBy: (n) => (n === 1 ? 'נשמר פעם אחת' : `נשמר ${n} פעמים`),
    new: 'חדש',
    alsoIn: 'מופיע גם ב',
    onExam: 'יהיה במבחן',
    notOnExam: 'לא יהיה במבחן',
    examQuestion: 'שאלה ממבחן קודם',
    inShort: 'בקצרה',
    leftOut: (n) => (n === 1 ? 'עוד פריט אחד בכיתה לא נכנס למדריך.' : `עוד ${n} פריטים בכיתה לא נכנסו למדריך.`),
    empty: 'עוד לא נשמר כלום. המדריך יתמלא ככל שהכיתה תוסיף ותשמור.',
    open: 'פתיחה',
    mainIdeas: (list) => `רעיונות עיקריים: ${list}.`,
    aiNote: 'הסיכומים נכתבו בעזרת AI מתוך הפריטים המקושרים לידם.',
    focus: (q, on, off) => [q && `${q === 1 ? 'שאלה אחת' : `${q} שאלות`} ממבחנים קודמים`, on && `${on === 1 ? 'נושא אחד' : `${on} נושאים`} שחברים לכיתה אומרים שיהיו במבחן`,
      off && `${off === 1 ? 'נושא אחד' : `${off} נושאים`} שלא`].filter(Boolean).join(' · ') + '.',
    roles: { past_exam: 'מבחן קודם', exam_tips: 'טיפים למבחן', summary: 'סיכום', lecture: 'הרצאה', tutorial: 'תרגול', homework: 'שיעורי בית',
      solution: 'פתרון', note: 'הערה', photo: 'תמונה', link: 'קישור', file: 'קובץ' },
  },
};

/** The words for a language ('he' or anything else → English). */
export const words = (lang) => (lang === 'he' ? W.he : W.en);

/** Hebrew when the class name has Hebrew in it (the SQL side, classhub.guide_lang, uses the same rule). */
export const classLanguage = (name) => (/[\u05D0-\u05EA]/.test(String(name ?? '')) ? 'he' : 'en');
