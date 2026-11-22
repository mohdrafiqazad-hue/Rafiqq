// Telegram group ke messages ka hisab aur likhawat (pure functions, test ho sakte hain).
// Baaki ka hisab app (src/lib/calc.js) jaisa hi: opening + Σ(le gaye − wapis), Σ(lage×rate − mila).

const num = (x) => {
  const n = Number(x);
  return Number.isFinite(n) ? n : 0;
};
const money = (x) => Math.round(num(x) * 100) / 100;
export const rs = (x) => {
  const v = money(x);
  return `${v < 0 ? '-' : ''}₹${Math.abs(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
};
/** Telegram HTML ke liye naam/note saaf karo */
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Ravivar', 'Somvar', 'Mangalvar', 'Budhvar', 'Guruvar', 'Shukravar', 'Shanivar'];
export const fmtDate = (iso) => {
  const [y, m, d] = String(iso).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};
const dayName = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
};

/** India ka aaj (date aur ghanta) */
export function istNow(now = Date.now()) {
  const d = new Date(now + 5.5 * 3600 * 1000);
  return { date: d.toISOString().slice(0, 10), hour: d.getUTCHours() };
}

/** Map me kya juda, kya badla, kya hata */
export function diffMap(before = {}, after = {}) {
  const added = [];
  const changed = [];
  const removed = [];
  for (const k of Object.keys(after)) {
    if (!(k in before)) added.push(after[k]);
    else if (JSON.stringify(strip(before[k])) !== JSON.stringify(strip(after[k]))) changed.push({ before: before[k], after: after[k] });
  }
  for (const k of Object.keys(before)) if (!(k in after)) removed.push(before[k]);
  return { added, changed, removed, count: added.length + changed.length + removed.length };
}
// Sirf hisab wale khane dekho (by/at jaise badlav ko badlav na maano)
function strip(e) {
  if (!e || typeof e !== 'object') return e;
  const { by, byRole, at, editedBy, editedAt, ...rest } = e;
  return Object.keys(rest).sort().reduce((o, k) => ({ ...o, [k]: rest[k] }), {});
}

/** Kisi date tak (us din ko mila kar) labour ka baaki */
export function balanceAt(labour, entries, date) {
  let c = 0;
  let m = 0;
  let after = '';
  if (labour.ob && labour.ob.d && labour.ob.d <= date) {
    c = num(labour.ob.c);
    m = num(labour.ob.m);
    after = labour.ob.d;
  }
  for (const e of entries) {
    if (e.l !== labour.id || e.d > date || e.d <= after) continue;
    c += num(e.t) - num(e.r);
    m += num(e.p) * num(e.k) - num(e.m);
  }
  return { c, m: money(m) };
}

const ROLE = { owner: 'Malik', manager: 'Manager', labour: 'Labour' };
const who = (name, role) => (name ? `${esc(name)}${role && ROLE[role] ? ` (${ROLE[role]})` : ''}` : '');
const line = (e) => `Le gaye <b>${num(e.t)}</b> · Wapis <b>${num(e.r)}</b> · Lage <b>${num(e.p)}</b> · Mila <b>${rs(e.m)}</b>`;

/** Nayi entry */
export function entryAddedMsg(labour, entries, e) {
  const bal = balanceAt(labour, entries, e.d);
  const bane = money(num(e.p) * num(e.k));
  return [
    `🆕 <b>Nayi entry</b> · ${fmtDate(e.d)}`,
    `👷 <b>${esc(labour.name)}</b>`,
    `🧊 Le gaye: <b>${num(e.t)}</b> | Wapis: <b>${num(e.r)}</b> | Lage: <b>${num(e.p)}</b>`,
    `💰 Paisa bane: <b>${rs(bane)}</b> (${num(e.p)} × ${rs(e.k)}) | Mila: <b>${rs(e.m)}</b>`,
    `📌 Baaki: <b>${bal.c} cooler</b> · <b>${rs(bal.m)}</b>`,
    e.by ? `✍️ Entry: ${who(e.by, e.byRole)}` : '',
  ].filter(Boolean).join('\n');
}

/** Entry badli (sirf malik kar sakta hai) */
export function entryChangedMsg(labour, entries, before, after) {
  const bal = balanceAt(labour, entries, after.d);
  return [
    `✏️ <b>Entry badli</b> · ${fmtDate(after.d)}`,
    `👷 <b>${esc(labour.name)}</b>`,
    `Pehle: ${line(before)}`,
    `Ab: ${line(after)}`,
    `📌 Baaki: <b>${bal.c} cooler</b> · <b>${rs(bal.m)}</b>`,
    after.editedBy ? `✍️ Badli: ${who(after.editedBy, 'owner')}` : '',
  ].filter(Boolean).join('\n');
}

/** Entry delete hui (sirf malik kar sakta hai) */
export function entryRemovedMsg(labour, entries, e) {
  const bal = balanceAt(labour, entries, e.d);
  return [
    `🗑 <b>Entry delete hui</b> · ${fmtDate(e.d)}`,
    `👷 <b>${esc(labour.name)}</b>`,
    `Thi: ${line(e)}`,
    `📌 Ab baaki: <b>${bal.c} cooler</b> · <b>${rs(bal.m)}</b>`,
  ].join('\n');
}

export const CAT = {
  diesel: ['⛽', 'Diesel'], service: ['🔧', 'Gaadi service / repair'], salary: ['💼', 'Salary'], driver: ['🚚', 'Driver ka paisa'],
  plant: ['🏭', 'Plant / machine'], bijli: ['💡', 'Bijli bill'], kiraya: ['🏠', 'Kiraya'], other: ['📦', 'Anya kharcha'],
};
export function catLabel(id, xcats = []) {
  if (CAT[id]) return `${CAT[id][0]} ${CAT[id][1]}`;
  const c = xcats.find((x) => x.id === id);
  return `🏷️ ${esc(c ? c.name : id)}`;
}

export function expenseMsg(kind, x, xcats, before) {
  const head = kind === 'added' ? '🧾 <b>Naya kharcha</b>' : kind === 'changed' ? '✏️ <b>Kharcha badla</b>' : '🗑 <b>Kharcha delete hua</b>';
  return [
    `${head} · ${fmtDate(x.d)}`,
    `${catLabel(x.c, xcats)}: <b>${rs(x.a)}</b>${kind === 'changed' && before ? ` (pehle ${rs(before.a)})` : ''}`,
    x.p ? `👤 Kisko: ${esc(x.p)}` : '',
    x.n ? `📝 ${esc(x.n)}` : '',
    x.by && kind === 'added' ? `✍️ ${who(x.by, x.byRole)}` : '',
  ].filter(Boolean).join('\n');
}

export function labourAddedMsg(l) {
  return `👷 <b>Naya labour juda</b>: ${esc(l.name)}${l.phone ? ` · 📞 ${esc(l.phone)}` : ''}`;
}
export function labourArchivedMsg(l, archived) {
  return archived ? `🚫 <b>Labour list se hataya</b>: ${esc(l.name)} (purana hisab safe hai)` : `↩️ <b>Labour wapis laya gaya</b>: ${esc(l.name)}`;
}

/** Roz raat ki summary */
export function dailyMsg(labours, entries, expenses, xcats, date) {
  const sorted = [...labours].sort((a, b) => num(a.o) - num(b.o) || String(a.name).localeCompare(String(b.name)));
  const today = entries.filter((e) => e.d === date);
  const tot = { t: 0, r: 0, p: 0, bane: 0, m: 0 };
  const lines = [`📊 <b>Aaj ka hisab</b> · ${dayName(date)}, ${fmtDate(date)}`, ''];
  const missing = [];
  let allC = 0;
  let allM = 0;
  for (const l of sorted) {
    const e = today.find((x) => x.l === l.id);
    const bal = balanceAt(l, entries, date);
    if (!l.archived || e || bal.c || bal.m) { allC += bal.c; allM = money(allM + bal.m); }
    if (l.archived && !e) continue;
    if (!e) { missing.push(esc(l.name)); continue; }
    const bane = money(num(e.p) * num(e.k));
    tot.t += num(e.t); tot.r += num(e.r); tot.p += num(e.p);
    tot.bane = money(tot.bane + bane); tot.m = money(tot.m + num(e.m));
    lines.push(`👷 <b>${esc(l.name)}</b>: le ${num(e.t)}, wapis ${num(e.r)}, lage ${num(e.p)}, mila ${rs(e.m)} → baaki ${bal.c} cooler, ${rs(bal.m)}`);
  }
  if (!today.length) lines.push('Aaj koi entry nahi hui.');
  lines.push('', `<b>Din ka total:</b> le gaye ${tot.t}, wapis ${tot.r}, lage ${tot.p}`, `💰 Paisa bane ${rs(tot.bane)} · Mila <b>${rs(tot.m)}</b>`);
  const xs = expenses.filter((x) => x.d === date);
  if (xs.length) {
    const xt = xs.reduce((s, x) => money(s + num(x.a)), 0);
    lines.push(`🧾 Aaj ka kharcha: <b>${rs(xt)}</b> (${xs.map((x) => `${catLabel(x.c, xcats)} ${rs(x.a)}`).join(', ')})`);
  }
  lines.push(`📌 Sab ka kul baaki: <b>${allC} cooler</b> · <b>${rs(allM)}</b>`);
  if (missing.length) lines.push(`⚠️ Entry baaki: ${missing.join(', ')}`);
  return lines.join('\n');
}

/** Telegram 4096 akshar se lamba message tod do */
export function chunks(text, max = 3900) {
  const out = [];
  let cur = '';
  for (const l of text.split('\n')) {
    if ((cur + '\n' + l).length > max && cur) { out.push(cur); cur = l; } else cur = cur ? `${cur}\n${l}` : l;
  }
  if (cur) out.push(cur);
  return out;
}

// ---------------- Telegram Bot API ----------------
export async function tgCall(token, method, body, { fetchImpl = fetch, base = 'https://api.telegram.org' } = {}) {
  if (!token) throw new Error('Telegram bot ka token nahi hai.');
  const res = await fetchImpl(`${base}/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    const err = new Error(`Telegram ${res.status}: ${data.description || 'error'}`);
    // Group "supergroup" ban jaye to uska naya id aata hai
    if (data.parameters?.migrate_to_chat_id) err.migrateTo = String(data.parameters.migrate_to_chat_id);
    throw err;
  }
  return data.result;
}

