const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const dashboard = require('../sales-dashboard.js');

test('sales dashboard period presets use Cairo date ranges', () => {
  assert.deepEqual(dashboard.periodRange('today', '2026-12-20'), { from: '2026-12-20', to: '2026-12-20' });
  assert.deepEqual(dashboard.periodRange('7', '2026-12-20'), { from: '2026-12-14', to: '2026-12-20' });
  assert.deepEqual(dashboard.periodRange('30', '2026-12-20'), { from: '2026-11-21', to: '2026-12-20' });
  assert.deepEqual(dashboard.periodRange('month', '2026-12-20'), { from: '2026-12-01', to: '2026-12-20' });
  assert.deepEqual(dashboard.periodRange('3months', '2026-12-20'), { from: '2026-09-20', to: '2026-12-20' });
  assert.deepEqual(dashboard.periodRange('6months', '2026-12-20'), { from: '2026-06-20', to: '2026-12-20' });
  assert.deepEqual(dashboard.periodRange('year', '2026-12-20'), { from: '2025-12-20', to: '2026-12-20' });
  assert.deepEqual(dashboard.periodRange('3months', '2026-05-31'), { from: '2026-02-28', to: '2026-05-31' });
  assert.deepEqual(dashboard.periodRange('all', '2026-12-20'), { from: '', to: '', allTime: true });
  assert.equal(dashboard.periodRange('unknown', '2026-12-20'), null);
  assert.equal(dashboard.periodRange('30', '2026-02-30'), null);
});

test('sales dashboard calculates collection rate without dividing by zero', () => {
  assert.equal(dashboard.collectionRate(200, 50), 25);
  assert.equal(dashboard.collectionRate(0, 0), null);
  assert.equal(dashboard.collectionRate('invalid', 10), null);
});

test('sales dashboard trend rows are chronological, valid, and limited', () => {
  const rows = dashboard.trendRows([
    { day: '2026-12-20', ordered: 20, paid: 10, orders: 2 },
    { day: '2026-12-18', ordered: 10, paid: 5, orders: 1 },
    { day: '2026-12-19', ordered: 15, paid: 8, orders: 1 },
    { day: 'not-a-date', ordered: 100, paid: 100, orders: 1 },
    { day: '2026-12-21', ordered: -1, paid: 2, orders: 1 }
  ], 2);
  assert.deepEqual(rows.map(row => row.day), ['2026-12-19', '2026-12-20']);
  assert.deepEqual(dashboard.trendRows(null), []);
});

test('sales dashboard summarizes order and payment statuses safely', () => {
  const summary = dashboard.summarizeOrders([
    { order_status: 'جديد', payment_status: 'غير مدفوع' },
    { order_status: 'جديد', payment_status: 'مدفوع' },
    { order_status: 'تم التسليم', payment_status: 'مدفوع' },
    { order_status: 'unknown', payment_status: 'unknown' }
  ]);
  assert.equal(summary.total, 4);
  assert.equal(summary.statuses['جديد'], 2);
  assert.equal(summary.statuses['تم التسليم'], 1);
  assert.equal(summary.other, 1);
  assert.equal(summary.payments['مدفوع'], 2);
  assert.equal(summary.payments['غير مدفوع'], 1);
});

test('sales dashboard assets and controls are connected to the Sales page', () => {
  const html = fs.readFileSync('sales.html', 'utf8');
  const css = fs.readFileSync('sales.css', 'utf8');
  assert.match(html, /sales-dashboard\.js/);
  assert.match(html, /data-period="7"/);
  assert.match(html, /id="sales-trend"/);
  assert.match(html, /id="payment-bars"/);
  assert.match(html, /id="order-overview"/);
  assert.match(css, /\.dashboard-visual-grid\{/);
  assert.match(css, /\.trend-chart\{/);
  assert.match(css, /@media\(max-width:700px\)/);
});
