/**
 * Dr. Leena Sanju: bookings, resources & feedback backend (Google Sheets + Apps Script)
 *
 * 1. Bookings + Summary tabs: Cal ID webhooks keep ONE row per booking in "Bookings"
 *    (plus any custom pre-booking question answers appended to Notes) and auto-calculate
 *    totals in "Summary".
 * 2. Resources tab (gid=46787066): GET ?action=resources returns visible study resources
 *    as JSON so drleenasanju.in/#resources updates automatically when you edit the sheet.
 * 3. Feedback tab (gid=1702505915): POST { type: "feedback", ... } from
 *    drleenasanju.in/feedback saves student feedback (and Cal ID FORM_SUBMITTED webhooks
 *    also log here).
 *
 * Setup steps are in backend/SETUP.md. No passwords or API keys live in this file.
 */

const SHEET_NAME = 'Bookings';
const SUMMARY_NAME = 'Summary';
const EXTERNAL_SHEET_ID = '1Mp184RKb-nUCnEmD6os2y-s98pcUpJNg0TPSnpb10nI';
const RESOURCES_GID = 46787066;
const RESOURCES_NAME = 'Resources';
const FEEDBACK_GID = 1702505915;
const FEEDBACK_NAME = 'Feedback';
const TESTIMONIALS_GID = 1152694935;
const TESTIMONIALS_NAME = 'Testimonials';
const TZ = 'Asia/Kolkata';

const HEADERS = ['Booking ID', 'Status', 'Payment', 'Session', 'Session date (IST)', 'Time (IST)', 'Name', 'Email',
  'Phone', 'Amount (₹)', 'Meet link', 'Booked on', 'Last updated', 'Last Cal ID event', 'Notes'];
const COL = {};
HEADERS.forEach(function (h, i) { COL[h] = i; });   // 0-based index
const letter = function (h) { return String.fromCharCode(65 + COL[h]); };

const RESOURCE_HEADERS = ['Title', 'Category', 'Description', 'Link', 'Show'];
const FEEDBACK_HEADERS = ['Submitted on', 'Name', 'Email', 'Session', 'Rating (1-5)', 'What helped most',
  'Suggestions', 'Can feature?', 'Source'];
const SUPPORT_NAME = 'Support';
const SUPPORT_HEADERS = ['Submitted on', 'Name', 'Email', 'Phone', 'Topic', 'Priority', 'Session', 'Concern', 'Status'];
const LOGS_NAME = 'Logs';
const LOG_HEADERS = ['Time', 'Level', 'Source', 'Message'];
const TESTIMONIAL_HEADERS = ['Name', 'Feedback'];

// ---------------------------------------------------------------- setup

/** Run this once from the Apps Script editor (select "setup" → Run). */
function setup() {
  SpreadsheetApp.getActiveSpreadsheet().setSpreadsheetTimeZone(TZ);
  sheet_();
  summary_();
  ensureResourcesSheet_();
  ensureFeedbackSheet_();
  ensureTestimonialsSheet_();
  ensureSupportSheet_();
  ensureLogsSheet_();
  Logger.log('Setup done.\nYour webhook key is:  ' + secret_() +
    '\nCal ID Subscriber URL = <your Web app URL>?key=' + secret_());
}

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME, 0);
  if (sh.getRange(1, 1).getValue() !== HEADERS[0]) {
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold').setBackground('#fde4ee');
    sh.setFrozenRows(1);
    const rows = sh.getMaxRows();
    sh.getRange(2, COL['Booking ID'] + 1, rows - 1, 1).setNumberFormat('@');
    sh.getRange(2, COL['Phone'] + 1, rows - 1, 1).setNumberFormat('@');          // keeps "+91..." as text
    sh.getRange(2, COL['Session date (IST)'] + 1, rows - 1, 1).setNumberFormat('ddd, d mmm yyyy');
    sh.getRange(2, COL['Amount (₹)'] + 1, rows - 1, 1).setNumberFormat('"₹"#,##0');
    sh.getRange(2, COL['Booked on'] + 1, rows - 1, 2).setNumberFormat('d mmm yyyy, h:mm am/pm');
  }
  return sh;
}

function summary_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss.getSheetByName(SUMMARY_NAME)) return;
  const s = ss.insertSheet(SUMMARY_NAME);
  const B = "'" + SHEET_NAME + "'!";
  const col = function (h) { return B + letter(h) + '2:' + letter(h); };
  const notOld = col('Status') + ',"<>Rescheduled",' + col('Booking ID') + ',"<>"';   // old half of a reschedule isn't a new booking
  const rows = [
    ['Bookings overview', ''],
    ['Total bookings', '=COUNTIFS(' + notOld + ')'],
    ['Confirmed', '=COUNTIF(' + col('Status') + ',"Confirmed")'],
    ['Cancelled', '=COUNTIF(' + col('Status') + ',"Cancelled")'],
    ['Paid', '=COUNTIFS(' + col('Payment') + ',"Paid",' + notOld + ')'],
    ['Revenue (paid bookings)', '=SUMIFS(' + col('Amount (₹)') + ',' + col('Payment') + ',"Paid",' + notOld + ')'],
    ['Upcoming sessions', '=COUNTIFS(' + col('Session date (IST)') + ',">="&TODAY(),' + col('Status') + ',"Confirmed")'],
    ['Booked this month', '=COUNTIFS(' + col('Booked on') + ',">="&(EOMONTH(TODAY(),-1)+1),' + notOld + ')'],
    ['', ''],
    ['By session (confirmed)', ''],
    ['Strategy & Mentorship', '=COUNTIFS(' + col('Session') + ',"*Strategy*",' + col('Status') + ',"Confirmed")'],
    ['Grand Test Analysis', '=COUNTIFS(' + col('Session') + ',"*Grand*",' + col('Status') + ',"Confirmed")']
  ];
  s.getRange(1, 1, rows.length, 2).setValues(rows);
  s.getRange('A1:B1').setFontWeight('bold').setFontSize(13).setBackground('#fde4ee');
  s.getRange('A10:B10').setFontWeight('bold').setBackground('#fde4ee');
  s.getRange('B6').setNumberFormat('"₹"#,##0');
  s.getRange('B2:B12').setFontWeight('bold').setHorizontalAlignment('right');
  s.setColumnWidth(1, 220); s.setColumnWidth(2, 120);
}

