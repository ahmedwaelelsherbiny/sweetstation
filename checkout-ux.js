// Progressive checkout UX enhancements. Order creation and retry semantics stay
// in index.html; this file only improves the surrounding interface.
(function () {
  'use strict';

  const dialog = document.getElementById('d');
  const checkout = document.getElementById('co');
  if (!dialog || !checkout) return;

  const byId = id => document.getElementById(id);
  const make = (tag, className, text) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  };

  // The store uses E as an array of [Arabic, English] pairs. Add only the new
  // interface copy so the existing language switcher also translates this UI.
  const additions = [
    ['راجع طلبك وأكمل بياناتك', 'Review your order and complete your details'],
    ['ملخص الطلب', 'Order summary'],
    ['راجع الكميات والعنوان والميعاد قبل الإرسال.', 'Review the quantities, address and appointment before sending.'],
    ['عدد القطع', 'Items'],
    ['بدون رسوم', 'No fee'],
    ['لم يُكتب بعد', 'Not provided yet'],
    ['اختر التاريخ والوقت', 'Choose a date and time'],
    ['ملاحظات وهدية (اختياري)', 'Gift and notes (optional)'],
    ['ملاحظات الطلب (اختياري)', 'Order notes (optional)'],
    ['توصيل داخل المنصورة', 'Delivery within Mansoura'],
    ['الطلب هدية', 'Gift order'],
    ['ملاحظات الطلب', 'Order notes'],
    [' (منتصف الليل)', ' (midnight)']
  ];
  if (typeof E !== 'undefined' && Array.isArray(E)) {
    for (const [arabic, english] of additions) {
      if (!E.some(([source]) => source === arabic)) E.push([arabic, english]);
    }
    E.sort((a, b) => b[0].length - a[0].length);
  }

  const refresh = () => {
    // apply() is the store's existing translation pass. New nodes are created
    // with Arabic source text so switching back to Arabic remains lossless.
    if (typeof apply === 'function') {
      try { apply(); } catch (_) { /* The UX must not break checkout. */ }
    }
  };

  const stepTitle = make('h3', 'checkout-step-label', 'راجع طلبك وأكمل بياناتك');
  stepTitle.id = 'checkout-step-title';
  checkout.insertBefore(stepTitle, checkout.firstChild);

  const review = make('section', 'checkout-review');
  review.id = 'checkout-review';
  review.setAttribute('aria-labelledby', 'checkout-review-title');
  const reviewTitle = make('h3', '', 'ملخص الطلب');
  reviewTitle.id = 'checkout-review-title';
  const reviewNote = make('p', 'checkout-review-note', 'راجع الكميات والعنوان والميعاد قبل الإرسال.');
  reviewNote.id = 'checkout-review-note';
  const totals = make('div', 'checkout-totals');
  totals.id = 'checkout-totals';
  review.append(reviewTitle, reviewNote, totals);
  const itemSummary = byId('sm');
  let renderedItems = '';
  if (itemSummary) itemSummary.after(review);
  else checkout.insertBefore(review, byId('send') || null);

  // Keep the required delivery and appointment fields visible, but put the
  // optional gift/message controls in one compact disclosure.
  const gift = byId('gift');
  const notes = byId('nt');
  let optional = null;
  if (gift && notes) {
    const giftLabel = gift.closest('label');
    optional = make('details', 'checkout-optional');
    optional.id = 'checkout-optional';
    optional.append(make('summary', '', 'ملاحظات وهدية (اختياري)'));
    // Place the disclosure after the required schedule fields, just before
    // the status/submit area, so optional notes do not push the appointment down.
    const anchor = byId('msg') || byId('st') || byId('send');
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(optional, anchor);
    else checkout.append(optional);
    optional.append(giftLabel || gift);
    const notesLabel = make('label', 'checkout-label', 'ملاحظات الطلب (اختياري)');
    notesLabel.htmlFor = 'nt';
    optional.append(notesLabel, notes);
    // The visible label is the accessible name; avoid a competing aria-label.
    notes.removeAttribute('aria-label');
    optional.open = Boolean(gift.checked || notes.value.trim());
  }

  const errorFields = ['nm', 'ph', 'ad', 'dt', 'time'];
  const errors = new Map();
  for (const id of errorFields) {
    const field = byId(id);
    if (!field || !field.parentNode) continue;
    const error = make('p', 'checkout-field-error');
    error.id = 'checkout-' + id + '-error';
    error.setAttribute('role', 'alert');
    error.hidden = true;
    const anchor = field.parentNode.tagName === 'LABEL' ? field.parentNode : field;
    anchor.parentNode.insertBefore(error, anchor.nextSibling);
    const describedBy = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
    if (!describedBy.includes(error.id)) describedBy.push(error.id);
    field.setAttribute('aria-describedby', describedBy.join(' '));
    errors.set(id, { field, error });
  }

  const clearError = id => {
    const item = errors.get(id);
    if (!item) return;
    item.error.hidden = true;
    item.error.textContent = '';
    item.field.removeAttribute('aria-invalid');
  };
  const clearErrors = () => {
    for (const id of errors.keys()) clearError(id);
  };
  const showError = (id, message) => {
    const item = errors.get(id);
    if (!item) return;
    item.error.textContent = message;
    item.error.hidden = false;
    item.field.setAttribute('aria-invalid', 'true');
  };

  const status = byId('st');
  const value = id => {
    const field = byId(id);
    return field ? String(field.value || '') : '';
  };
  const selected = name => {
    try { return typeof pick === 'function' ? pick(name) : ''; } catch (_) { return ''; }
  };
  const money = number => typeof egp === 'function' ? egp(number) : String(number) + ' جنيه';

  const addRow = (label, content, preserve = false) => {
    const row = make('div');
    const name = make('span', '', label);
    const result = make('b', '', content);
    if (preserve) result.setAttribute('data-no-translate', '');
    row.append(name, result);
    totals.append(row);
    return row;
  };

  const renderSummary = () => {
    if (typeof Q === 'undefined' || typeof P === 'undefined' || typeof total !== 'function') return;
    const count = Q.reduce((sum, quantity) => sum + quantity, 0);
    const subtotal = total();
    const way = selected('way') || 'توصيل';
    const delivery = way === 'توصيل';
    const fee = delivery && subtotal ? 20 : 0;

    // step() normally fills this list on entry. Refresh it as well when a live
    // menu update or another cart action changes quantities while reviewing.
    if (itemSummary && !checkout.hidden && typeof escapeMenu === 'function') {
      const html = P.map((product, index) => Q[index] ? '<div><span>' + escapeMenu(product.n) + ' × ' + Q[index] + '</span><b>' + money(product.p * Q[index]) + '</b></div>' : '').join('');
      if (renderedItems !== html) {
        itemSummary.innerHTML = html;
        renderedItems = html;
      }
    }

    totals.replaceChildren();
    addRow('عدد القطع', String(count));
    addRow('المنتجات', money(subtotal));
    addRow('التوصيل:', delivery ? money(fee) : 'بدون رسوم');
    addRow('الاستلام', way === 'توصيل' ? 'توصيل داخل المنصورة' : way);
    addRow('الدفع', selected('pay') || '—');
    const address = value('ad').trim();
    if (delivery) addRow('العنوان', address || 'لم يُكتب بعد', Boolean(address));
    const date = value('dt').trim();
    const time = value('time').trim();
    const appointment = typeof scheduleLabel === 'function' ? scheduleLabel(date, time) : '';
    addRow('ميعاد التسليم', appointment || 'اختر التاريخ والوقت');
    if (gift && gift.checked) addRow('الطلب هدية', '✓');
    if (notes && notes.value.trim()) addRow('ملاحظات الطلب', notes.value.trim(), true);
    const grandTotal = addRow('الإجمالي', money(subtotal + fee));
    grandTotal.classList.add('checkout-grand-total');
    grandTotal.setAttribute('aria-live', 'polite');
    refresh();
  };

  // Wrap the existing functions rather than replacing their behavior. Later
  // cart renders from menu-live.js therefore continue through this wrapper.
  if (typeof cart === 'function') {
    const originalCart = cart;
    cart = () => { originalCart(); renderSummary(); };
  }
  // step is intentionally a const in the legacy script, so wrap its two UI
  // entry points instead of reassigning the function itself.
  for (const id of ['go', 'back']) {
    const button = byId(id);
    if (!button || typeof button.onclick !== 'function') continue;
    const originalClick = button.onclick;
    button.onclick = function (...args) {
      const result = originalClick.apply(this, args);
      renderSummary();
      return result;
    };
  }
  dialog.addEventListener('close', renderSummary);

  dialog.addEventListener('input', event => {
    const id = event.target && event.target.id;
    const item = errors.get(id);
    if (item && !item.error.hidden) {
      clearError(id);
      if (status && status.dataset.checkoutValidation === 'true') {
        status.textContent = '';
        status.classList.remove('checkout-status-error');
        delete status.dataset.checkoutValidation;
      }
    }
    renderSummary();
  });
  dialog.addEventListener('change', () => {
    if (optional && gift && gift.checked) optional.open = true;
    if (selected('way') === 'استلام') clearError('ad');
    if (status && status.dataset.checkoutValidation === 'true') {
      status.textContent = '';
      status.classList.remove('checkout-status-error');
      delete status.dataset.checkoutValidation;
    }
    renderSummary();
  });

  const validationError = message => {
    // Always keep the Arabic source in the field error. The store's existing
    // translation pass can then translate it in either direction.
    if (/اكتب اسمك|Enter your name/.test(message)) return { id: 'nm', message: 'اكتب اسمك.' };
    if (/رقم الموبايل مش صحيح|Invalid mobile number/.test(message)) return { id: 'ph', message: 'رقم الموبايل مش صحيح' };
    if (/اكتب رقم موبايلك|Enter your mobile number/.test(message)) return { id: 'ph', message: 'اكتب رقم موبايلك.' };
    if (/اكتب عنوانًا واضحًا|Enter a clear address/.test(message)) return { id: 'ad', message: 'اكتب عنوانًا واضحًا من 10 حروف على الأقل، يشمل المنطقة والشارع ورقم المبنى إن وُجد.' };
    if (/اكتب عنوان التوصيل|Enter your delivery address/.test(message)) return { id: 'ad', message: 'اكتب عنوان التوصيل.' };
    if (/اختر وقت التسليم|Choose a delivery time/.test(message)) return { id: 'time', message: 'اختر وقت التسليم بين 12:00 ظهرًا و12:00 منتصف الليل.' };
    if (/تعذر التحقق من الوقت|Could not verify the time/.test(message)) return { id: 'time', message: 'تعذر التحقق من الوقت. حاول تاني.' };
    if (/قفل الحجز|Same-day booking closes/.test(message)) return { id: 'dt', message: 'قفل الحجز في يوم التسليم بعد 12:00 ظهرًا بتوقيت القاهرة.' };
    if (/تاريخ التسليم لازم|Delivery date must/.test(message)) return { id: 'dt', message: 'تاريخ التسليم لازم يكون اليوم أو بعده.' };
    if (/اختر تاريخ التسليم|Choose a delivery date/.test(message)) return { id: 'dt', message: 'اختر تاريخ التسليم.' };
    return null;
  };

  const send = byId('send');
  if (send && typeof send.onclick === 'function') {
    const originalSend = send.onclick;
    let uxSending = false;
    send.onclick = async function (...args) {
      // This is a second guard for programmatic clicks; index.html also guards
      // the actual handler so retries after a failure still use the same ID.
      if (uxSending) return;
      uxSending = true;
      clearErrors();
      if (status) {
        delete status.dataset.checkoutValidation;
        status.classList.remove('checkout-status-error');
      }
      dialog.setAttribute('aria-busy', 'true');
      try {
        await originalSend.apply(this, args);
        const message = status ? status.textContent.trim() : '';
        const problem = validationError(message);
        if (problem) {
          if (status) {
            status.dataset.checkoutValidation = 'true';
            status.classList.add('checkout-status-error');
          }
          showError(problem.id, problem.message);
          refresh();
        } else if (status) {
          status.classList.remove('checkout-status-error');
        }
      } finally {
        uxSending = false;
        dialog.removeAttribute('aria-busy');
      }
    };
  }

  document.addEventListener('store-language-change', () => {
    const field = byId('time');
    if (field && field.value && typeof scheduleTime === 'function') {
      const normalized = scheduleTime(field.value);
      if (normalized && typeof scheduleDisplayTime === 'function') field.value = scheduleDisplayTime(normalized);
    }
    renderSummary();
  });

  renderSummary();
  refresh();
})();
