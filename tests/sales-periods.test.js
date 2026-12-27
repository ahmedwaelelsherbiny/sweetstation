const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

class Element {
  constructor() { this.children = []; this.disabled = false; this.hidden = false; this.value = ''; this.textContent = ''; this.events = {}; this.dataset = {}; this.classList = { toggle() {} }; }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = items; }
  addEventListener(name, handler) { this.events[name] = handler; }
}

function setup() {
  const ids = {};
  for (const id of ['login', 'dashboard', 'email', 'password', 'signin', 'logout', 'date-from', 'date-to', 'refresh', 'report', 'message', 'methods', 'daily', 'daily-empty', 'ordered-total', 'paid-total', 'pending-total', 'order-count', 'paid-count', 'pending-count', 'login-form', 'report-form', 'shown-period', 'print-report']) ids[id] = new Element();
  ids.dashboard.hidden = true;
  ids['report-form'].dataset.allTime = 'false';
  const calls = [], printed = [];
  const report = { basis: 'items_subtotal_v1', order_count: 1, cancelled_count: 0, paid_count: 1, pending_count: 0, ordered_total: 100, paid_total: 100, pending_total: 0, daily: [], methods: [] };
  const backend = { config() {}, async call(path, body, token) {
    calls.push({ path, body, token });
    if (path.includes('/auth/')) return { access_token: 'staff', expires_in: 3600 };
    if (path.endsWith('ss_is_staff')) return true;
    if (path.endsWith('ss_sales_report_v2')) return report;
    if (path.endsWith('ss_sales_insights')) return null;
    throw Error('unexpected ' + path);
  } };
  const document = { getElementById: id => ids[id] || null, createElement: () => new Element(), addEventListener() {}, dispatchEvent() {} };
  const AdminPrint = { report(...args) { printed.push(args); }, clear() {} };
  vm.runInNewContext(fs.readFileSync('sales.js', 'utf8'), { document, SweetBackend: backend, AdminPrint, Intl, Date, Number, String, Promise, SweetTime: require('../time-format.js'), Event: class { constructor(type, init) { this.type = type; if (init) Object.assign(this, init); } } });
  return { ids, calls, printed };
}
const submit = () => ({ preventDefault() {} });
const flush = () => new Promise(resolve => setImmediate(resolve));

test('all-time Sales reports send null dates and print an all-time label', async () => {
  const h = setup(), d = h.ids;
  await d['login-form'].events.submit(submit());
  d['date-from'].value = ''; d['date-to'].value = '';
  d['date-from'].required = false; d['date-to'].required = false;
  d['report-form'].dataset.allTime = 'true';
  d['report-form'].events.submit(submit());
  await flush();
  const reportCall = h.calls.filter(call => call.path.endsWith('ss_sales_report_v2')).at(-1);
  const insightCall = h.calls.filter(call => call.path.endsWith('ss_sales_insights')).at(-1);
  assert.equal(reportCall.body.p_from, null); assert.equal(reportCall.body.p_to, null);
  assert.equal(insightCall.body.p_from, null); assert.equal(insightCall.body.p_to, null);
  assert.equal(d['shown-period'].textContent, 'كل الوقت');
  d['print-report'].onclick();
  assert.equal(h.printed[0][4], true);
});

test('bounded Sales periods retain the 366-day validation', async () => {
  const h = setup(), d = h.ids;
  await d['login-form'].events.submit(submit());
  d['report-form'].dataset.allTime = 'false';
  d['date-from'].value = '2020-01-01'; d['date-to'].value = '2022-01-01';
  d['report-form'].events.submit(submit());
  await flush();
  assert.equal(d.report.hidden, true);
  assert.match(d.message.textContent, /٣٦٦/);
});