/** Find a tab by gid (active sheet first, then external sheet ID), then by name. */
function sheetByGidOrName_(gid, name, createIfMissing) {
  const active = SpreadsheetApp.getActiveSpreadsheet();
  const findById = function (ss) {
    const sheets = ss.getSheets();
    for (let i = 0; i < sheets.length; i++) {
      if (sheets[i].getSheetId() === gid) return sheets[i];
    }
    return null;
  };
  let sh = findById(active);
  if (sh) return sh;
  if (active.getId() !== EXTERNAL_SHEET_ID) {
    try {
      const ext = SpreadsheetApp.openById(EXTERNAL_SHEET_ID);
      sh = findById(ext);
      if (sh) return sh;
    } catch (err) {
      console.warn('Could not open external spreadsheet by ID:', err);
    }
  }
  sh = active.getSheetByName(name);
  if (sh) return sh;
  if (createIfMissing) return active.insertSheet(name);
  return null;
}

function ensureResourcesSheet_() {
  const sh = sheetByGidOrName_(RESOURCES_GID, RESOURCES_NAME, true);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, RESOURCE_HEADERS.length).setValues([RESOURCE_HEADERS]).setFontWeight('bold').setBackground('#fde4ee');
    sh.setFrozenRows(1);
    sh.setColumnWidth(1, 220);
    sh.setColumnWidth(2, 140);
    sh.setColumnWidth(3, 300);
    sh.setColumnWidth(4, 280);
    sh.setColumnWidth(5, 80);
  }
  return sh;
}

function ensureFeedbackSheet_() {
  const sh = sheetByGidOrName_(FEEDBACK_GID, FEEDBACK_NAME, true);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, FEEDBACK_HEADERS.length).setValues([FEEDBACK_HEADERS]).setFontWeight('bold').setBackground('#fde4ee');
    sh.setFrozenRows(1);
    sh.getRange(2, 1, Math.max(1, sh.getMaxRows() - 1), 1).setNumberFormat('d mmm yyyy, h:mm am/pm');
    sh.setColumnWidth(1, 160);
    sh.setColumnWidth(2, 150);
    sh.setColumnWidth(3, 210);
    sh.setColumnWidth(4, 200);
    sh.setColumnWidth(5, 95);
    sh.setColumnWidth(6, 280);
    sh.setColumnWidth(7, 240);
    sh.setColumnWidth(8, 100);
    sh.setColumnWidth(9, 120);
  }
  return sh;
}

function ensureSupportSheet_() {
  const sh = sheetByGidOrName_(null, SUPPORT_NAME, true);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, SUPPORT_HEADERS.length).setValues([SUPPORT_HEADERS]).setFontWeight('bold').setBackground('#fde4ee');
    sh.setFrozenRows(1);
    sh.getRange(2, 1, Math.max(1, sh.getMaxRows() - 1), 1).setNumberFormat('d mmm yyyy, h:mm am/pm');
    [160, 150, 210, 130, 100, 110, 170, 380, 100].forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  }
  return sh;
}

function ensureTestimonialsSheet_() {
  const sh = sheetByGidOrName_(TESTIMONIALS_GID, TESTIMONIALS_NAME, true);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, TESTIMONIAL_HEADERS.length).setValues([TESTIMONIAL_HEADERS]).setFontWeight('bold').setBackground('#fde4ee');
    sh.setFrozenRows(1);
    sh.setColumnWidth(1, 180);
    sh.setColumnWidth(2, 420);
  }
  return sh;
}

function secret_() {
  const props = PropertiesService.getScriptProperties();
  let s = props.getProperty('WEBHOOK_KEY');
  if (!s) { s = Utilities.getUuid().replace(/-/g, ''); props.setProperty('WEBHOOK_KEY', s); }
  return s;
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function cleanText_(s, maxLen) {
  return String(s == null ? '' : s).trim().slice(0, maxLen || 2000);
}

function isHttpUrl_(s) {
  return /^https?:\/\/\S+$/i.test(String(s || '').trim());
}

// ---------------------------------------------------------------- GET (resources, testimonials + health)

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.action === 'resources') {
    try {
      return json_(getResources_(p.nocache === '1'));
    } catch (err) {
      console.error('resources error:', err);
      return json_({ ok: false, error: 'Could not load resources.' });
    }
  }
  if (p.action === 'health') {
    try {
      return json_(getHealth_());
    } catch (err) {
      return json_({ ok: false, error: String(err && err.message ? err.message : err) });
    }
  }
  if (p.action === 'testimonials') {
    try {
      return json_(getTestimonials_(p.nocache === '1'));
    } catch (err) {
      console.error('testimonials error:', err);
      return json_({ ok: false, error: 'Could not load testimonials.' });
    }
  }
  return ContentService.createTextOutput('Dr. Leena Sanju backend v2 (bookings, resources, feedback & testimonials) is running.');
}

