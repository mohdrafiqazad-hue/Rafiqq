/**
 * Madhur Ganga Minerals - Roz raat ka hisab (Google Apps Script, FREE, bina card)
 *
 * Kya karta hai: roz raat ~11:45-11:59 (App Settings me jo ghanta chuna, uske :45-:59 ke beech)
 * Firebase se us din ka data padh kar poora hisab
 *   1) Telegram group me bhejta hai (token aur group App Settings me pehle se save hain)
 *   2) Email par bhejta hai
 *
 * Pehli baar:  1) "setup" chalayein (Run)  -> Google permission maangega, Allow karein
 *              2) "testNow" chalayein     -> abhi ka hisab Telegram + email par turant jayega
 * Band karna:  "stop" chalayein
 */

// ===== Yahan badal sakte hain =====
const PROJECT_ID = 'madhur-ganga-minerals';
const SEND_TELEGRAM = true;
const SEND_EMAIL = true;
// Khaali = jis Gmail se ye script chal raha hai usi par. Kai email: 'a@gmail.com,b@gmail.com'
const EMAIL_TO = '';
// ===================================

const FS = 'https://firestore.googleapis.com/v1/projects/' + PROJECT_ID + '/databases/(default)/documents';

// ---------------- Firestore se data ----------------
function fromFs(v) {
  if (v == null) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromFs);
  if ('mapValue' in v) return docFields(v.mapValue.fields);
  return null;
}
function docFields(fields) {
  const o = {};
  Object.keys(fields || {}).forEach(function (k) { o[k] = fromFs(fields[k]); });
  return o;
}
function fsGet(path) {
  const res = UrlFetchApp.fetch(FS + '/' + path, {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() === 404) return null;
  if (res.getResponseCode() !== 200) throw new Error('Firebase ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 200));
  return JSON.parse(res.getContentText());
}
function fsDoc(path) {
  const d = fsGet(path);
  return d ? docFields(d.fields) : null;
}
function fsList(path) {
  const out = [];
  let token = '';
  do {
    const d = fsGet(path + '?pageSize=300' + (token ? '&pageToken=' + encodeURIComponent(token) : ''));
    ((d && d.documents) || []).forEach(function (doc) { out.push(Object.assign({ id: doc.name.split('/').pop() }, docFields(doc.fields))); });
    token = d && d.nextPageToken;
  } while (token);
  return out;
}
function loadAll() {
  const labours = fsList('biz/main/labours');
  const entries = [];
  fsList('biz/main/months').forEach(function (m) { Object.keys(m.e || {}).forEach(function (k) { entries.push(m.e[k]); }); });
  const expenses = [];
  fsList('biz/main/xmonths').forEach(function (m) { Object.keys(m.x || {}).forEach(function (k) { expenses.push(m.x[k]); }); });
  const settings = fsDoc('biz/main/meta/settings') || {};
  return { labours: labours, entries: entries, expenses: expenses, xcats: settings.xcats || [] };
}

// ---------------- Hisab (App jaisa hi) ----------------
function num(x) { const n = Number(x); return isFinite(n) ? n : 0; }
function money(x) { return Math.round(num(x) * 100) / 100; }
function indian(n) {
  // 125000 -> 1,25,000 (Apps Script me Intl par bharosa nahi)
  const neg = n < 0;
  const v = Math.abs(money(n));
  const parts = String(v).split('.');
  let s = parts[0];
  if (s.length > 3) {
    const last3 = s.slice(-3);
    let rest = s.slice(0, -3);
    const groups = [];
    while (rest.length > 2) { groups.unshift(rest.slice(-2)); rest = rest.slice(0, -2); }
    if (rest) groups.unshift(rest);
    s = groups.join(',') + ',' + last3;
  }
  return (neg ? '-' : '') + s + (parts[1] ? '.' + parts[1] : '');
}
function rs(x) { const v = money(x); return (v < 0 ? '-' : '') + '₹' + indian(Math.abs(v)); }
function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Ravivar', 'Somvar', 'Mangalvar', 'Budhvar', 'Guruvar', 'Shukravar', 'Shanivar'];
function fmtDate(iso) { const p = iso.split('-').map(Number); return p[2] + ' ' + MONTHS[p[1] - 1] + ' ' + p[0]; }
function dayName(iso) { const p = iso.split('-').map(Number); return DAYS[new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay()]; }
function istNow(now) {
  const d = new Date((now || Date.now()) + 5.5 * 3600 * 1000);
  return { date: d.toISOString().slice(0, 10), hour: d.getUTCHours(), minute: d.getUTCMinutes() };
}
function balanceAt(labour, entries, date) {
  let c = 0;
  let m = 0;
  let after = '';
  if (labour.ob && labour.ob.d && labour.ob.d <= date) { c = num(labour.ob.c); m = num(labour.ob.m); after = labour.ob.d; }
  entries.forEach(function (e) {
    if (e.l !== labour.id || e.d > date || e.d <= after) return;
    c += num(e.t) - num(e.r);
    m += num(e.p) * num(e.k) - num(e.m);
  });
  return { c: c, m: money(m) };
}
const CAT = {
  diesel: ['⛽', 'Diesel'], service: ['🔧', 'Gaadi service / repair'], salary: ['💼', 'Salary'], driver: ['🚚', 'Driver ka paisa'],
  plant: ['🏭', 'Plant / machine'], bijli: ['💡', 'Bijli bill'], kiraya: ['🏠', 'Kiraya'], other: ['📦', 'Anya kharcha'],
};
function catLabel(id, xcats) {
  if (CAT[id]) return CAT[id][0] + ' ' + CAT[id][1];
  const c = (xcats || []).filter(function (x) { return x.id === id; })[0];
  return '🏷️ ' + esc(c ? c.name : id);
}

/** Din ka poora record (Telegram HTML) */
function dailyMsg(labours, entries, expenses, xcats, date) {
  const sorted = labours.slice().sort(function (a, b) { return num(a.o) - num(b.o) || String(a.name).localeCompare(String(b.name)); });
  const today = entries.filter(function (e) { return e.d === date; });
  const tot = { t: 0, r: 0, p: 0, bane: 0, m: 0 };
  const lines = ['📊 <b>Aaj ka hisab</b> · ' + dayName(date) + ', ' + fmtDate(date), ''];
  const missing = [];
  let allC = 0;
  let allM = 0;
  sorted.forEach(function (l) {
    const e = today.filter(function (x) { return x.l === l.id; })[0];
    const bal = balanceAt(l, entries, date);
    if (!l.archived || e || bal.c || bal.m) { allC += bal.c; allM = money(allM + bal.m); }
    if (l.archived && !e) return;
    if (!e) { missing.push(esc(l.name)); return; }
    const bane = money(num(e.p) * num(e.k));
    tot.t += num(e.t); tot.r += num(e.r); tot.p += num(e.p);
    tot.bane = money(tot.bane + bane); tot.m = money(tot.m + num(e.m));
    lines.push('👷 <b>' + esc(l.name) + '</b>: le ' + num(e.t) + ', wapis ' + num(e.r) + ', lage ' + num(e.p) + ', mila ' + rs(e.m) + ' → baaki ' + bal.c + ' cooler, ' + rs(bal.m));
  });
  if (!today.length) lines.push('Aaj koi entry nahi hui.');
  lines.push('', '<b>Din ka total:</b> le gaye ' + tot.t + ', wapis ' + tot.r + ', lage ' + tot.p, '💰 Paisa bane ' + rs(tot.bane) + ' · Mila <b>' + rs(tot.m) + '</b>');
  const xs = expenses.filter(function (x) { return x.d === date; });
  if (xs.length) {
    const xt = xs.reduce(function (s, x) { return money(s + num(x.a)); }, 0);
    lines.push('🧾 Aaj ka kharcha: <b>' + rs(xt) + '</b> (' + xs.map(function (x) { return catLabel(x.c, xcats) + ' ' + rs(x.a); }).join(', ') + ')');
  }
  lines.push('📌 Sab ka kul baaki: <b>' + allC + ' cooler</b> · <b>' + rs(allM) + '</b>');
  if (missing.length) lines.push('⚠️ Entry baaki: ' + missing.join(', '));
  return lines.join('\n');
}

function chunks(text, max) {
  max = max || 3900;
  const out = [];
  let cur = '';
  text.split('\n').forEach(function (l) {
    if ((cur + '\n' + l).length > max && cur) { out.push(cur); cur = l; } else cur = cur ? cur + '\n' + l : l;
  });
  if (cur) out.push(cur);
  return out;
}

// ---------------- Bhejna ----------------
function sendTelegram(cfg, text) {
  if (!cfg.token || !cfg.chatId) throw new Error('Telegram token/group App Settings me nahi hai.');
  chunks(text).forEach(function (part) {
    const res = UrlFetchApp.fetch('https://api.telegram.org/bot' + cfg.token + '/sendMessage', {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ chat_id: cfg.chatId, text: part, parse_mode: 'HTML', disable_web_page_preview: true }),
      muteHttpExceptions: true,
    });
    const body = JSON.parse(res.getContentText() || '{}');
    if (!body.ok) throw new Error('Telegram: ' + (body.description || res.getResponseCode()));
  });
}

