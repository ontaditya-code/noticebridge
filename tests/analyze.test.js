const test = require('node:test');
const assert = require('node:assert/strict');
const SAMPLE = require('../sample.js');
const { analyze, calendarFile, findDates, simple } = require('../analyze.js');

const dates = (text) => analyze(text).dates.map((d) => [d.label, d.value]);

test('sample notice: dates, fee, times', () => {
  const m = analyze(SAMPLE);
  assert.equal(m.subject, 'Annual Examination Schedule for Classes IX and X');
  assert.deepEqual(m.dates.map((d) => [d.label, d.value]), [
    ['Notice issued', '3 December 2026'], ['Exam starts', '15 January 2027'], ['Exam ends', '29 January 2027'],
    ['Deadline', '8 January 2027'], ['Deadline', '5 January']]);
  assert.deepEqual(m.misc.filter((x) => x.label === 'Fee').map((x) => x.value), ['Rs. 850']);
  assert.deepEqual(m.misc.filter((x) => x.label === 'Time').map((x) => x.value), ['9:00 AM to 12:00 PM', '8:30 AM', '10:00 AM and 2:00 PM']);
});

test('every result keeps evidence that is really in the notice', () => {
  const m = analyze(SAMPLE);
  const flat = SAMPLE.replace(/\s+/g, ' ');
  for (const item of [...m.dates, ...m.misc, ...m.rules, ...m.checks]) assert.ok(flat.includes(item.ev), item.ev);
  for (const item of [...m.dates, ...m.misc.filter((x) => x.label !== 'Place')]) assert.ok(item.ev.includes(item.value), item.value);
});

test('date formats', () => {
  const iso = (s) => findDates(s).map((d) => d.iso);
  assert.deepEqual(iso('on 2027-01-15'), ['2027-01-15']);
  assert.deepEqual(iso('on 1st of March 2027'), ['2027-03-01']);
  assert.deepEqual(iso('on March 1, 2027'), ['2027-03-01']);
  assert.deepEqual(iso('on 25/12/2026 and 12.25.26'), ['2026-12-25', '2026-12-25']);
  assert.deepEqual(iso('Block B, Class 10, roll 42'), []);
});

test('uncertain dates are flagged, not guessed', () => {
  for (const [text, reason] of [['5/6/2027', /day\/month/], ['5 January', /year/], ['31 February 2027', /not a real/], ['45/13/2027', /not a real/]]) {
    const [d] = findDates(text);
    assert.match(d.flag, reason);
    assert.equal(d.iso, null);
  }
});

test('the word "may" is not always a month', () => {
  assert.deepEqual(findDates('Each class may 5 times apply'), []);
  assert.equal(findDates('on May 5, 2027')[0].iso, '2027-05-05');
});

test('"latest" is not mistaken for a test', () => {
  assert.deepEqual(dates('The latest newsletter is out on 3 March 2027.'), [['Date', '3 March 2027']]);
});

test('low confidence photos and changeable details are flagged', () => {
  assert.match(analyze('The fee is Rs. 500.', 60).misc[0].flag, /low confidence/);
  assert.equal(analyze('The fee is Rs. 500.', 95).misc[0].flag, null);
  assert.match(analyze('The tentative exam date is 3 March 2027.').dates[0].flag, /tentative/);
});

test('simple words and empty notices', () => {
  assert.equal(simple('Kindly pay on or before Monday'), 'Please pay by Monday');
  assert.deepEqual(analyze('Hello there').key, []);
});

test('calendar only holds certain dates', () => {
  const file = calendarFile(analyze(SAMPLE).dates);
  assert.deepEqual(file.match(/DTSTART;VALUE=DATE:\d+/g).map((s) => s.slice(-8)), ['20270115', '20270129', '20270108']);
  assert.ok(file.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
  assert.equal(calendarFile(analyze('Fees are due on 5 January.').dates), null);
});