function getResources_(noCache) {
  const cache = CacheService.getScriptCache();
  if (!noCache) {
    const cached = cache.get('resources_v1');
    if (cached) return JSON.parse(cached);
  }
  const sh = sheetByGidOrName_(RESOURCES_GID, RESOURCES_NAME, false);
  if (!sh || sh.getLastRow() === 0 || sh.getLastColumn() === 0) {
    const empty = { ok: true, resources: [] };
    cache.put('resources_v1', JSON.stringify(empty), 60);
    return empty;
  }
  const range = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn());
  const vals = range.getDisplayValues();
  const rich = range.getRichTextValues();

  const headerRow = vals[0].map(function (c) { return String(c || '').trim(); });
  const map = { title: -1, category: -1, description: -1, link: -1, show: -1 };
  const headerHasUrl = headerRow.some(function (c) { return isHttpUrl_(c); }) ||
    (rich[0] && rich[0].some(function (rt) { return rt && rt.getLinkUrl && isHttpUrl_(rt.getLinkUrl()); }));

  if (!headerHasUrl) {
    headerRow.forEach(function (h, i) {
      const k = h.toLowerCase();
      if (!k) return;
      if (map.title < 0 && /title|name|resource|topic|heading/.test(k)) map.title = i;
      else if (map.category < 0 && /category|cat|tag|subject|type|section/.test(k)) map.category = i;
      else if (map.description < 0 && /desc|detail|note|summary|about/.test(k)) map.description = i;
      else if (map.link < 0 && /link|url|href|file|pdf|drive|video/.test(k)) map.link = i;
      else if (map.show < 0 && /show|visible|active|publish|status/.test(k)) map.show = i;
    });
  }

  const hasHeaders = map.title >= 0 || map.category >= 0 || map.description >= 0 || map.link >= 0 || map.show >= 0;
  const startIdx = hasHeaders ? 1 : 0;
  const out = [];

  for (let r = startIdx; r < vals.length; r++) {
    const row = vals[r];
    const rtRow = rich[r] || [];
    const cellLink = function (i) {
      const txt = String(row[i] || '').trim();
      if (isHttpUrl_(txt)) return txt;
      const rt = rtRow[i];
      if (rt && rt.getLinkUrl) {
        const u = rt.getLinkUrl();
        if (isHttpUrl_(u)) return String(u).trim();
      }
      if (rt && rt.getRuns) {
        const runs = rt.getRuns();
        for (let j = 0; j < runs.length; j++) {
          const ru = runs[j].getLinkUrl && runs[j].getLinkUrl();
          if (isHttpUrl_(ru)) return String(ru).trim();
        }
      }
      return '';
    };

    if (row.every(function (c) { return !String(c || '').trim(); }) &&
        !row.some(function (_, i) { return !!cellLink(i); })) {
      continue;
    }

    let title = '', category = '', description = '', link = '', show = '';
    if (hasHeaders) {
      if (map.show >= 0) show = String(row[map.show] || '').trim();
      if (/^(no|false|hide|hidden|draft|0)$/i.test(show)) continue;
      if (map.title >= 0) title = String(row[map.title] || '').trim();
      if (map.category >= 0) category = String(row[map.category] || '').trim();
      if (map.description >= 0) description = String(row[map.description] || '').trim();
      if (map.link >= 0) link = cellLink(map.link) || String(row[map.link] || '').trim();
      // Fallback: if link cell is empty, look for any hyperlink in the row (e.g. linked title cell)
      if (!isHttpUrl_(link)) {
        link = '';
        for (let i = 0; i < row.length; i++) {
          const found = cellLink(i);
          if (found) { link = found; break; }
        }
      }
      // Fallback: if no title column matched, take first non-empty non-URL text
      if (!title) {
        for (let i = 0; i < row.length; i++) {
          const t = String(row[i] || '').trim();
          if (t && i !== map.category && i !== map.show && !isHttpUrl_(t)) { title = t; break; }
        }
      }
    } else {
      // No recognizable headers: infer per row
      const texts = [];
      for (let i = 0; i < row.length; i++) {
        const u = cellLink(i);
        if (!link && u) link = u;
        const t = String(row[i] || '').trim();
        if (t && !isHttpUrl_(t)) texts.push(t);
      }
      title = texts[0] || '';
      description = texts[1] || '';
    }

    if (!title && !link) continue;
    out.push({
      title: cleanText_(title || 'Study resource', 200),
      category: cleanText_(category, 80),
      description: cleanText_(description, 600),
      link: isHttpUrl_(link) ? link : ''
    });
  }

  const res = { ok: true, resources: out };
  cache.put('resources_v1', JSON.stringify(res), 60);
  return res;
}