function sendEmail(text, date) {
  const to = EMAIL_TO || Session.getEffectiveUser().getEmail();
  const html = '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6">'
    + '<h2 style="color:#0d6688;margin:0 0 8px">Madhur Ganga Minerals</h2>'
    + text.replace(/\n/g, '<br>') + '</div>';
  MailApp.sendEmail({ to: to, subject: 'Madhur Ganga Minerals - Aaj ka hisab ' + fmtDate(date), htmlBody: html });
}

function sendFor(date) {
  const cfg = fsDoc('private/telegram') || {};
  const d = loadAll();
  const text = dailyMsg(d.labours, d.entries, d.expenses, d.xcats, date);
  const errors = [];
  if (SEND_TELEGRAM && cfg.enabled !== false && cfg.daily !== false) {
    try { sendTelegram(cfg, text); } catch (e) { errors.push(String(e)); }
  }
  if (SEND_EMAIL) {
    try { sendEmail(text, date); } catch (e) { errors.push(String(e)); }
  }
  if (errors.length) throw new Error(errors.join(' | '));
}

// ---------------- Timer ----------------
/** Har 15 minute chalta hai; chune hue ghante ke :44-:59 ke beech din me ek baar bhejta hai */
function tick() {
  const now = istNow();
  const cfg = fsDoc('private/telegram') || {};
  const hour = cfg.dailyHour == null ? 23 : Number(cfg.dailyHour);
  if (now.hour !== hour || now.minute < 44) return;
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('lastSent') === now.date) return;
  props.setProperty('lastSent', now.date);
  sendFor(now.date);
}

/** Ek baar chalayein: roz ka timer lagata hai */
function setup() {
  stop();
  ScriptApp.newTrigger('tick').timeBased().everyMinutes(15).create();
  Logger.log('Timer lag gaya. Ab roz raat apne aap hisab jayega. Abhi test ke liye "testNow" chalayein.');
}

/** Abhi turant aaj ka hisab bhejo (test ke liye) */
function testNow() {
  sendFor(istNow().date);
  Logger.log('Bhej diya: Telegram group aur email dekhein.');
}

/** Roz ka timer band */
function stop() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'tick') ScriptApp.deleteTrigger(t); });
}
