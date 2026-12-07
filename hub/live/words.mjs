// The live class's own words, English and Hebrew. Transcript lines, drop titles and names are never translated.
// Language rule (same as every Class Hub feature): the lecture's language if set, else Hebrew when the class name is.
import { fmtTime, ltr, iso } from './text.mjs';

const W = {
  en: {
    catchUp: 'Catch me up',
    since: (mins) => (mins < 1 ? 'Since a moment ago' : mins === 1 ? 'Since 1 minute ago' : `Since ${mins} minutes ago`),
    fromStart: 'Since the lecture started',
    nothingNew: 'Nothing new — you are up to date.',
    nowOn: (label) => `The class is now on ${label}.`,
    nowOnDrop: (who) => `The class is now on ${who}'s drop.`,
    newDrops: (n) => (n === 1 ? '1 new drop' : `${n} new drops`),
    dropBy: (who, title) => (title ? `${who}: ${title}` : `${who} dropped something`),
    missed: (t) => `The moment you missed, at ${t}:`,
    whyCue: 'the lecturer flagged it',
    whyDrop: 'a classmate dropped something here',
    whyFocus: 'the class moved to a new example here',
    whyLong: 'the longest stretch on one idea',
    whyMarked: 'classmates marked it as important',
    board: (placed, changed) => [placed && `${placed} new on the board`, changed && `${changed} moved or edited`].filter(Boolean).join(', ') + '.',
    stashDid: (n) => (n === 1 ? 'Stash made 1 change you can check or undo.' : `Stash made ${n} changes you can check or undo.`),
    slide: (ref) => `slide ${ref}`,
    recapHeadline: (cls, topic) => (topic ? `${cls}: ${topic}` : `${cls}: lecture recap`),
    chapter: (n) => `Part ${n}`,
    atTime: (ms) => fmtTime(ms),
    linkedWhy: (t, words) => `It matches what was said at ${t} (${words}).`,
    askNothing: 'I could not find this in the lecture yet.',
    askFound: (t, quote) => `At ${t} the lecturer said: “${quote}”`,
    untitledDrop: 'Untitled drop',
    // Shown once per class before the first "Listen" (status needs_ack). Approved wording, no lecturer line (J13/J19).
    listenNotice: {
      title: 'Transcribe this lecture?',
      body: 'Stash will turn what is said into text on this computer and share the text with this class. No audio is saved or sent. Everyone in the class will see that you are transcribing. You confirm this only once in this class.',
      confirm: 'Start transcribing',
      cancel: 'Not now',
    },
  },
  he: {
    catchUp: 'מה פספסתי',
    since: (mins) => (mins < 1 ? 'מלפני רגע' : mins === 1 ? 'מלפני דקה' : `מלפני ${ltr(String(mins), 'he')} דקות`),
    fromStart: 'מתחילת ההרצאה',
    nothingNew: 'אין שום דבר חדש — את/ה מעודכנ/ת.',
    nowOn: (label) => `הכיתה עכשיו ב${iso(label, 'he')}.`,
    nowOnDrop: (who) => `הכיתה עכשיו על מה ש${iso(who, 'he')} העלה/תה.`,
    newDrops: (n) => (n === 1 ? 'פריט חדש אחד' : `${ltr(String(n), 'he')} פריטים חדשים`),
    dropBy: (who, title) => (title ? `${iso(who, 'he')}: ${iso(title, 'he')}` : `${iso(who, 'he')} העלה/תה משהו`),
    missed: (t) => `הרגע שפספסת, ב-${ltr(t, 'he')}:`,
    whyCue: 'המרצה הדגיש/ה את זה',
    whyDrop: 'מישהו מהכיתה העלה כאן משהו',
    whyFocus: 'הכיתה עברה כאן לדוגמה חדשה',
    whyLong: 'הקטע הארוך ביותר על רעיון אחד',
    whyMarked: 'חברים לכיתה סימנו שזה חשוב',
    board: (placed, changed) => [placed && `${ltr(String(placed), 'he')} חדשים על הלוח`, changed && `${ltr(String(changed), 'he')} הוזזו או נערכו`].filter(Boolean).join(', ') + '.',
    stashDid: (n) => (n === 1 ? 'Stash עשה שינוי אחד שאפשר לבדוק או לבטל.' : `Stash עשה ${ltr(String(n), 'he')} שינויים שאפשר לבדוק או לבטל.`),
    slide: (ref) => `שקף ${ltr(String(ref), 'he')}`,
    recapHeadline: (cls, topic) => (topic ? `${cls}: ${topic}` : `${cls}: סיכום ההרצאה`),
    chapter: (n) => `חלק ${ltr(String(n), 'he')}`,
    atTime: (ms) => ltr(fmtTime(ms), 'he'),
    linkedWhy: (t, words) => `זה מתאים למה שנאמר ב-${ltr(t, 'he')} (${words}).`,
    askNothing: 'עוד לא מצאתי את זה בהרצאה.',
    askFound: (t, quote) => `ב-${ltr(t, 'he')} המרצה אמר/ה: „${quote}”`,
    untitledDrop: 'פריט בלי שם',
    listenNotice: {
      title: 'לתמלל את ההרצאה?',
      body: 'Stash יהפוך את מה שנאמר לטקסט על המחשב הזה וישתף את הטקסט עם הכיתה. שום הקלטה לא נשמרת ולא נשלחת. כל מי שבכיתה יראה שאת/ה מתמלל/ת. מאשרים את זה רק פעם אחת בכיתה הזאת.',
      confirm: 'להתחיל לתמלל',
      cancel: 'לא עכשיו',
    },
  },
};

export const words = (lang) => (lang === 'he' ? W.he : W.en);
/** The lecture's language: its own setting, else Hebrew when the class name is Hebrew. */
export const lectureLang = (session, className) =>
  session?.lang === 'he' || session?.lang === 'en' ? session.lang : /[א-ת]/.test(String(className ?? '')) ? 'he' : 'en';