function getTestimonials_(noCache) {
  const cache = CacheService.getScriptCache();
  if (!noCache) {
    const cached = cache.get('testimonials_v1');
    if (cached) return JSON.parse(cached);
  }
  const sh = sheetByGidOrName_(TESTIMONIALS_GID, TESTIMONIALS_NAME, false);
  if (!sh || sh.getLastRow() === 0 || sh.getLastColumn() === 0) {
    const empty = { ok: true, testimonials: [] };
    cache.put('testimonials_v1', JSON.stringify(empty), 60);
    return empty;
  }
  const vals = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getDisplayValues();
  const headerRow = vals[0].map(function (c) { return String(c || '').trim().toLowerCase(); });
  const map = { name: -1, content: -1, rating: -1, session: -1, feature: -1 };
  headerRow.forEach(function (k, i) {
    if (!k) return;
    if (map.name < 0 && /\bname\b|student/.test(k)) map.name = i;
    else if (map.content < 0 && /feedback|helped|review|comment|testimonial|quote|message/.test(k)) map.content = i;
    else if (map.rating < 0 && /rating|star|score/.test(k)) map.rating = i;
    else if (map.session < 0 && /session|event|slot/.test(k)) map.session = i;
    else if (map.feature < 0 && /feature|permission|publish|share|consent|show/.test(k)) map.feature = i;
  });

  // If row 1 has recognizable headers, skip it; otherwise treat row 1 as data (col 0 = Name, col 1 = Feedback)
  const hasHeaders = map.name >= 0 || map.content >= 0;
  const startIdx = hasHeaders ? 1 : 0;
  const nameCol = hasHeaders ? map.name : 0;
  const contentCol = hasHeaders ? map.content : 1;

  const out = [];
  for (let r = startIdx; r < vals.length; r++) {
    const row = vals[r];
    if (hasHeaders && map.feature >= 0) {
      const flag = String(row[map.feature] || '').trim();
      if (/^(no|false|hide|hidden|0)$/i.test(flag)) continue;
    }
    const content = (contentCol >= 0 && contentCol < row.length) ? String(row[contentCol] || '').trim() : '';
    if (!content) continue;
    const rawRating = (hasHeaders && map.rating >= 0) ? parseInt(row[map.rating], 10) : 0;
    const rating = (rawRating >= 1 && rawRating <= 5) ? rawRating : 0;
    const name = ((nameCol >= 0 && nameCol < row.length) ? String(row[nameCol] || '').trim() : '') || 'NEET PG Aspirant';
    const session = (hasHeaders && map.session >= 0) ? String(row[map.session] || '').trim() : '';
    // Strictly public fields only — never expose Email, Suggestions, Phone, or Source
    out.push({
      name: cleanText_(name, 80),
      content: cleanText_(content, 1000),
      rating: rating,
      session: cleanText_(session, 80)
    });
  }
  out.reverse();
  const capped = out.slice(0, 50);
  const res = { ok: true, testimonials: capped };
  cache.put('testimonials_v1', JSON.stringify(res), 60);
  return res;
}

// ---------------------------------------------------------------- POST (feedback + Cal ID webhooks)

function doPost(e) {
  try {
    return doPost_(e);
  } catch (err) {
    logEvent_('ERROR', 'doPost', err && err.stack ? err.stack : err);
    alert_('Server error while handling a request', String(err && err.stack ? err.stack : err));
    return json_({ ok: false, error: 'Server error. Please try again.' });
  }
}

function doPost_(e) {
  let body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '');
  } catch (err) {
    return json_({ ok: false, error: 'bad json' });
  }

  // Route A: public feedback form submission from drleenasanju.in/feedback
  if (body && body.type === 'feedback') {
    const fr = handleFeedback_(body);
    if (fr.ok && String(body.website || '').trim() === '') {
      touch_('LAST_FEEDBACK');
      notify_('New feedback from ' + cleanText_(body.name, 60) + ' (' + Number(body.rating) + '/5)',
        cleanText_(body.helped, 1500) + '\n\nSession: ' + cleanText_(body.session, 120));
    }
    return json_(fr);
  }

  // Route A2: public contact & support form
  if (body && body.type === 'support') {
    const sr = handleSupport_(body);
    if (sr.ok && String(body.website || '').trim() === '') {
      touch_('LAST_SUPPORT');
      notify_('New support message (' + cleanText_(body.priority, 30) + '): ' + cleanText_(body.topic, 40),
        'From: ' + cleanText_(body.name, 120) + '\nEmail: ' + cleanText_(body.email, 254) + '\nPhone: ' + cleanText_(body.phone, 20) +
        '\n\n' + cleanText_(body.message, 1500) + '\n\nFull list is in the Support tab.');
    }
    return json_(sr);
  }

  // Route B: Cal ID webhooks (protected by ?key=...)
  if (!e || !e.parameter || e.parameter.key !== secret_()) {
    logEvent_('WARN', 'webhook', 'Rejected a webhook call: missing or wrong ?key=. Check the URL saved in Cal ID.');
    alert_('Webhook rejected (wrong or missing key)', 'A call to the Apps Script webhook was rejected because the key did not match.\nOpen Cal ID > the event > Webhooks and check the URL still ends with ?key=YOUR_KEY.');
    return json_({ ok: false, error: 'unauthorized' });
  }
  touch_('LAST_WEBHOOK');
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    handleEvent_(body);
  } catch (err) {
    const pl = (body && body.payload) || {};
    logEvent_('ERROR', 'webhook', (body && body.triggerEvent) + ' ' + (pl.uid || '') + ': ' + (err && err.message ? err.message : err));
    alert_('Webhook processing failed', 'Event: ' + (body && body.triggerEvent) + '\nBooking: ' + (pl.uid || '?') + '\nError: ' + (err && err.stack ? err.stack : err));
  } finally { lock.releaseLock(); }
  return json_({ ok: true });
}

// ---------------------------------------------------------------- Support handler

