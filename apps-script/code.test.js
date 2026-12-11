// Apps Script (Code.gs) ko nakli Google tools ke saath chala kar test
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { dailyMsg as serverDaily } from '../functions/hisab.js';

const code = fs.readFileSync(path.resolve('apps-script/Code.gs'), 'utf8');

// Firestore REST jaisa typed JSON banana
const fsv = (v) => {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(fsv) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fsv(x)])) } };
};
const doc = (name, obj) => ({ name: `projects/p/databases/(default)/documents/${name}`, fields: fsv(obj).mapValue.fields });

function makeEnv(db, now) {
  const sent = { tg: [], mail: [] };
  const props = {};
  const ctx = {
    console,
    Date: class extends Date { static now() { return now; } },
    UrlFetchApp: {
      fetch(url, opts = {}) {
        if (url.startsWith('https://api.telegram.org/')) {
          sent.tg.push({ url, body: JSON.parse(opts.payload) });
          return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: true }) };
        }
        const p = url.split('/documents/')[1].split('?')[0];
        const coll = Object.keys(db).filter((k) => k.startsWith(`${p}/`) && !k.slice(p.length + 1).includes('/'));
        if (db[p]) return { getResponseCode: () => 200, getContentText: () => JSON.stringify(doc(p, db[p])) };
        if (coll.length) return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ documents: coll.map((k) => doc(k, db[k])) }) };
        return { getResponseCode: () => 404, getContentText: () => '{}' };
      },
    },
    ScriptApp: { getOAuthToken: () => 'TOKEN', getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => {} }) }) }), deleteTrigger: () => {} },
    MailApp: { sendEmail: (m) => sent.mail.push(m) },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'malik@example.com' }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    Logger: { log: () => {} },
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return { ctx, sent, props };
}

const labours = [
  { id: 'A', name: 'Naseem', o: 0, ob: { d: '2026-10-31', c: 5, m: 200 } },
  { id: 'B', name: 'Rehman <bhai>', o: 1 },
  { id: 'C', name: 'Mohan', o: 2 },
];
const entries = [
  { l: 'A', d: '2026-11-01', t: 20, r: 5, p: 12, m: 100, k: 10 },
  { l: 'A', d: '2026-11-02', t: 10, r: 12, p: 8, m: 150, k: 12 },
  { l: 'B', d: '2026-11-02', t: 30, r: 0, p: 20, m: 100, k: 10 },
];
const expenses = [{ id: 'x1', d: '2026-11-02', c: 'diesel', a: 1500 }, { id: 'x2', d: '2026-11-02', c: 'c_b', a: 125000 }];
const xcats = [{ id: 'c_b', name: 'Bottle' }];

const db = {
  'biz/main/labours/A': labours[0],
  'biz/main/labours/B': labours[1],
  'biz/main/labours/C': labours[2],
  'biz/main/months/2026-11': { e: Object.fromEntries(entries.map((e) => [`${e.l}_${e.d}`, e])) },
  'biz/main/xmonths/2026-11': { x: { x1: expenses[0], x2: expenses[1] } },
  'biz/main/meta/settings': { rate: 10, xcats },
  'private/telegram': { token: 'BOT', chatId: '-100', enabled: true, daily: true, dailyHour: 23 },
};
// 2 Nov 2026, India time 23:50 (UTC 18:20)
const NIGHT = Date.UTC(2026, 10, 2, 18, 20);

describe('Apps Script', () => {
  it('message server wale jaisa hi', () => {
    const { ctx } = makeEnv(db, NIGHT);
    expect(ctx.dailyMsg(labours, entries, expenses, xcats, '2026-11-02')).toBe(serverDaily(labours, entries, expenses, xcats, '2026-11-02'));
  });
  it('rupaye Indian tarah se', () => {
    const { ctx } = makeEnv(db, NIGHT);
    expect(ctx.rs(125000)).toBe('₹1,25,000');
    expect(ctx.rs(-50.5)).toBe('-₹50.5');
    expect(ctx.rs(999)).toBe('₹999');
  });
  it('Firebase padh kar Telegram + email (11:44 ke baad, din me ek baar)', () => {
    const env = makeEnv(db, NIGHT);
    env.ctx.tick();
    expect(env.sent.tg).toHaveLength(1);
    expect(env.sent.tg[0].url).toContain('/botBOT/sendMessage');
    expect(env.sent.tg[0].body.chat_id).toBe('-100');
    expect(env.sent.tg[0].body.text).toContain('Aaj ka hisab</b> · Somvar, 2 Nov 2026');
    expect(env.sent.tg[0].body.text).toContain('Entry baaki: Mohan');
    expect(env.sent.mail).toHaveLength(1);
    expect(env.sent.mail[0].to).toBe('malik@example.com');
    expect(env.sent.mail[0].subject).toBe('Madhur Ganga Minerals - Aaj ka hisab 2 Nov 2026');
    env.ctx.tick(); // dobara nahi
    expect(env.sent.tg).toHaveLength(1);
  });
  it('galat time par kuch nahi', () => {
    const env = makeEnv(db, Date.UTC(2026, 10, 2, 17, 0)); // 22:30 IST
    env.ctx.tick();
    expect(env.sent.tg).toHaveLength(0);
    const env2 = makeEnv(db, Date.UTC(2026, 10, 2, 18, 0)); // 23:30 IST (abhi :44 nahi)
    env2.ctx.tick();
    expect(env2.sent.tg).toHaveLength(0);
  });
  it('App me "Roz ka hisab" band ho to Telegram nahi, email phir bhi', () => {
    const env = makeEnv({ ...db, 'private/telegram': { ...db['private/telegram'], daily: false } }, NIGHT);
    env.ctx.tick();
    expect(env.sent.tg).toHaveLength(0);
    expect(env.sent.mail).toHaveLength(1);
  });
});
