// @ts-nocheck
// Deno integration test with real PDF generation and a mocked Telegram fetch.
// Run from the repository root: deno run --allow-all tests/manual/order-alert-invoice.ts
import PDFDocument from "npm:pdfkit@0.17.2";
import reshaper from "npm:arabic-reshaper@1.1.0";
import bidiFactory from "npm:bidi-js@1.0.0/dist/bidi.mjs";

function equal(actual: unknown, expected: unknown, label: string) {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}
function ok(value: unknown, label: string) {
  if (!value) throw new Error(label);
}

// Import the exact handler-only module through a data URL, matching the
// connector-compatible hosted bootstrap. This also exercises npm's nested
// default-export interop instead of bypassing it with supplied dependencies.
const handlerSource = await Deno.readTextFile(
  new URL("../../supabase/functions/order-alert/handler.ts", import.meta.url),
);
const handlerBytes = new TextEncoder().encode(handlerSource);
let handlerBinary = "";
for (let i = 0; i < handlerBytes.length; i += 32768) {
  handlerBinary += String.fromCharCode(...handlerBytes.subarray(i, i + 32768));
}
const api = await import(`data:text/javascript;base64,${btoa(handlerBinary)}`);

const bidi = bidiFactory();
const mixed = "2026-12-21 · 12:00 ص (منتصف الليل) · Africa/Cairo";
equal(
  api.pdfVisualText(mixed, "ltr", reshaper, bidi).text,
  "2026-12-21 · 12:00 (ﻞﻴﻠﻟﺍ ﻒﺼﺘﻨﻣ) ﺹ · Africa/Cairo",
  "LTR mixed-direction visual order",
);
equal(
  api.pdfVisualText(mixed, "rtl", reshaper, bidi).text,
  "Africa/Cairo · (ﻞﻴﻠﻟﺍ ﻒﺼﺘﻨﻣ) ﺹ 12:00 · 2026-12-21",
  "RTL mixed-direction visual order and bracket mirroring",
);
equal(
  api.pdfVisualText("فاتورة طلب", "auto", reshaper, bidi).text,
  "ﺐﻠﻃ ﺓﺭﻮﺗﺎﻓ",
  "Arabic shaping and visual order",
);

const env: Record<string, string> = {
  ORDER_ALERT_WEBHOOK_SECRET: "private",
  TELEGRAM_BOT_TOKEN: "fake-token",
  TELEGRAM_CHAT_ID: "12345",
};
// The generated function reads Deno.env directly; these are synthetic values.
for (const [key, value] of Object.entries(env)) Deno.env.set(key, value);
const calls: Array<{ url: string; options: RequestInit }> = [];
globalThis.fetch = async (url, options) => {
  calls.push({ url: String(url), options: options || {} });
  return { ok: true, json: async () => ({ ok: true }) } as Response;
};
const order = {
  id: "11111111-1111-4111-8111-111111111111",
  order_number: 100123,
  created_at: "2026-01-01T00:00:00Z",
  customer_name: "اختبار العميل",
  phone: "01000000000",
  fulfillment: "توصيل",
  address: "عنوان تجريبي",
  payment_method: "كاش عند الاستلام",
  order_status: "جديد",
  payment_status: "غير مدفوع",
  items: [{ name: "تيراميسو كلاسيك - كاملة", quantity: 2, price: 120 }],
  subtotal: 240,
  delivery_fee: 20,
  total: 260,
  delivery_date: "2026-12-21",
  delivery_time: "24:00",
  notes: "طلب تجريبي",
};
const request = new Request("https://example.invalid/order-alert", {
  method: "POST",
  headers: { "x-order-alert-secret": "private", "content-type": "application/json" },
  body: JSON.stringify({ order }),
});
const response = await api.handleRequest(request);
equal(response.status, 200, "mocked order alert status");
equal(calls.length, 1, "Telegram call count");
ok(calls[0].url.endsWith("/sendDocument"), "must use sendDocument");
const form = calls[0].options.body as FormData;
ok(form instanceof FormData, "Telegram body must be multipart form data");
equal(form.get("chat_id"), "12345", "owner chat only");
const attachment = form.get("document") as File;
ok(attachment instanceof File, "PDF attachment missing");
equal(attachment.type, "application/pdf", "attachment MIME type");
equal(attachment.name, "invoice-100123.pdf", "attachment filename");
const bytes = new Uint8Array(await attachment.arrayBuffer());
equal(new TextDecoder().decode(bytes.slice(0, 8)), "%PDF-1.3", "PDF signature");
ok(bytes.byteLength > 1000, "generated PDF is unexpectedly small");

// The hosted bootstrap supplies dependencies through a lazy callback. Verify
// that path as well as the legacy empty-payload path, which must not load PDF
// dependencies or generate an invoice.
const callbackRequest = new Request("https://example.invalid/order-alert", {
  method: "POST",
  headers: { "x-order-alert-secret": "private", "content-type": "application/json" },
  body: JSON.stringify({ order }),
});
const callbackResponse = await api.handleRequest(callbackRequest, {
  loadDependencies: async () => ({ PDFDocument, reshaper, bidiFactory }),
});
equal(callbackResponse.status, 200, "hosted dependency callback status");
equal(calls.length, 2, "hosted dependency callback Telegram call count");
ok(calls[1].url.endsWith("/sendDocument"), "hosted callback must use sendDocument");

let legacyLoaderCalls = 0;
const legacyRequest = new Request("https://example.invalid/order-alert", {
  method: "POST",
  headers: { "x-order-alert-secret": "private", "content-type": "application/json" },
  body: "{}",
});
const legacyResponse = await api.handleRequest(legacyRequest, {
  loadDependencies: async () => {
    legacyLoaderCalls += 1;
    return { PDFDocument, reshaper, bidiFactory };
  },
});
equal(legacyResponse.status, 200, "legacy alert status");
equal(legacyLoaderCalls, 0, "legacy alert must not load PDF dependencies");
equal(calls.length, 3, "legacy Telegram call count");
ok(calls[2].url.endsWith("/sendMessage"), "legacy alert must use sendMessage");

console.log("order-alert invoice: ALL ASSERTIONS PASSED");
