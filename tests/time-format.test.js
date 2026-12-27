const test = require('node:test');
const assert = require('node:assert/strict');
const time = require('../time-format.js');
const fs = require('node:fs');
const vm = require('node:vm');

test('formats stored 24-hour values as deterministic English 12-hour time', () => {
  const cases = [
    ['00:00', '12:00 AM'],
    ['12:00', '12:00 PM'],
    ['12:30', '12:30 PM'],
    ['13:05', '01:05 PM'],
    ['18:30:00', '06:30 PM'],
    ['23:59', '11:59 PM'],
    ['24:00', '12:00 AM']
  ];
  for (const [input, expected] of cases) assert.equal(time.formatTime(input, 'en'), expected, input);
});

test('accepts Arabic digits and formats Arabic AM/PM markers', () => {
  assert.equal(time.formatTime('18:30', 'ar'), '٠٦:٣٠ م');
  assert.equal(time.formatTime('١٨:٣٠', 'ar'), '٠٦:٣٠ م');
  assert.equal(time.formatTime('00:00', 'ar'), '١٢:٠٠ ص');
  assert.equal(time.formatTime('12:00 PM', 'ar'), '١٢:٠٠ م');
  assert.equal(time.formatTime('٦:٣٠ م', 'ar'), '٠٦:٣٠ م');
  assert.equal(time.formatTime('18:30', 'ar', { arabicDigits: false }), '06:30 م');
});

test('parses 12-hour input while retaining midnight and invalid-value handling', () => {
  assert.equal(time.parseTime('06:30 PM').hour, 18);
  assert.equal(time.parseTime('12:00 AM').hour, 0);
  assert.equal(time.parseTime('12:00 PM').hour, 12);
  assert.equal(time.parseTime('٦:٣٠ م').hour, 18);
  for (const value of ['', '24:01', '25:00', '13:00 PM', '06:60', 'not a time']) {
    assert.equal(time.parseTime(value), null, value);
    assert.equal(time.formatTime(value, 'en'), '', value);
  }
  assert.equal(time.formatDateTime(null, 'en'), '');
});

test('formats appointments without changing their stored 24-hour meaning', () => {
  assert.equal(
    time.formatAppointment('2026-12-21', '18:30:00', 'en'),
    '2026-12-21 · 06:30 PM · Africa/Cairo'
  );
  assert.equal(
    time.formatAppointment('2026-12-21', '24:00', 'en'),
    '2026-12-21 · 12:00 AM (midnight) · Africa/Cairo'
  );
  assert.equal(
    time.formatAppointment('2026-12-21', '24:00', 'ar'),
    '2026-12-21 · ١٢:٠٠ ص (منتصف الليل) · Africa/Cairo'
  );
  assert.equal(
    time.formatAppointment('2026-12-21', '24:00', 'ar', { arabicDigits: false }),
    '2026-12-21 · 12:00 ص (منتصف الليل) · Africa/Cairo'
  );
});

test('checkout uses required time choices instead of a free-text time field', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  assert.match(html, /<select id="time"[^>]*required/);
  assert.doesNotMatch(html, /<input id="time"/);
  assert.match(html, /time-format\.js/);
});

test('uses Cairo for timestamps and preserves Sheets date text', () => {
  assert.equal(time.formatDateTime('2026-01-01T00:00:00Z', 'en'), '01/01/2026 · 02:00 AM');
  assert.equal(time.formatDateTime('2026-01-01T00:00:00Z', 'en', { seconds: true }), '01/01/2026 · 02:00:00 AM');
  assert.equal(time.formatDateString('20/12/2026, 18:30:00', 'en'), '20/12/2026, 06:30 PM');
  assert.equal(time.formatDateString('12/20/2026, 6:30:00 PM', 'en'), '12/20/2026, 06:30 PM');
  assert.equal(time.formatDateString('20/12/2026, 18:30:00', 'ar'), '20/12/2026, ٠٦:٣٠ م');
  assert.equal(time.formatDateString('٢٠/١٢/٢٠٢٦، ١٨:٣٠:٠٠', 'ar'), '٢٠/١٢/٢٠٢٦، ٠٦:٣٠ م');
  assert.equal(time.formatDateString('20/12/2026, 18:30:00', 'en', { seconds: true }), '20/12/2026, 06:30:00 PM');
  assert.equal(time.formatDateString('20/12/2026, 18:30', 'en', { seconds: true }), '20/12/2026, 06:30 PM');
});

test('legacy Apps Script keeps its independent formatter in sync', () => {
  const html = fs.readFileSync('apps-script/Dashboard.html', 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const context = { Intl, Date, String, Number };
  vm.createContext(context);
  vm.runInContext(script.slice(0, script.indexOf('const root=')), context);
  assert.equal(context.legacyTime('18:30'), '٠٦:٣٠ م');
  assert.equal(context.legacyTime('24:00'), '١٢:٠٠ ص');
  assert.equal(context.legacyDate('20/12/2026, 18:30:00'), '20/12/2026, ٠٦:٣٠:٠٠ م');
  assert.equal(context.legacyTime(new Date('2026-01-01T00:00:00Z'), true), '٠٢:٠٠:٠٠ ص');
});
