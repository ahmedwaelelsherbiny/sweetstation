const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const dashboard = require('../inventory-dashboard.js');

const material = (overrides = {}) => ({ id: 'm1', name: 'سكر', unit: 'g', balance: 100, consumed: 20, reorder_level: 10, unit_cost: 2, ...overrides });

test('inventory stock states match reorder levels and balances', () => {
  assert.equal(dashboard.stockState(material({ balance: 0 })), 'out');
  assert.equal(dashboard.stockState(material({ balance: -5 })), 'out');
  assert.equal(dashboard.stockState(material({ balance: 10, reorder_level: 10 })), 'low');
  assert.equal(dashboard.stockState(material({ balance: 5, reorder_level: 10 })), 'low');
  assert.equal(dashboard.stockState(material({ balance: 50, reorder_level: 10 })), 'ok');
  assert.equal(dashboard.stockState(material({ reorder_level: null })), 'unset');
  assert.equal(dashboard.stockState(material({ balance: 50, reorder_level: null })), 'unset');
  assert.equal(dashboard.stockState(null), 'unset');
});

test('inventory summary counts states and values only priced positive balances', () => {
  const summary = dashboard.summarizeInventory({
    materials: [
      material({ id: 'a', balance: 100, unit_cost: 2 }),
      material({ id: 'b', balance: 50, unit_cost: '3' }),
      material({ id: 'c', balance: -10, unit_cost: 5 }),
      material({ id: 'd', balance: 40, unit_cost: null }),
      material({ id: 'e', balance: 20, reorder_level: null, unit_cost: 1 })
    ],
    reviews: [{ order_id: 'x' }, { order_id: 'y' }]
  });
  assert.deepEqual(summary.counts, { total: 5, out: 1, low: 0, unset: 1, ok: 3 });
  assert.equal(summary.value, 200 + 150 + 20);
  assert.equal(summary.missingCost, 1);
  assert.equal(summary.priced, 4);
  assert.equal(summary.reviews, 2);
  assert.deepEqual(dashboard.summarizeInventory(null).counts, { total: 0, out: 0, low: 0, unset: 0, ok: 0 });
});

test('inventory status rows keep counts and percentages', () => {
  const rows = dashboard.statusRows({ total: 4, ok: 2, low: 1, out: 1, unset: 0 });
  assert.deepEqual(rows.map(row => row.key), ['ok', 'low', 'out', 'unset']);
  assert.deepEqual(rows.map(row => row.count), [2, 1, 1, 0]);
  assert.deepEqual(rows.map(row => row.percent), [50, 25, 25, 0]);
  assert.deepEqual(dashboard.statusRows({ total: 0 }).map(row => row.percent), [0, 0, 0, 0]);
});

test('inventory movement days use Cairo dates and the last seven days', () => {
  const days = dashboard.movementDays([
    { kind: 'receipt', created_at: '2026-12-27T10:00:00+02:00' },
    { kind: 'consumption', created_at: '2026-12-27T09:00:00+02:00' },
    { kind: 'consumption', created_at: '2026-12-26T23:30:00+02:00' },
    { kind: 'adjustment', created_at: '2026-12-21T00:30:00+02:00' },
    { kind: 'receipt', created_at: '2026-12-20T23:00:00+02:00' },
    { kind: 'consumption', created_at: 'not-a-date' },
    { kind: 'unknown', created_at: '2026-12-27T10:00:00+02:00' }
  ], '2026-12-27');
  assert.equal(days.length, 7);
  assert.equal(days[0].day, '2026-12-21');
  assert.equal(days[6].day, '2026-12-27');
  const byDay = Object.fromEntries(days.map(row => [row.day, row]));
  assert.equal(byDay['2026-12-27'].receipt, 1);
  assert.equal(byDay['2026-12-27'].consumption, 1);
  assert.equal(byDay['2026-12-27'].total, 2);
  assert.equal(byDay['2026-12-26'].consumption, 1);
  assert.equal(byDay['2026-12-21'].adjustment, 1);
  assert.equal(byDay['2026-12-20'], undefined);
  assert.equal(dashboard.movementDays(null, '2026-12-27').length, 7);
  assert.deepEqual(dashboard.movementDays([], 'invalid'), []);
});

test('inventory value rows rank priced stock and respect the limit', () => {
  const rows = dashboard.valueRows([
    material({ id: 'a', name: 'A', balance: 100, unit_cost: 2 }),
    material({ id: 'b', name: 'B', balance: 500, unit_cost: 1 }),
    material({ id: 'c', name: 'C', balance: 0, unit_cost: 9 }),
    material({ id: 'd', name: 'D', balance: -3, unit_cost: 9 }),
    material({ id: 'e', name: 'E', balance: 10, unit_cost: null }),
    material({ id: 'f', name: 'F', balance: 10, unit_cost: 'invalid' })
  ], 1);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, 'b');
  assert.equal(rows[0].value, 500);
  assert.deepEqual(dashboard.valueRows(null), []);
  assert.equal(dashboard.valueRows([material()], 5).length, 1);
});

test('inventory dashboard assets and controls are connected to the Inventory page', () => {
  const html = fs.readFileSync('inventory.html', 'utf8');
  const css = fs.readFileSync('inventory.css', 'utf8');
  const script = fs.readFileSync('inventory.js', 'utf8');
  assert.match(html, /inventory-dashboard\.js/);
  assert.match(html, /id="inventory-overview"/);
  for (const id of ['inv-total', 'inv-value', 'inv-out', 'inv-low', 'inv-reviews', 'inv-unset', 'inv-status-bars', 'inv-value-bars', 'inv-movement-chart', 'stock-filters']) assert.match(html, new RegExp(`id="${id}"`));
  for (const target of ['material-setup', 'package-setup', 'product-linking', 'stock-panel', 'adjust-panel', 'movements-panel']) assert.match(html, new RegExp(`id="${target}"`));
  assert.doesNotMatch(html, /id="stock-summary"/);
  assert.match(script, /InventoryDashboard\.render/);
  assert.match(script, /InventoryDashboard\.refresh/);
  assert.match(css, /\.inv-cards\{/);
  assert.match(css, /\.inv-movement-track\{/);
  assert.match(css, /\.stock-filters\{/);
});
