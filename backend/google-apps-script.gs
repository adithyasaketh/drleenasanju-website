/**
 * Dr. Leena Sanju: bookings backend (Google Sheets + Google Apps Script)
 *
 * 1. Receives Cal ID webhooks and keeps ONE row per booking in the "Bookings" sheet
 *    (status, payment, session, date/time in IST, name, email, phone, Meet link...).
 * 2. Powers "My bookings" on drleenasanju.in: a student enters their email, gets a
 *    6-digit code by email, and then sees only their own bookings.
 *
 * Setup steps are in backend/SETUP.md. No passwords or API keys live in this file.
 */

const SHEET_NAME = 'Bookings';
const TZ = 'Asia/Kolkata';
const FROM_NAME = 'Dr. Leena Sanju';
const SITE_URL = 'https://drleenasanju.in';
const MAX_CODES_PER_DAY = 80;          // Gmail allows ~100 emails/day from Apps Script on a free account

const HEADERS = ['Booking ID', 'Status', 'Payment', 'Session', 'Date (IST)', 'Time (IST)', 'Name', 'Email', 'Phone',
  'Meet link', 'Amount', 'Start (UTC)', 'End (UTC)', 'Last Cal ID event', 'Created', 'Updated', 'Notes'];
const COL = {};
HEADERS.forEach(function (h, i) { COL[h] = i; });   // 0-based index

// ---------------------------------------------------------------- setup

/** Run this once from the Apps Script editor (select "setup" → Run). */
function setup() {
  sheet_();
  MailApp.getRemainingDailyQuota();    // asks for "send email as you" permission now
  Logger.log('Setup done.\nYour webhook key is:  ' + secret_() +
    '\nCal ID Subscriber URL = <your Web app URL>?key=' + secret_());
}

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  if (sh.getRange(1, 1).getValue() !== HEADERS[0]) {
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold').setBackground('#fde4ee');
    sh.setFrozenRows(1);
    // keep IDs, phone numbers and ISO times as plain text (stops "+91..." turning into numbers)
    ['Booking ID', 'Phone', 'Start (UTC)', 'End (UTC)'].forEach(function (h) {
      sh.getRange(1, COL[h] + 1, sh.getMaxRows(), 1).setNumberFormat('@');
    });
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

// ---------------------------------------------------------------- Cal ID webhooks

function doPost(e) {
  if (!e || !e.parameter || e.parameter.key !== secret_()) return json_({ ok: false, error: 'unauthorized' });
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad json' }); }
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { handleEvent_(body); } catch (err) { console.error(err); } finally { lock.releaseLock(); }
  return json_({ ok: true });
}

function handleEvent_(body) {
  const ev = String(body.triggerEvent || '').toUpperCase();
  const p = body.payload || {};
  const uid = String(p.uid || '');
  if (!uid || ev === 'PING') return;

  const val = function (x) { return (x && typeof x === 'object' && 'value' in x) ? x.value : x; };
  const r = p.responses || {};
  const a = (p.attendees && p.attendees[0]) || {};
  let name = a.name || val(r.name) || '';
  if (name && typeof name === 'object') name = [name.firstName, name.lastName].filter(Boolean).join(' ');
  const meet = (p.videoCallData && p.videoCallData.url) || (p.metadata && p.metadata.videoCallUrl) ||
    (/^https?:\/\//.test(p.location || '') ? p.location : '');
  const price = Number(p.price || 0);                                  // Cal ID sends paise (29900 = ₹299)

  const f = {
    'Booking ID': uid,
    'Session': p.eventTitle || p.type || p.title || '',
    'Name': name,
    'Email': String(a.email || val(r.email) || '').trim().toLowerCase(),
    'Phone': String(val(r.attendeePhoneNumber) || val(r.phone) || a.phoneNumber || p.smsReminderNumber || ''),
    'Meet link': meet,
    'Amount': price > 0 ? '₹' + (price / 100) : '',
    'Last Cal ID event': ev
  };
  if (p.startTime) {
    const s = new Date(p.startTime);
    f['Start (UTC)'] = s.toISOString();
    f['Date (IST)'] = Utilities.formatDate(s, TZ, 'EEE, d MMM yyyy');
    f['Time (IST)'] = Utilities.formatDate(s, TZ, 'h:mm a');
    if (p.endTime) {
      const en = new Date(p.endTime);
      f['End (UTC)'] = en.toISOString();
      f['Time (IST)'] += ' – ' + Utilities.formatDate(en, TZ, 'h:mm a');
    }
  }

  const sh = sheet_();
  const cur = readRow_(sh, uid) || {};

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
        f['Notes'] = 'Rescheduled from ' + (old['Date (IST)'] || '') + ' ' + (old['Time (IST)'] || '');
        writeRow_(sh, { 'Booking ID': oldUid, 'Status': 'Rescheduled', 'Notes': 'Moved to booking ' + uid, 'Last Cal ID event': ev });
      }
      break;
    }
    case 'BOOKING_CANCELLED':
      f['Status'] = 'Cancelled';
      if (p.cancellationReason) f['Notes'] = 'Cancel reason: ' + p.cancellationReason;
      break;
    case 'BOOKING_REJECTED':
      f['Status'] = 'Rejected';
      break;
    case 'BOOKING_NO_SHOW_UPDATED':
      f['Notes'] = 'No-show updated';
      break;
  }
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
    v[COL['Created']] = now;
  }
  Object.keys(f).forEach(function (k) {
    if (k in COL && f[k] !== '' && f[k] != null) v[COL[k]] = f[k];
  });
  v[COL['Updated']] = now;
  sh.getRange(row, 1, 1, HEADERS.length).setValues([v]);
}

