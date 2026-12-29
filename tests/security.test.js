const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');

const staffPages = ['admin.html', 'sales.html', 'inventory.html', 'kitchen.html', 'menu-admin.html', 'recipes.html', 'costs.html', 'quantity-calculator.html'];

test('staff pages keep a strict CSP and a no-referrer policy', () => {
  for (const page of staffPages) {
    const html = fs.readFileSync(page, 'utf8');
    assert.match(html, /Content-Security-Policy/, page);
    assert.match(html, /script-src 'self'/, page);
    assert.doesNotMatch(html, /script-src[^;]*unsafe-inline/, page);
    assert.match(html, /name="referrer" content="no-referrer"/, page);
  }
});

test('tracking page has a strict CSP and no inline scripts', () => {
  const html = fs.readFileSync('track.html', 'utf8');
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /script-src 'self'/);
  assert.match(html, /connect-src https:\/\/zpdwiaukwigusvbxojfe\.supabase\.co/);
  assert.doesNotMatch(html, /<script>/);
});

test('expenses redirect keeps its inline script hash-pinned under CSP', () => {
  const html = fs.readFileSync('expenses.html', 'utf8');
  assert.match(html, /Content-Security-Policy/);
  const inline = [...html.matchAll(/<script>([^<]*)<\/script>/g)].map(match => match[1]);
  assert.equal(inline.length, 1);
  const hash = crypto.createHash('sha256').update(inline[0]).digest('base64');
  assert.ok(html.includes(`'sha256-${hash}'`), 'CSP must pin the exact inline redirect script');
  assert.match(html, /sales\.html#finance/);
});

test('storefront sets a referrer policy', () => {
  assert.match(fs.readFileSync('index.html', 'utf8'), /name="referrer" content="no-referrer"/);
});

test('public config never carries a privileged key', () => {
  const config = fs.readFileSync('supabase-config.js', 'utf8');
  assert.doesNotMatch(config, /service_role|sb_secret_/);
  assert.match(config, /supabaseAnonKey/);
});

test('service worker caches only the offline notice', () => {
  const worker = fs.readFileSync('service-worker.js', 'utf8');
  assert.match(worker, /offline\.html/);
  assert.doesNotMatch(worker, /rest\/v1|auth\/v1/);
});