function handleSupport_(body) {
  // Honeypot: pretend success for bots
  if (String(body.website || '').trim() !== '') return { ok: true };

  const name = cleanText_(body.name, 120);
  const email = cleanText_(body.email, 254).toLowerCase();
  const phone = cleanText_(body.phone, 20);
  const topic = cleanText_(body.topic, 40);
  const priority = cleanText_(body.priority, 60);
  const session = cleanText_(body.session, 80);
  const message = cleanText_(body.message, 2000);

  if (!name) return { ok: false, error: 'Please enter your name.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'Please enter a valid email address.' };
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 13) return { ok: false, error: 'Please enter a valid phone number.' };
  if (message.length < 10) return { ok: false, error: 'Please describe your concern (at least 10 characters).' };

  const cache = CacheService.getScriptCache();
  const dayKey = 'sp_day:' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd');
  const dayCount = Number(cache.get(dayKey) || 0);
  if (dayCount >= 100) return { ok: false, error: 'Daily limit reached. Please try again tomorrow.' };
  const emailKey = 'sp_em:' + email;
  const emCount = Number(cache.get(emailKey) || 0);
  if (emCount >= 5) return { ok: false, error: 'Too many messages from this email recently. Please try later.' };
  cache.put(emailKey, String(emCount + 1), 3600);
  cache.put(dayKey, String(dayCount + 1), 21600);

  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const sh = ensureSupportSheet_();
    sh.appendRow([new Date(), name, email, "'" + phone, topic, priority, session, message, 'New']);
  } catch (err) {
    console.error('support write error:', err);
    logEvent_('ERROR', 'support', err && err.message ? err.message : err);
    alert_('Support message could not be saved', String(err && err.stack ? err.stack : err) + '\n\nFrom: ' + name + ' / ' + email + ' / ' + phone + '\nMessage: ' + message);
    return { ok: false, error: 'Could not send your message right now. Please try again.' };
  } finally {
    lock.releaseLock();
  }
  return { ok: true };
}

// ---------------------------------------------------------------- Feedback handler

function handleFeedback_(body) {
  // Honeypot: pretend success for bots without storing anything
  if (String(body.website || '').trim() !== '') return { ok: true };

  const rating = Number(body.rating);
  const name = cleanText_(body.name, 120);
  const email = cleanText_(body.email, 254).toLowerCase();
  const session = cleanText_(body.session, 120);
  const helped = cleanText_(body.helped, 2000);
  const suggestions = cleanText_(body.suggestions, 2000);
  const canFeature = body.canFeature === true || String(body.canFeature).toLowerCase() === 'yes' ? 'Yes' : 'No';

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { ok: false, error: 'Please choose a rating from 1 to 5.' };
  if (!name) return { ok: false, error: 'Please enter your name.' };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'Please enter a valid email address.' };
  if (!helped) return { ok: false, error: 'Please share what helped you the most.' };

  const cache = CacheService.getScriptCache();
  const dayKey = 'fb_day:' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd');
  const dayCount = Number(cache.get(dayKey) || 0);
  if (dayCount >= 100) return { ok: false, error: 'Daily submission limit reached. Please try again tomorrow.' };

  if (email) {
    const emailKey = 'fb_em:' + email;
    const emCount = Number(cache.get(emailKey) || 0);
    if (emCount >= 5) return { ok: false, error: 'Too many submissions from this email recently. Please try later.' };
    cache.put(emailKey, String(emCount + 1), 3600);
  }
  cache.put(dayKey, String(dayCount + 1), 21600);

  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    writeFeedback_({
      submitted: new Date(),
      name: name,
      email: email,
      session: session,
      rating: rating,
      helped: helped,
      suggestions: suggestions,
      canFeature: canFeature,
      source: 'Website form'
    });
    cache.remove('testimonials_v1');
  } catch (err) {
    console.error('feedback write error:', err);
    logEvent_('ERROR', 'feedback', err && err.message ? err.message : err);
    alert_('Feedback could not be saved', String(err && err.stack ? err.stack : err) + '\n\nStudent: ' + name + ' / ' + email + '\nFeedback: ' + helped);
    return { ok: false, error: 'Could not save your feedback right now. Please try again.' };
  } finally {
    lock.releaseLock();
  }
  return { ok: true };
}

function writeFeedback_(entry) {
  const sh = ensureFeedbackSheet_();
  const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0];
  const row = headers.map(function (h) {
    const k = String(h || '').trim().toLowerCase();
    if (/submitted|timestamp|date|time/.test(k)) return entry.submitted || new Date();
    if (/\bname\b|student/.test(k)) return entry.name || '';
    if (/email|mail/.test(k)) return entry.email || '';
    if (/session|event|slot/.test(k)) return entry.session || '';
    if (/rating|star|score/.test(k)) return entry.rating || '';
    if (/helped|feedback|review|comment|response|note/.test(k)) return entry.helped || '';
    if (/suggest|improve/.test(k)) return entry.suggestions || '';
    if (/feature|testimonial|permission|publish|share|consent/.test(k)) return entry.canFeature || '';
    if (/source|from|channel/.test(k)) return entry.source || '';
    return '';
  });
  // If sheet had completely custom headers that matched none of our fields, append in standard order
  const anyFilled = row.some(function (v) { return v !== ''; });
  if (!anyFilled) {
    sh.appendRow([entry.submitted || new Date(), entry.name || '', entry.email || '', entry.session || '',
      entry.rating || '', entry.helped || '', entry.suggestions || '', entry.canFeature || '', entry.source || '']);
  } else {
    sh.appendRow(row);
  }
}