/** Group me bhejo. Group ka id badal gaya ho (supergroup) to naya id lauta kar dobara bhejo. */
export async function sendTg(cfg, text, opts, onMigrate) {
  if (!cfg.chatId) throw new Error('Telegram group nahi juda (Settings me "Group dhoondho" dabayein).');
  let chatId = cfg.chatId;
  for (const part of chunks(text)) {
    const body = (id) => ({ chat_id: id, text: part, parse_mode: 'HTML', disable_web_page_preview: true });
    try {
      // eslint-disable-next-line no-await-in-loop
      await tgCall(cfg.token, 'sendMessage', body(chatId), opts);
    } catch (err) {
      if (!err.migrateTo) throw err;
      chatId = err.migrateTo;
      // eslint-disable-next-line no-await-in-loop
      await onMigrate?.(chatId);
      // eslint-disable-next-line no-await-in-loop
      await tgCall(cfg.token, 'sendMessage', body(chatId), opts);
    }
  }
}

/** Bot jin groups me hai, unki list (getUpdates se) */
export function groupsFromUpdates(updates = []) {
  const map = new Map();
  for (const u of updates) {
    const chat = u.my_chat_member?.chat || u.message?.chat || u.channel_post?.chat || u.edited_message?.chat;
    if (chat && (chat.type === 'group' || chat.type === 'supergroup')) map.set(String(chat.id), { id: String(chat.id), title: chat.title || String(chat.id) });
  }
  return [...map.values()];
}
