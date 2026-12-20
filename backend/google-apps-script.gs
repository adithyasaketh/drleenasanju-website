/**
 * Dr. Leena Sanju: bookings log (Google Sheets + Google Apps Script)
 *
 * Cal ID sends a webhook for every booking event. This script keeps ONE row per booking
 * in the "Bookings" tab, and a "Summary" tab shows the totals (bookings, paid, cancelled,
 * revenue, per session, this month, upcoming).
 *
 * Setup steps are in backend/SETUP.md. No passwords or API keys live in this file.
 */

const SHEET_NAME = 'Bookings';
const SUMMARY_NAME = 'Summary';
const TZ = 'Asia/Kolkata';

const HEADERS = ['Booking ID', 'Status', 'Payment', 'Session', 'Session date (IST)', 'Time (IST)', 'Name', 'Email',
  'Phone', 'Amount (₹)', 'Meet link', 'Booked on', 'Last updated', 'Last Cal ID event', 'Notes'];
const COL = {};
HEADERS.forEach(function (h, i) { COL[h] = i; });   // 0-based index
const letter = function (h) { return String.fromCharCode(65 + COL[h]); };

// ---------------------------------------------------------------- setup

/** Run this once from the Apps Script editor (select "setup" → Run). */
function setup() {
  SpreadsheetApp.getActiveSpreadsheet().setSpreadsheetTimeZone(TZ);
  sheet_();
  summary_();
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

function secret_() {
  const props = PropertiesService.getScriptProperties();
  let s = props.getProperty('WEBHOOK_KEY');
  if (!s) { s = Utilities.getUuid().replace(/-/g, ''); props.setProperty('WEBHOOK_KEY', s); }
  return s;
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return ContentService.createTextOutput('Dr. Leena Sanju bookings log is running.');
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
        f['Notes'] = 'Rescheduled from an earlier slot';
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
    v[COL['Booked on']] = now;
  }
  Object.keys(f).forEach(function (k) {
    if (k in COL && f[k] !== '' && f[k] != null) v[COL[k]] = f[k];
  });
  v[COL['Last updated']] = now;
  sh.getRange(row, 1, 1, HEADERS.length).setValues([v]);
}