// ---------------------------------------------------------------- Cal ID webhooks

function extractCustomAnswers_(p) {
  const skip = {
    name: true, email: true, location: true, notes: true, guests: true,
    rescheduleReason: true, attendeePhoneNumber: true, phone: true, smsReminderNumber: true
  };
  const lines = [];
  const pushFrom = function (obj) {
    if (!obj || typeof obj !== 'object') return;
    Object.keys(obj).forEach(function (k) {
      if (skip[k]) return;
      const item = obj[k];
      let label = k;
      let val = item;
      if (item && typeof item === 'object' && 'value' in item) {
        if (item.label) label = String(item.label);
        val = item.value;
      }
      if (val && typeof val === 'object') {
        if (Array.isArray(val)) val = val.join(', ');
        else if ('value' in val) val = val.value;
        else val = JSON.stringify(val);
      }
      const txt = String(val == null ? '' : val).trim();
      if (txt) lines.push(label + ': ' + txt);
    });
  };
  pushFrom(p.userFieldsResponses);
  pushFrom(p.responses);
  return lines.join(' | ');
}

function handleEvent_(body) {
  const ev = String(body.triggerEvent || '').toUpperCase();
  const p = body.payload || {};
  if (ev === 'PING') return;

  // Routing form submissions → log into Feedback tab
  if (ev === 'FORM_SUBMITTED') {
    const fr = p.responses || p;
    const val = function (x) { return (x && typeof x === 'object' && 'value' in x) ? x.value : x; };
    const summary = extractCustomAnswers_(p);
    writeFeedback_({
      submitted: new Date(),
      name: cleanText_(val(fr.name) || p.name || '', 120),
      email: cleanText_(val(fr.email) || p.email || '', 254).toLowerCase(),
      session: cleanText_(p.formName || p.title || 'Cal ID form', 120),
      rating: val(fr.rating) || '',
      helped: cleanText_(val(fr.feedback) || val(fr.notes) || summary, 2000),
      suggestions: cleanText_(val(fr.suggestions) || '', 2000),
      canFeature: '',
      source: 'Cal ID form'
    });
    return;
  }

  const uid = String(p.uid || '');
  if (!uid) return;

  const val = function (x) { return (x && typeof x === 'object' && 'value' in x) ? x.value : x; };
  const r = p.responses || {};
  const a = (p.attendees && p.attendees[0]) || {};
  let name = a.name || val(r.name) || '';
  if (name && typeof name === 'object') name = [name.firstName, name.lastName].filter(Boolean).join(' ');
  const meet = (p.videoCallData && p.videoCallData.url) || (p.metadata && p.metadata.videoCallUrl) ||
    (/^https?:\/\//.test(p.location || '') ? p.location : '');
  const price = Number(p.price || 0);                                  // Cal ID sends paise (29900 = ₹299)
  const customAnswers = extractCustomAnswers_(p);

  const f = {
    'Booking ID': uid,
    'Session': p.eventTitle || p.type || p.title || '',
    'Name': name,
    'Email': String(a.email || val(r.email) || '').trim().toLowerCase(),
    'Phone': String(val(r.attendeePhoneNumber) || val(r.phone) || a.phoneNumber || p.smsReminderNumber || ''),
    'Meet link': meet,
    'Amount (₹)': price > 0 ? price / 100 : '',
    'Last Cal ID event': ev
  };
  if (p.startTime) {
    const s = new Date(p.startTime);
    f['Session date (IST)'] = s;
    f['Time (IST)'] = Utilities.formatDate(s, TZ, 'h:mm a') +
      (p.endTime ? ' – ' + Utilities.formatDate(new Date(p.endTime), TZ, 'h:mm a') : '');
  }

  const sh = sheet_();
  const cur = readRow_(sh, uid) || {};
  const noteParts = [];

  switch (ev) {
    case 'BOOKING_PAYMENT_INITIATED':
      if (cur['Payment'] !== 'Paid') { f['Status'] = 'Awaiting payment'; f['Payment'] = 'Pending'; }
      break;
    case 'BOOKING_PAID':
      f['Payment'] = 'Paid';
      if (!cur['Status'] || /^Awaiting/.test(cur['Status'])) f['Status'] = 'Confirmed';
      break;
    case 'BOOKING_CREATED':
      f['Status'] = 'Confirmed';
      if (cur['Payment'] !== 'Paid') f['Payment'] = price > 0 ? (p.paid === true ? 'Paid' : (cur['Payment'] || 'Pending')) : 'Free';
      break;
    case 'BOOKING_REQUESTED':
      f['Status'] = 'Awaiting your confirmation';
      break;
    case 'BOOKING_RESCHEDULED': {
      f['Status'] = 'Confirmed';
      const oldUid = p.rescheduleUid || p.fromReschedule || '';
      const old = oldUid ? readRow_(sh, oldUid) : null;
      if (old) {
        if (!cur['Payment']) f['Payment'] = old['Payment'];
        noteParts.push('Rescheduled from an earlier slot');
        writeRow_(sh, { 'Booking ID': oldUid, 'Status': 'Rescheduled', 'Notes': 'Moved to booking ' + uid, 'Last Cal ID event': ev });
      }
      break;
    }
    case 'BOOKING_CANCELLED':
      f['Status'] = 'Cancelled';
      if (p.cancellationReason) noteParts.push('Cancel reason: ' + p.cancellationReason);
      if (p.cancelledBy) noteParts.push('Cancelled by: ' + p.cancelledBy);
      // A PAID booking was cancelled: tell the host right away (e.g. "Cancelled in Google Calendar").
      if (cur['Payment'] === 'Paid') {
        notify_('PAID booking cancelled: ' + (name || 'student') + ' / ' + (p.eventTitle || p.type || ''),
          'A paid booking was cancelled.\n\nStudent: ' + name + ' (' + (a.email || '') + ')\nSession: ' + (p.eventTitle || p.type || '') +
          '\nWhen: ' + (p.startTime ? Utilities.formatDate(new Date(p.startTime), TZ, 'EEE d MMM, h:mm a') + ' IST' : '?') +
          '\nReason from Cal ID: ' + (p.cancellationReason || 'none given') + (p.cancelledBy ? '\nCancelled by: ' + p.cancelledBy : '') +
          '\n\nBy your policy, if the host side cancelled it (for example "Cancelled in Google Calendar"), offer the student a priority reschedule or a full refund.' +
          '\nCheck Google Calendar > Settings > Trash and Out of office if you did not cancel it.');
        logEvent_('WARN', 'booking', 'Paid booking cancelled: ' + uid + ' reason=' + (p.cancellationReason || ''));
      }
      break;
    case 'BOOKING_REJECTED':
      f['Status'] = 'Rejected';
      break;
    case 'BOOKING_NO_SHOW_UPDATED':
      noteParts.push('No-show updated');
      break;
  }

  if (customAnswers) noteParts.push(customAnswers);
  if (noteParts.length) f['Notes'] = noteParts.join(' | ');

  writeRow_(sh, f);
}

function findRow_(sh, uid) {
  if (sh.getLastRow() < 2) return 0;
  const hit = sh.getRange(2, 1, sh.getLastRow() - 1, 1).createTextFinder(String(uid)).matchEntireCell(true).findNext();
  return hit ? hit.getRow() : 0;
}

function readRow_(sh, uid) {
  const row = findRow_(sh, uid);
  if (!row) return null;
  const v = sh.getRange(row, 1, 1, HEADERS.length).getValues()[0];
  const o = {};
  HEADERS.forEach(function (h, i) { o[h] = v[i]; });
  return o;
}

/** Insert or update one booking row. Empty values never overwrite existing data. */
function writeRow_(sh, f) {
  const now = new Date();
  let row = findRow_(sh, f['Booking ID']);
  let v;
  if (row) {
    v = sh.getRange(row, 1, 1, HEADERS.length).getValues()[0];
  } else {
    row = sh.getLastRow() + 1;
    v = HEADERS.map(function () { return ''; });
    v[COL['Booked on']] = now;
  }
  Object.keys(f).forEach(function (k) {
    if (k in COL && f[k] !== '' && f[k] != null) v[COL[k]] = f[k];
  });
  v[COL['Last updated']] = now;
  sh.getRange(row, 1, 1, HEADERS.length).setValues([v]);
}


// ---------------------------------------------------------------- Monitoring & alerts

function ensureLogsSheet_() {
  const sh = sheetByGidOrName_(null, LOGS_NAME, true);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, LOG_HEADERS.length).setValues([LOG_HEADERS]).setFontWeight('bold').setBackground('#fde4ee');
    sh.setFrozenRows(1);
    sh.setColumnWidth(1, 160); sh.setColumnWidth(2, 80); sh.setColumnWidth(3, 110); sh.setColumnWidth(4, 600);
  }
  return sh;
}

