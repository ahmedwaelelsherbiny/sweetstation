/* Pure helpers shared by the kitchen page and its tests. */
(function (root) {
  'use strict';
  const HEADERS = ['رقم الطلب', 'الوقت', 'الاسم', 'الموبايل', 'طريقة الاستلام', 'العنوان', 'طريقة الدفع', 'المنتجات', 'المنتجات ج.م', 'التوصيل ج.م', 'الإجمالي ج.م', 'الملاحظات', 'حالة الطلب', 'حالة الدفع'];
  const ORDER_STATES = ['جديد', 'قيد التحضير', 'جاهز', 'تم التسليم', 'ملغي'];
  const PAYMENT_STATES = ['غير مدفوع', 'بانتظار المراجعة', 'مدفوع'];
  function parseSheet(values) {
    if (!Array.isArray(values) || !Array.isArray(values[0]) || HEADERS.some((v,i) => values[0][i] !== v)) throw new Error('عناوين الشيت غير مطابقة. تأكد من تهيئة Sheet1 وعدم تغيير الأعمدة.');
    const rows = values.slice(1).map((row, i) => ({rowNumber:i+2, cells:Array.from({length:HEADERS.length}, (_,j) => String((row || [])[j] ?? ''))})).filter(r=>r.cells.some(Boolean));
    return rows.reverse();
  }
  function findUnchanged(values, expected) {
    const rows = parseSheet(values);
    const matches = rows.filter(r=>r.cells[0] === expected[0]);
    if (matches.length !== 1) throw new Error('رقم الطلب غير موجود أو مكرر. راجع الشيت.');
    const match = matches[0];
    if (match.cells.some((v,i)=>v !== expected[i])) throw new Error('الطلب اتغير من جهاز آخر. حدّث القائمة وحاول مجددًا.');
    return match.rowNumber;
  }
  function validateUpdate(order, payment) {
    if (!ORDER_STATES.includes(order) || !PAYMENT_STATES.includes(payment)) throw new Error('الحالة المطلوبة غير صالحة.');
  }
  const api={HEADERS,parseSheet,findUnchanged,validateUpdate};
  if (typeof module !== 'undefined' && module.exports) module.exports=api;
  else root.KitchenCore=api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
