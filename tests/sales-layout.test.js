const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('sales keeps ordered sections for reports, accounts, and order editing', () => {
  const html = fs.readFileSync('sales.html', 'utf8');
  const sales = html.indexOf('id="sales-report-section"');
  const finance = html.indexOf('id="finance"');
  const orders = html.indexOf('id="orders-section"');
  assert.ok(sales >= 0 && sales < finance && finance < orders);
  for (const href of ['#sales-report-section', '#finance', '#orders-section']) {
    assert.ok(html.includes(`href="${href}"`), href);
  }
  assert.match(html, /class="sales-section sales-report-section"/);
  assert.match(html, /class="sales-section finance-section finance-merge"/);
  assert.match(html, /class="sales-section edit-orders"/);
  assert.ok(html.includes('id="sales-orders"'));
  assert.ok(html.includes('expenses.js'));
});

test('sales section navigation and cards have a mobile layout', () => {
  const css = fs.readFileSync('sales.css', 'utf8');
  assert.match(css, /\.sales-section\{/);
  assert.match(css, /\.sales-section-nav\{/);
  assert.match(css, /@media\(max-width:700px\)/);
  assert.match(css, /\.sales-section-nav\{grid-template-columns:1fr/);
});