function logEvent_(level, source, msg) {
  try {
    const sh = ensureLogsSheet_();
    sh.appendRow([new Date(), level, source, String(msg).slice(0, 800)]);
    if (sh.getLastRow() > 3000) sh.deleteRows(2, 1000);   // keep the log small
  } catch (err) { console.error('log failed:', err); }
}

function alertEmail_() {
  const p = PropertiesService.getScriptProperties().getProperty('ALERT_EMAIL');
  return p || Session.getEffectiveUser().getEmail();
}

/** Alert about a problem. The same subject is sent at most once an hour. */
function alert_(subject, body) {
  try {
    const cache = CacheService.getScriptCache();
    const k = 'alert:' + String(subject).slice(0, 80);
    if (cache.get(k)) return;
    cache.put(k, '1', 3600);
    MailApp.sendEmail({ to: alertEmail_(), subject: '[Leena site ALERT] ' + subject, body: String(body) });
  } catch (err) { console.error('alert failed:', err); }
}

/** Plain notification (new feedback / support message). Not throttled. */
function notify_(subject, body) {
  try {
    MailApp.sendEmail({ to: alertEmail_(), subject: '[Leena site] ' + subject, body: String(body) });
  } catch (err) { console.error('notify failed:', err); }
}

function touch_(key) {
  try { PropertiesService.getScriptProperties().setProperty(key, String(Date.now())); } catch (err) { console.error(err); }
}

function isoOrNull_(key) {
  const v = Number(PropertiesService.getScriptProperties().getProperty(key) || 0);
  return v ? new Date(v).toISOString() : null;
}

function countErrorsSince_(ms) {
  const sh = sheetByGidOrName_(null, LOGS_NAME, false);
  if (!sh || sh.getLastRow() < 2) return 0;
  const n = Math.min(300, sh.getLastRow() - 1);
  const vals = sh.getRange(sh.getLastRow() - n + 1, 1, n, 2).getValues();
  let c = 0;
  vals.forEach(function (r) {
    const t = new Date(r[0]).getTime();
    if (String(r[1]) === 'ERROR' && t >= Date.now() - ms) c++;
  });
  return c;
}

