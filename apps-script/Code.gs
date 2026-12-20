/** Sweet Station orders and staff dashboard, standalone or spreadsheet-bound. */
const SPREADSHEET_ID = '10D5LGcPna915soHYVHQ-qYGeNzkIlrjejqm90OgnFUI';
const ORDER_SHEET = 'Sheet1';
const DELIVERY_FEE = 20;
// Keep these prices in sync with index.html. They are sample prices, not final prices.
const MENU = [
  ['تيراميسو كلاسيك - كاملة', 120], ['ليوبارد تيراميسو - كاملة', 250],
  ['تشيز كيك بلوبيري - كاملة', 550], ['كوكي باي بالشوكولاتة - كاملة', 300],
  ['تيراميسو كلاسيك - قطعة', 40], ['ليوبارد تيراميسو - قطعة', 60],
  ['تشيز كيك بلوبيري - قطعة', 95], ['كوكي باي بالشوكولاتة - قطعة', 70]
];
const HEADERS = ['رقم الطلب', 'الوقت', 'الاسم', 'الموبايل', 'طريقة الاستلام', 'العنوان', 'طريقة الدفع', 'المنتجات', 'المنتجات ج.م', 'التوصيل ج.م', 'الإجمالي ج.م', 'الملاحظات', 'حالة الطلب', 'حالة الدفع'];
const ORDER_STATES = ['جديد', 'قيد التحضير', 'جاهز', 'تم التسليم', 'ملغي'];
const PAYMENT_STATES = ['غير مدفوع', 'بانتظار المراجعة', 'مدفوع'];

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Sweet Station').addItem('تهيئة جدول الطلبات', 'setupOrders').addItem('لوحة المطبخ والطلبات', 'showDashboard').addToUi();
}
function getOrderSheet_() {
  const sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(ORDER_SHEET);
  if (!sheet) throw new Error('ورقة الطلبات غير موجودة.');
  const header = sheet.getRange(1, 1, 1, HEADERS.length).getDisplayValues()[0];
  if (header.some((value, index) => value !== HEADERS[index])) throw new Error('شغّل تهيئة جدول الطلبات أولاً، وتأكد من عناوين الأعمدة.');
  return sheet;
}
function setupOrders() {
  const sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(ORDER_SHEET);
  if (!sheet) throw new Error('ورقة Sheet1 غير موجودة.');
  if (sheet.getLastRow() !== 0 || sheet.getLastColumn() !== 0) {
    // Never overwrite existing data; allow rerunning on a correctly configured sheet.
    getOrderSheet_();
    Logger.log('جدول الطلبات مهيأ بالفعل.');
    return;
  }
  sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  Logger.log('تمت تهيئة جدول الطلبات.');
}
// For a standalone staff deployment: deploy this web app separately as "user accessing".
// The public order deployment must continue to execute as the owner.
function doGet() {
  requireStaff_();
  return HtmlService.createHtmlOutputFromFile('Dashboard').setTitle('Sweet Station | المطبخ');
}
function showDashboard() {
  getOrderSheet_();
  SpreadsheetApp.getUi().showSidebar(HtmlService.createHtmlOutputFromFile('Dashboard').setTitle('المطبخ والطلبات'));
}
// Fail closed if Google does not disclose the caller's email in this context.
function requireStaff_() {
  const email = (Session.getActiveUser().getEmail() || '').toLowerCase();
  const allowed = (PropertiesService.getScriptProperties().getProperty('STAFF_EMAILS') || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  if (!email || !allowed.includes(email)) throw new Error('غير مصرح. تأكد من حساب Google وقائمة STAFF_EMAILS.');
}
function listOrders() {
  requireStaff_();
  const sheet = getOrderSheet_();
  const last = sheet.getLastRow();
  if (last < 2) return [];
  return sheet.getRange(2, 1, last - 1, HEADERS.length).getDisplayValues().reverse();
}
function updateOrder(id, orderState, paymentState, expectedOrderState, expectedPaymentState) {
  requireStaff_();
  if (!/^SS-[A-Z0-9]+$/.test(id) || !ORDER_STATES.includes(orderState) || !PAYMENT_STATES.includes(paymentState)) throw new Error('بيانات غير صحيحة.');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getOrderSheet_();
    const last = sheet.getLastRow();
    if (last < 2) throw new Error('الطلب غير موجود.');
    const ids = sheet.getRange(2, 1, last - 1, 1).getDisplayValues();
    const index = ids.findIndex(row => row[0] === id);
    if (index < 0) throw new Error('الطلب غير موجود.');
    const current = sheet.getRange(index + 2, 13, 1, 2).getDisplayValues()[0];
    if (current[0] !== expectedOrderState || current[1] !== expectedPaymentState) throw new Error('الطلب اتغير من جهاز آخر. حدّث القائمة وحاول مجددًا.');
    sheet.getRange(index + 2, 13, 1, 2).setValues([[orderState, paymentState]]);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  return true;
}
function text_(v, max) {
  if (typeof v !== 'string') throw new Error('بيانات غير صحيحة.');
  const s = v.trim();
  if (s.length > max) throw new Error('بيانات أطول من المسموح.');
  // Set values as literal text, never formulas, including values beginning with whitespace.
  return /^[\s]*[=+\-@]/.test(s) ? "'" + s : s;
}
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents || e.postData.contents.length > 12000) throw new Error('طلب غير صالح.');
    const o = JSON.parse(e.postData.contents);
    if (!o || typeof o.id !== 'string' || !/^SS-[A-Z0-9]{1,30}$/.test(o.id)) throw new Error('رقم طلب غير صالح.');
    if (!Array.isArray(o.q) || o.q.length !== MENU.length || o.q.some(n => !Number.isInteger(n) || n < 0 || n > 50) || !o.q.some(n => n > 0)) throw new Error('السلة غير صالحة.');
    const name = text_(o.name, 100), rawPhone = typeof o.phone === 'string' ? o.phone.trim() : '', address = text_(o.address || '', 500), notes = text_(o.notes || '', 500);
    if (!name || rawPhone.length > 30 || !/^(\+?20|0)1[0125]\d{8}$/.test(rawPhone.replace(/[\s-]/g, ''))) throw new Error('الاسم أو الهاتف غير صالح.');
    const phone = text_(rawPhone, 30);
    if (!['توصيل', 'استلام'].includes(o.way) || (o.way === 'توصيل' && !address)) throw new Error('العنوان غير صالح.');
    if (!['كاش عند الاستلام', 'InstaPay', 'محفظة إلكترونية'].includes(o.pay)) throw new Error('طريقة الدفع غير صالحة.');
    const subtotal = o.q.reduce((sum, qty, i) => sum + qty * MENU[i][1], 0);
    const items = o.q.map((qty, i) => qty ? MENU[i][0] + ' × ' + qty + ' (' + MENU[i][1] + ' ج.م)' : '').filter(Boolean).join('\n');
    const delivery = o.way === 'توصيل' ? DELIVERY_FEE : 0;
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const sheet = getOrderSheet_();
      const last = sheet.getLastRow();
      if (last >= 2 && sheet.getRange(2, 1, last - 1, 1).getDisplayValues().some(row => row[0] === o.id)) return response_({ok: true, duplicate: true});
      sheet.appendRow([o.id, new Date(), name, phone, o.way, address, o.pay, items, subtotal, delivery, subtotal + delivery, notes, 'جديد', o.pay === 'كاش عند الاستلام' ? 'غير مدفوع' : 'بانتظار المراجعة']);
      SpreadsheetApp.flush();
    } finally { lock.releaseLock(); }
    return response_({ok: true});
  } catch (err) { return response_({ok: false, error: 'تعذر تسجيل الطلب'}); }
}
function response_(data) { return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON); }