// ---------------------------------------------------------------- "My bookings" on the website

function doGet(e) {
  const p = (e && e.parameter) || {};
  try {
    if (p.action === 'sendCode') return json_(sendCode_(p.email));
    if (p.action === 'verify') return json_(verify_(p.email, p.code));
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: 'Server error. Please try again.' });
  }
  return ContentService.createTextOutput('Dr. Leena Sanju bookings backend is running.');
}

function cleanEmail_(x) { return String(x || '').trim().toLowerCase(); }

function sendCode_(emailRaw) {
  const email = cleanEmail_(emailRaw);
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'Please enter a valid email.' };

  const cache = CacheService.getScriptCache();
  if (cache.get('rl:' + email)) return { ok: true };                 // one code per email per minute
  cache.put('rl:' + email, '1', 60);

  const dayKey = 'day:' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd');
  const sentToday = Number(cache.get(dayKey) || 0);
  if (sentToday >= MAX_CODES_PER_DAY || MailApp.getRemainingDailyQuota() < 5) {
    return { ok: false, error: 'Too many requests today. Please try again tomorrow.' };
  }
  // Same reply whether or not the email has bookings, so nobody can probe who booked.
  if (!bookingsFor_(email).length) return { ok: true };

  const code = String(100000 + parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 12), 16) % 900000);
  cache.put('otp:' + email, JSON.stringify({ code: code, tries: 0 }), 600);   // valid for 10 minutes
  cache.put(dayKey, String(sentToday + 1), 21600);

  MailApp.sendEmail({
    to: email,
    name: FROM_NAME,
    subject: code + ' is your code to view your bookings',
    body: 'Your code is ' + code + '. It is valid for 10 minutes.\n\nIf you did not ask for this, you can ignore this email.\n\n' + SITE_URL,
    htmlBody:
      '<div style="font-family:Arial,sans-serif;max-width:460px;margin:auto;padding:24px;color:#24183a">' +
      '<p style="margin:0 0 6px">Hi,</p><p style="margin:0 0 18px">Use this code on ' + SITE_URL.replace('https://', '') +
      ' to see your mentorship bookings:</p>' +
      '<p style="font-size:32px;font-weight:bold;letter-spacing:8px;color:#c2306c;margin:0 0 18px">' + code + '</p>' +
      '<p style="margin:0 0 6px;color:#5d5070">It is valid for 10 minutes. If you did not ask for this, you can ignore this email.</p>' +
      '<p style="margin:18px 0 0">– Dr. Leena Sanju</p></div>'
  });
  return { ok: true };
}

function verify_(emailRaw, codeRaw) {
  const email = cleanEmail_(emailRaw), code = String(codeRaw || '').trim();
  const cache = CacheService.getScriptCache();
  const raw = cache.get('otp:' + email);
  if (!raw) return { ok: false, error: 'This code has expired. Please request a new one.' };
  const o = JSON.parse(raw);
  if (o.code !== code) {
    o.tries += 1;
    if (o.tries >= 5) { cache.remove('otp:' + email); return { ok: false, error: 'Too many wrong attempts. Please request a new code.' }; }
    cache.put('otp:' + email, JSON.stringify(o), 600);
    return { ok: false, error: 'That code is not right. Please check and try again.' };
  }
  cache.remove('otp:' + email);
  return { ok: true, bookings: bookingsFor_(email) };
}

function bookingsFor_(email) {
  const sh = sheet_();
  const n = sh.getLastRow();
  if (n < 2) return [];
  const iso = function (x) { return x instanceof Date ? x.toISOString() : String(x || ''); };
  return sh.getRange(2, 1, n - 1, HEADERS.length).getValues()
    .filter(function (r) { return cleanEmail_(r[COL['Email']]) === email && r[COL['Status']] !== 'Rescheduled'; })
    .map(function (r) {
      return {
        uid: String(r[COL['Booking ID']]),
        status: String(r[COL['Status']] || ''),
        payment: String(r[COL['Payment']] || ''),
        title: String(r[COL['Session']] || ''),
        start: iso(r[COL['Start (UTC)']]),
        end: iso(r[COL['End (UTC)']]),
        meet: String(r[COL['Meet link']] || '')
      };
    });
}
