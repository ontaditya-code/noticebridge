/* NoticeBridge's reading engine. It only uses rules and never invents anything:
   each result keeps the exact sentence it came from (`ev`). */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const M = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DATE = new RegExp(
  '\\b(?<y1>\\d{4})-(?<m1>\\d{2})-(?<d1>\\d{2})\\b' +
  `|\\b(?<d2>\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?<m2>${M})\\b\\.?(?:,?\\s+(?<y2>\\d{4})\\b)?` +
  `|\\b(?<m3>${M})\\.?\\s+(?<d3>\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(?<y3>\\d{4})\\b)?` +
  '|\\b(?<a>\\d{1,2})[/.-](?<b>\\d{1,2})[/.-](?<y4>\\d{4}|\\d{2})\\b', 'gi');
const FEE = /(?:Rs\.?|₹|INR|USD|GBP|\$|€|£)\s?\d[\d,]*(?:\.\d+)?|\b\d[\d,]*(?:\.\d+)?\s?(?:rupees|rs)\b/gi;
const T = '(?:\\d{1,2}(?::\\d{2})?\\s?(?:a\\.?m\\b\\.?|p\\.?m\\b\\.?)|\\d{1,2}:\\d{2})';
const TIME = new RegExp(`\\b${T}(?:\\s?(?:to|-|–|and)\\s?${T})?`, 'gi');
const PLACE = /\b(?:\w+\s+){0,2}(?:hall|room|laborator(?:y|ies)|lab|block\s+[a-z]|building|auditorium|ground|gate|office|library|campus)\b/gi;
const HEDGE = /\b(tentative|tentatively|may change|subject to change|likely|expected|approximately|to be announced|tba|will be informed|will be intimated)\b/i;
const RULE = /\b(must|should|shall|required|compulsory|mandatory|not (?:be )?(?:allowed|permitted)|do not|don't|please|kindly|ensure|bring|carry|submit|report|reach)\b/i;
const BANNED = /\bnot (?:be )?(?:allowed|permitted)\b/i;
const DOCUMENT = /\b(bring|carry|produce|attach|submit)\b/i;
const ACTION = /\b(must|required|compulsory|mandatory|bring|carry)\b/i;
const CHANGEABLE = 'The notice calls this tentative or changeable.';
const LOW_CONFIDENCE = 'The photo was read with low confidence, and digits are easy to misread. Compare with the image.';
const PLAIN_WORDS = { commence: 'begin', conclude: 'end', kindly: 'please', 'on or before': 'by', 'prior to': 'before', permitted: 'allowed', shall: 'must', examination: 'exam', examinations: 'exams', submitting: 'handing in', intimated: 'told' };

const simple = (s) => Object.entries(PLAIN_WORDS)
  .reduce((text, [hard, easy]) => text.replace(new RegExp(`\\b${hard}\\b`, 'gi'), easy), s)
  .replace(/^\w/, (c) => c.toUpperCase());

/** Joins lines the photo broke in half, then splits the text into sentences. */
function sentencesOf(text) {
  const merged = [];
  for (const line of text.split(/\n+/).map((l) => l.trim()).filter(Boolean)) {
    const last = merged[merged.length - 1];
    if (last && last.length > 45 && !/[.!?:]$/.test(last) && /^[a-z0-9(]/.test(line)) merged[merged.length - 1] = last + ' ' + line;
    else merged.push(line);
  }
  return merged.flatMap((l) => l.split(/(?<=[.!?])(?<!\bRs\.)\s+(?=[A-Z])/)).map((s) => s.trim()).filter((s) => s.length > 3);
}

const pad = (n) => String(n).padStart(2, '0');
function realDate(year, month, day) {
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

/** Finds dates. `iso` is set only when the full date is certain. */
function findDates(sentence) {
  const found = [];
  for (const match of sentence.matchAll(DATE)) {
    const g = match.groups;
    // "Students may 5 ..." is the verb, not the month.
    if (g.m3 === 'may') continue;
    let year = +(g.y1 || g.y2 || g.y3 || g.y4 || 0);
    if (g.y4 && g.y4.length === 2) year += 2000;
    let day = +(g.d1 || g.d2 || g.d3 || 0);
    let month = g.m1 ? +g.m1 : MONTHS.indexOf((g.m2 || g.m3 || '').slice(0, 3).toLowerCase()) + 1;
    let flag = null;
    if (g.a) {
      const [a, b] = [+g.a, +g.b];
      [day, month] = b > 12 ? [b, a] : [a, b];
      if (a <= 12 && b <= 12 && a !== b) flag = 'This numeric date could be day/month or month/day. Confirm with the school.';
    }
    if (!realDate(year || 2024, month, day)) flag = 'This is not a real calendar date. It may have been misread.';
    else if (!year) flag = 'The year is not stated in the notice.';
    found.push({ value: match[0].trim().replace(/\.$/, ''), index: match.index, flag, iso: flag ? null : `${year}-${pad(month)}-${pad(day)}` });
  }
  return found;
}

function dateLabel(sentence, before) {
  if (/^date\s*:/i.test(sentence)) return 'Notice issued';
  if (/\b(last date|on or before|deadline|due|submit\w*|paid|pay)\b/i.test(sentence)) return 'Deadline';
  if (!/\b(exam\w*|tests?|practicals?|assessments?)\b/i.test(sentence)) return 'Date';
  // The nearest verb decides: "will commence on X and will conclude on Y".
  const verbs = before.match(/\b(commenc|begin|start|conclud|end|finish)\w*/gi);
  if (!verbs) return 'Exam';
  return /^(commenc|begin|start)/i.test(verbs[verbs.length - 1]) ? 'Exam starts' : 'Exam ends';
}

function analyze(text, confidence = null) {
  const sentences = sentencesOf(text);
  const model = { subject: null, dates: [], misc: [], rules: [], checks: [], key: [] };
  const lowConfidence = confidence !== null && confidence < 80 ? LOW_CONFIDENCE : null;
  const subject = sentences.find((s) => /^subject\s*[:-]/i.test(s));
  if (subject) model.subject = subject.replace(/^subject\s*[:-]\s*/i, '');

  for (const s of sentences) {
    if (/^(dear|principal|yours)\b/i.test(s)) continue;
    const changeable = HEDGE.test(s) ? CHANGEABLE : null;
    const flag = changeable || lowConfidence;
    let useful = false;

    for (const d of findDates(s)) {
      const label = dateLabel(s, s.slice(0, d.index));
      model.dates.push({ label, value: d.value, ev: s, flag: d.flag || flag, iso: d.iso });
      if (label === 'Deadline' || label.startsWith('Exam')) model.checks.push({ t: `${label}: ${d.value}`, ev: s });
      useful = true;
    }
    for (const fee of s.match(FEE) || []) {
      model.misc.push({ label: 'Fee', value: fee.trim(), ev: s, flag });
      const payment = /\b(pay|paid|payment)\b/i.test(s) ? ' (payment is mentioned in the notice)' : '';
      model.checks.push({ t: `Fee: ${fee.trim()}${payment}`, ev: s });
      useful = true;
    }
    for (const time of s.match(TIME) || []) {
      model.misc.push({ label: 'Time', value: time.trim().replace(/\s+/g, ' ').replace(/(?<![ap]\.m)\.$/i, ''), ev: s, flag });
      useful = true;
    }
    const places = [...new Set((s.match(PLACE) || []).map((p) => p.replace(/^(?:(?:the|a|in|at|to|of|from|inside)\s+)+/i, '').trim()))];
    if (places.length) {
      model.misc.push({ label: 'Place', value: places.join(', '), ev: s, flag: null });
      useful = true;
    }
    if (RULE.test(s) && !/^(subject|date)\s*:/i.test(s)) {
      const isDocument = DOCUMENT.test(s) && !BANNED.test(s);
      model.rules.push({ label: isDocument ? 'Bring or hand in' : 'Rule', value: simple(s), ev: s, flag: changeable });
      if (ACTION.test(s) || isDocument) model.checks.push({ t: simple(s), ev: s });
      useful = true;
    }
    if (useful && !/^(subject|date|circular)\b/i.test(s) && !/^[A-Z .]{6,}$/.test(s)) model.key.push(s);
  }
  const seen = new Set();
  model.checks = model.checks.filter((c) => !seen.has(c.t) && seen.add(c.t));
  return model;
}

/** Makes an .ics calendar file from the certain dates, or returns null if there are none. */
function calendarFile(dates) {
  const certain = dates.filter((d) => d.iso && !d.flag && d.label !== 'Notice issued');
  if (!certain.length) return null;
  const clean = (s) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
  // Calendar lines may be at most 75 bytes, so long ones continue on a new line after a space.
  const fold = (line) => {
    const out = [''];
    for (const ch of line) {
      if (new TextEncoder().encode(out[out.length - 1] + ch).length > 74) out.push(' ');
      out[out.length - 1] += ch;
    }
    return out.join('\r\n');
  };
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NoticeBridge//EN'];
  certain.forEach((d, i) => lines.push('BEGIN:VEVENT', `UID:${stamp}-${i}@noticebridge`, `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${d.iso.replace(/-/g, '')}`, `SUMMARY:${clean(d.label)}`, `DESCRIPTION:${clean(d.ev)}`, 'END:VEVENT'));
  return [...lines, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}

if (typeof module !== 'undefined') module.exports = { analyze, calendarFile, findDates, sentencesOf, simple };