/** Cheap status for uptime monitors: GET <exec>?action=health  (look for "ok":true). */
function getHealth_() {
  const out = { ok: true, checkedAt: new Date().toISOString(), problems: [] };
  [['Bookings', SHEET_NAME], ['Feedback', FEEDBACK_NAME], ['Support', SUPPORT_NAME]].forEach(function (x) {
    const sh = x[0] === 'Feedback' ? sheetByGidOrName_(FEEDBACK_GID, FEEDBACK_NAME, false)
      : (x[0] === 'Support' ? sheetByGidOrName_(null, SUPPORT_NAME, false)
        : SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME));
    if (!sh) { out.problems.push(x[0] + ' tab is missing'); return; }
    out[x[0].toLowerCase() + 'Rows'] = Math.max(0, sh.getLastRow() - 1);
  });
  const bk = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
  if (bk && String(bk.getRange(1, 1).getValue()) !== HEADERS[0]) out.problems.push('Bookings header row changed');
  out.lastWebhookAt = isoOrNull_('LAST_WEBHOOK');
  out.lastFeedbackAt = isoOrNull_('LAST_FEEDBACK');
  out.lastSupportAt = isoOrNull_('LAST_SUPPORT');
  out.errors24h = countErrorsSince_(24 * 3600 * 1000);
  if (out.problems.length) out.ok = false;
  return out;
}

function countRowsSince_(sh, col, ms) {
  if (!sh || sh.getLastRow() < 2) return 0;
  const n = sh.getLastRow() - 1;
  const vals = sh.getRange(2, col, n, 1).getValues();
  let c = 0;
  vals.forEach(function (r) {
    const d = new Date(r[0]);
    if (!isNaN(d.getTime()) && d.getTime() >= Date.now() - ms) c++;
  });
  return c;
}

function findDuplicateOrBlankIds_(sh) {
  if (!sh || sh.getLastRow() < 2) return [];
  const ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  const seen = {}, bad = [];
  ids.forEach(function (r, i) {
    const id = String(r[0] || '').trim();
    if (!id) return;
    if (seen[id]) bad.push(id);
    seen[id] = true;
  });
  return bad;
}

/**
 * Runs once a day (see installTriggers). Emails you ONLY if something looks wrong,
 * plus a short daily summary when there was activity.
 */
function healthCheck() {
  const problems = [];
  const h = getHealth_();
  h.problems.forEach(function (p) { problems.push(p); });

  const last = Number(PropertiesService.getScriptProperties().getProperty('LAST_WEBHOOK') || 0);
  const quietDays = last ? (Date.now() - last) / 86400000 : null;
  if (quietDays !== null && quietDays > 4) {
    problems.push('No Cal ID webhook has arrived for ' + Math.floor(quietDays) + ' days. If you had bookings, the webhook may be paused: open Cal ID > Event Types > each event > Webhooks and make sure it is active.');
  }
  if (h.errors24h > 0) problems.push(h.errors24h + ' error(s) in the Logs tab in the last 24 hours.');

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const bk = ss.getSheetByName(SHEET_NAME);
  const dups = findDuplicateOrBlankIds_(bk);
  if (dups.length) problems.push('Duplicate booking IDs in the Bookings tab: ' + dups.slice(0, 5).join(', '));

  const day = 24 * 3600 * 1000;
  const newBookings = countRowsSince_(bk, COL['Booked on'] + 1, day);
  const newFeedback = countRowsSince_(sheetByGidOrName_(FEEDBACK_GID, FEEDBACK_NAME, false), 1, day);
  const newSupport = countRowsSince_(sheetByGidOrName_(null, SUPPORT_NAME, false), 1, day);

  const summary = 'Last 24 hours: ' + newBookings + ' new bookings, ' + newFeedback + ' feedback, ' + newSupport + ' support messages.\n' +
    'Totals: ' + (h.bookingsRows || 0) + ' booking rows, ' + (h.feedbackRows || 0) + ' feedback rows, ' + (h.supportRows || 0) + ' support rows.\n' +
    'Last webhook: ' + (h.lastWebhookAt || 'never') + '\nLast feedback: ' + (h.lastFeedbackAt || 'never') + '\nLast support message: ' + (h.lastSupportAt || 'never');

  if (problems.length) {
    logEvent_('WARN', 'health', problems.join(' | '));
    alert_('Daily health check found problems', problems.join('\n- ') + '\n\n' + summary);
  } else {
    logEvent_('INFO', 'health', 'OK. ' + newBookings + ' bookings, ' + newFeedback + ' feedback, ' + newSupport + ' support in 24h');
    if (newBookings + newFeedback + newSupport > 0) notify_('Daily summary', summary);
  }
}

/** Run once from the editor: sets up the daily health check and starts the webhook silence timer. */
function installTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'healthCheck') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('healthCheck').timeBased().everyDays(1).atHour(9).inTimezone(TZ).create();
  if (!PropertiesService.getScriptProperties().getProperty('LAST_WEBHOOK')) touch_('LAST_WEBHOOK');
  ensureLogsSheet_();
  logEvent_('INFO', 'setup', 'Daily health check installed. Alerts go to ' + alertEmail_());
  MailApp.sendEmail({ to: alertEmail_(), subject: '[Leena site] Monitoring is on',
    body: 'Daily health check installed (runs around 9 AM IST). You will get an email if a webhook fails, a form cannot be saved, or no webhook arrives for several days. New feedback and support messages will also be emailed here.' });
}
