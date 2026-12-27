/*
 * Display-only 12-hour formatting for Sweet Station.
 *
 * Stored appointment values remain 24-hour values (including 24:00). This
 * module only parses values for display; it never writes them back to an API,
 * a database, or a spreadsheet.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SweetTime = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CAIRO = 'Africa/Cairo';
  const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

  function asciiDigits(value) {
    return String(value == null ? '' : value).replace(/[٠-٩۰-۹]/g, character => {
      const code = character.charCodeAt(0);
      return String(code - (code >= 1776 ? 1776 : 1632));
    });
  }

  function displayDigits(value, language, options) {
    if (language !== 'ar' || (options && options.arabicDigits === false)) return value;
    return value.replace(/[0-9]/g, digit => ARABIC_DIGITS[Number(digit)]);
  }

  function language(value) {
    if (value && typeof value === 'object') {
      if (value.language) return language(value.language);
      if (value.lang) return language(value.lang);
      if (value.english != null) return value.english ? 'en' : 'ar';
    }
    if (typeof value === 'string' && value) {
      return value.toLowerCase().indexOf('ar') === 0 ? 'ar' : 'en';
    }
    try {
      if (typeof AdminI18n !== 'undefined' && AdminI18n && typeof AdminI18n.isEnglish === 'function') {
        return AdminI18n.isEnglish() ? 'en' : 'ar';
      }
      if (typeof document !== 'undefined' && document.documentElement && document.documentElement.lang) {
        return document.documentElement.lang.toLowerCase().indexOf('ar') === 0 ? 'ar' : 'en';
      }
    } catch (_) { /* Use the deterministic default below. */ }
    return 'en';
  }

  /*
   * Parse both stored 24-hour values and user-entered 12-hour values. The
   * optional seconds are retained because existing order rows can contain
   * HH:MM:SS. 24:00 is retained as an end-of-day marker.
   */
  function parseTime(value) {
    if (value == null) return null;
    if (typeof Date !== 'undefined' && value instanceof Date) {
      if (Number.isNaN(value.getTime())) return null;
      const parts = dateParts(value);
      return parts ? { hour: parts.hour, minute: parts.minute, second: parts.second, endOfDay: false } : null;
    }
    const raw = asciiDigits(value).trim().replace(/\s+/g, ' ');
    const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]\.?m\.?|ص|م|صباح(?:ًا|ا)?|مساء(?:ً|ا)?)?$/i.exec(raw);
    if (!match) return null;
    let hour = Number(match[1]);
    const minute = Number(match[2]);
    const second = Number(match[3] || 0);
    if (minute > 59 || second > 59) return null;
    const marker = (match[4] || '').toLowerCase().replace(/\./g, '');
    const isPM = marker === 'pm' || marker === 'م' || marker.indexOf('مساء') === 0;
    const isAM = marker === 'am' || marker === 'ص' || marker.indexOf('صباح') === 0;
    let endOfDay = false;

    if (marker) {
      if (hour < 1 || hour > 12) return null;
      if (isPM) {
        if (hour !== 12) hour += 12;
      } else if (isAM && hour === 12) {
        hour = 0;
      }
    } else {
      if (hour === 24 && minute === 0 && second === 0) {
        hour = 0;
        endOfDay = true;
      } else if (hour > 23) {
        return null;
      }
    }
    return { hour: hour % 24, minute, second, endOfDay };
  }

  function formatTime(value, locale, options) {
    const lang = language(locale);
    const parsed = parseTime(value);
    if (!parsed) return '';
    const hour = parsed.hour % 12 || 12;
    const suffix = lang === 'ar' ? (parsed.hour >= 12 ? 'م' : 'ص') : (parsed.hour >= 12 ? 'PM' : 'AM');
    const withSeconds = options === true || !!(options && (options.seconds || options.includeSeconds));
    const text = String(hour).padStart(2, '0') + ':' + String(parsed.minute).padStart(2, '0') + (withSeconds ? ':' + String(parsed.second).padStart(2, '0') : '') + ' ' + suffix;
    return displayDigits(text, lang, options);
  }

  function dateParts(value, options) {
    if (value == null || value === '') return null;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime()) || typeof Intl === 'undefined') return null;
    // Order and stock timestamps are displayed in the shop's Cairo timezone.
    // Appointment wall times are handled separately by formatAppointment.
    const opts = Object.assign({
      timeZone: CAIRO,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      hourCycle: 'h23'
    }, options || {});
    let parts;
    try {
      parts = new Intl.DateTimeFormat('en-US', opts).formatToParts(date);
    } catch (_) {
      // Older browsers may not support hourCycle; h23 is still requested
      // through hour12:false in that case.
      delete opts.hourCycle;
      opts.hour12 = false;
      try { parts = new Intl.DateTimeFormat('en-US', opts).formatToParts(date); }
      catch (_) { return null; }
    }
    const get = type => {
      const part = parts.find(item => item.type === type);
      return part ? Number(asciiDigits(part.value)) : NaN;
    };
    const result = {
      year: get('year'), month: get('month'), day: get('day'),
      hour: get('hour') % 24, minute: get('minute'), second: get('second')
    };
    return Object.values(result).every(Number.isFinite) ? result : null;
  }

  function formatDateTime(value, locale, options) {
    const lang = language(locale);
    const opts = options === true ? { seconds: true } : Object.assign({}, options || {});
    const parts = dateParts(value, opts);
    if (!parts) return '';
    const withSeconds = opts.seconds === true || opts.includeSeconds === true;
    const time = formatTime(String(parts.hour).padStart(2, '0') + ':' + String(parts.minute).padStart(2, '0') + ':' + String(parts.second).padStart(2, '0'), lang, { seconds: withSeconds, arabicDigits: opts.arabicDigits });
    if (opts.date === false || opts.includeDate === false) return time;
    const date = String(parts.day).padStart(2, '0') + '/' + String(parts.month).padStart(2, '0') + '/' + String(parts.year).padStart(4, '0');
    return displayDigits(date, lang, opts) + (lang === 'ar' ? '، ' : ' · ') + time;
  }

  function formatAppointment(dateValue, timeValue, locale, options) {
    const lang = language(locale);
    const date = asciiDigits(dateValue).trim();
    const parsed = parseTime(timeValue);
    if (!date || !parsed) return '';
    const midnight = parsed.hour === 0 && parsed.minute === 0 && parsed.second === 0;
    const note = midnight ? ' (' + (lang === 'ar' ? 'منتصف الليل' : 'midnight') + ')' : '';
    return date + ' · ' + formatTime(timeValue, lang, options) + note + ' · Africa/Cairo';
  }

  /* Google Sheets returns display strings, not necessarily Date objects. Keep
   * its date text intact and replace only the clock portion with 12-hour time. */
  function formatDateString(value, locale, options) {
    const lang = language(locale);
    const opts = options === true ? { seconds: true } : Object.assign({}, options || {});
    const text = String(value == null ? '' : value);
    if (/^\d{4}-\d{2}-\d{2}T/.test(text)) return formatDateTime(text, lang, opts);
    const normalized = asciiDigits(text);
    const match = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(?:[ap]\.?m\.?|ص|م|صباح(?:ًا|ا)?|مساء(?:ً|ا)?)?/i.exec(normalized);
    if (!match) return text;
    const parsed = parseTime(match[0]);
    if (!parsed) return text;
    const withSeconds = match[3] != null && (opts.seconds === true || opts.includeSeconds === true);
    return text.slice(0, match.index) + formatTime(match[0], lang, { seconds: withSeconds, arabicDigits: opts.arabicDigits }) + text.slice(match.index + match[0].length);
  }

  return {
    CAIRO,
    asciiDigits,
    language,
    parseTime,
    formatTime,
    formatDateTime,
    formatAppointment,
    formatDateString,
    // A descriptive alias for callers that prefer an explicit 12-hour name.
    formatTime12: formatTime,
    formatDateTime12: formatDateTime
  };
});
