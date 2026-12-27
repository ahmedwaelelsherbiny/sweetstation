const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('supabase/functions/order-alert/index.ts', 'utf8');
const order = {
  id: '11111111-1111-4111-8111-111111111111',
  order_number: 100123,
  created_at: '2026-01-01T00:00:00Z',
  customer_name: 'اختبار العميل',
  phone: '01000000000',
  fulfillment: 'توصيل',
  address: 'عنوان تجريبي',
  payment_method: 'كاش عند الاستلام',
  order_status: 'جديد',
  payment_status: 'غير مدفوع',
  items: [{ name: 'صنف تجريبي', quantity: 2, price: 120 }],
  subtotal: 240,
  delivery_fee: 20,
  total: 260,
  delivery_date: '2026-12-21',
  delivery_time: '18:30:00',
};

function setup(result = true) {
  let handler;
  const sent = [];
  const module = { exports: {} };
  const env = {
    ORDER_ALERT_WEBHOOK_SECRET: 'private',
    TELEGRAM_BOT_TOKEN: 'token',
    TELEGRAM_CHAT_ID: '123',
  };
  const context = {
    Deno: { env: { get: (key) => env[key] }, serve: (callback) => { handler = callback; } },
    Response,
    Request,
    Headers,
    Blob,
    FormData,
    AbortSignal,
    module,
    exports: module.exports,
    fetch: async (url, options) => {
      sent.push({ url: String(url), options });
      return { ok: result, json: async () => ({ ok: result }) };
    },
  };
  vm.runInNewContext(source, context);
  return { handler, sent, env, exports: module.exports };
}

function request(body, secret = 'private') {
  return new Request('https://example.invalid/order-alert', {
    method: 'POST',
    headers: { 'x-order-alert-secret': secret, 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

test('alert rejects requests lacking the private database secret', async () => {
  const h = setup();
  const response = await h.handler({ method: 'POST', headers: new Headers() });
  assert.equal(response.status, 401);
  assert.equal(h.sent.length, 0);
});

test('legacy empty alert still sends only a generic message', async () => {
  const h = setup();
  const response = await h.handler({
    method: 'POST',
    headers: new Headers({ 'x-order-alert-secret': 'private' }),
  });
  assert.equal(response.status, 200);
  const body = JSON.parse(h.sent[0].options.body);
  assert.equal(body.chat_id, '123');
  assert.match(body.text, /طلب جديد/);
  assert.deepEqual(Object.keys(body).sort(), ['chat_id', 'text']);
});

test('new order sends a PDF document to the configured owner chat', async () => {
  const h = setup();
  const pdf = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 51]);
  const response = await h.exports.handleRequest(request({ order }), { pdf });
  assert.equal(response.status, 200);
  assert.equal(h.sent.length, 1);
  assert.match(h.sent[0].url, /\/sendDocument$/);
  const form = h.sent[0].options.body;
  assert.equal(form.get('chat_id'), '123');
  assert.match(form.get('caption'), /100123/);
  assert.match(form.get('caption'), /260 EGP/);
  const file = form.get('document');
  assert.equal(file.name, 'invoice-100123.pdf');
  assert.equal(file.type, 'application/pdf');
  assert.deepEqual([...new Uint8Array(await file.arrayBuffer())], [...pdf]);
});

test('telegram failures are reported without leaking secrets', async () => {
  const h = setup(false);
  const response = await h.exports.handleRequest(request({ order }), {
    pdf: new Uint8Array([37, 80, 68, 70]),
  });
  assert.equal(response.status, 502);
  assert.doesNotMatch(await response.text(), /token|123/);
});

test('invalid order payload is rejected without calling Telegram', async () => {
  const h = setup();
  const response = await h.exports.handleRequest(request({ order: { id: 'bad' } }));
  assert.equal(response.status, 400);
  assert.equal(h.sent.length, 0);
});

test('PDF-only date and midnight formatting preserves display contracts', () => {
  const h = setup();
  assert.equal(
    h.exports.formatAppointment('2026-12-21', '24:00', 'ar'),
    '2026-12-21 · ١٢:٠٠ ص (منتصف الليل) · Africa/Cairo',
  );
  assert.equal(
    h.exports.formatAppointment('2026-12-21', '24:00', 'en'),
    '2026-12-21 · 12:00 AM (midnight) · Africa/Cairo',
  );
  assert.equal(
    h.exports.formatDateTime('2026-01-01T00:00:00Z', 'en', { seconds: true }),
    '01/01/2026 · 02:00:00 AM',
  );
});

test('oversized payloads are rejected before parsing or delivery', async () => {
  const h = setup();
  const response = await h.exports.handleRequest(request(`{"order":${' '.repeat(70000)}}`));
  assert.equal(response.status, 413);
  assert.equal(h.sent.length, 0);
});

test('database migration sends the committed order only on insert', () => {
  const migration = fs.readFileSync(
    'supabase/migrations/20261227120000_order_alert_invoice.sql',
    'utf8',
  );
  assert.match(migration, /after insert on sweetstation\.orders/);
  assert.doesNotMatch(migration, /after update on sweetstation\.orders/);
  for (const field of [
    'id', 'order_number', 'created_at', 'customer_name', 'phone',
    'fulfillment', 'address', 'payment_method', 'notes', 'items',
    'subtotal', 'delivery_fee', 'total', 'order_status', 'payment_status',
    'delivery_date', 'delivery_time',
  ]) {
    assert.match(migration, new RegExp(`'${field}', new\\.${field}`));
  }
  assert.match(migration, /exception when others then/);
  assert.deepEqual(
    [...migration.matchAll(/drop trigger if exists (\S+) on sweetstation\.orders/g)].map((match) => match[1]),
    ['ss_notify_new_order'],
  );
});

test('generated function embeds the shared formatter and complete font license', () => {
  const shared = fs.readFileSync('time-format.js', 'utf8').trim();
  assert.ok(source.includes(shared), 'Edge function must embed time-format.js');
  const font = fs.readFileSync('scripts/order-alert/SweetStationInvoice-Regular.woff');
  const digest = require('node:crypto').createHash('sha256').update(font).digest('hex');
  assert.ok(source.includes(`Font SHA-256: ${digest}`));
  assert.ok(source.includes('// Copyright © 2017 IBM Corp. with Reserved Font Name "Plex"'));
  assert.ok(source.includes('// Sweet Station Invoice: modified IBM Plex Sans Arabic WOFF'));
  assert.ok(source.includes('// SIL OPEN FONT LICENSE Version 1.1'));
  assert.ok(source.includes('// TERMINATION'));
  const handler = fs.readFileSync('supabase/functions/order-alert/handler.ts', 'utf8');
  assert.ok(handler.includes('export { handleRequest'));
  assert.ok(handler.includes('supplied.loadDependencies'));
  assert.ok(!handler.includes('Deno.serve('), 'handler import must not start a second server');
});

test('connector bootstrap uses a pinned request-time module', () => {
  const hosted = fs.readFileSync('supabase/functions/order-alert/hosted.ts', 'utf8');
  assert.match(hosted, /const HANDLER_REF = "[0-9a-f]{40}"/);
  assert.ok(hosted.includes('application/vnd.github.raw'));
  assert.ok(hosted.includes('data:text/javascript;base64'));
  assert.ok(hosted.includes('loadDependencies: loadPdfDependencies'));
  assert.ok(hosted.includes('import("npm:bidi-js@1.0.0/dist/bidi.mjs")'));
  assert.ok(!hosted.includes('import { handleRequest } from "https://'));
});
