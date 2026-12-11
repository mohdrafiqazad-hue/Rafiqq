// Firebase Cloud Functions (Google ke server par chalte hain; Blaze plan chahiye).
// Telegram group me apne aap message:
//   tgEntries  - nayi entry / malik ne entry badli / delete ki
//   tgKharcha  - naya kharcha / badla / delete
//   tgLabours  - naya labour / list se hataya / wapis laya
//   tgDaily    - roz raat ko din ka poora hisab (Settings me jo ghanta chuna)
//   tgAction   - Settings ke "Group dhoondho" aur "Test message" button
// Setting (token, group) private/telegram me rehti hai; use sirf malik aur ye server padh sakte hain.

import { onDocumentWritten, onDocumentCreated } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { setGlobalOptions, logger } from 'firebase-functions/v2';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import {
  dailyMsg, diffMap, entryAddedMsg, entryChangedMsg, entryRemovedMsg, expenseMsg, groupsFromUpdates,
  istNow, labourAddedMsg, labourArchivedMsg, sendTg, tgCall,
} from './hisab.js';

initializeApp();
// Database Mumbai (asia-south1) me hai, isliye functions bhi wahin
setGlobalOptions({ region: 'asia-south1', maxInstances: 3 });
const db = getFirestore();
const CFG = 'private/telegram';
const apiBase = () => process.env.TG_API_BASE || 'https://api.telegram.org';
// Backup import jaisi ek saath bahut saari cheezon par message nahi
const BULK = 8;

async function config() {
  return (await db.doc(CFG).get()).data() || {};
}

async function status(data) {
  await db.doc('private/tgStatus').set({ ...data, at: FieldValue.serverTimestamp() }, { merge: true });
}

async function send(cfg, text, what) {
  try {
    await sendTg(cfg, text, { base: apiBase() }, (newId) => db.doc(CFG).set({ chatId: newId }, { merge: true }));
    await status({ ok: true, error: '', last: what });
  } catch (err) {
    logger.error('Telegram fail', err);
    await status({ ok: false, error: String(err?.message || err).slice(0, 300), last: what });
  }
}

const active = (cfg) => cfg.enabled && cfg.token && cfg.chatId;

async function allEntries() {
  const snap = await db.collection('biz/main/months').get();
  return snap.docs.flatMap((d) => Object.values(d.data().e || {}));
}
async function labourDoc(id) {
  const s = await db.doc(`biz/main/labours/${id}`).get();
  return { id, ...(s.data() || { name: id }) };
}

export const tgEntries = onDocumentWritten('biz/main/months/{ym}', async (event) => {
  const cfg = await config();
  if (!active(cfg) || cfg.entries === false) return;
  const d = diffMap(event.data?.before?.data()?.e, event.data?.after?.data()?.e);
  if (!d.count || d.count > BULK) return;
  const entries = await allEntries();
  for (const e of d.added) {
    const l = await labourDoc(e.l);
    await send(cfg, entryAddedMsg(l, entries, e), `${l.name} · ${e.d}`);
  }
  for (const { before, after } of d.changed) {
    const l = await labourDoc(after.l);
    await send(cfg, entryChangedMsg(l, entries, before, after), `${l.name} · ${after.d}`);
  }
  for (const e of d.removed) {
    const l = await labourDoc(e.l);
    await send(cfg, entryRemovedMsg(l, entries, e), `${l.name} · ${e.d}`);
  }
});

export const tgKharcha = onDocumentWritten('biz/main/xmonths/{ym}', async (event) => {
  const cfg = await config();
  if (!active(cfg) || cfg.kharcha === false) return;
  const d = diffMap(event.data?.before?.data()?.x, event.data?.after?.data()?.x);
  if (!d.count || d.count > BULK) return;
  const xcats = (await db.doc('biz/main/meta/settings').get()).data()?.xcats || [];
  for (const x of d.added) await send(cfg, expenseMsg('added', x, xcats), `Kharcha · ${x.d}`);
  for (const { before, after } of d.changed) await send(cfg, expenseMsg('changed', after, xcats, before), `Kharcha · ${after.d}`);
  for (const x of d.removed) await send(cfg, expenseMsg('removed', x, xcats), `Kharcha · ${x.d}`);
});

export const tgLabours = onDocumentWritten('biz/main/labours/{id}', async (event) => {
  const cfg = await config();
  if (!active(cfg) || cfg.labours === false) return;
  const before = event.data?.before?.data();
  const after = event.data?.after?.data();
  if (!after) return;
  const l = { id: event.params.id, ...after };
  if (!before) await send(cfg, labourAddedMsg(l), `Labour · ${l.name}`);
  else if (!!before.archived !== !!after.archived) await send(cfg, labourArchivedMsg(l, !!after.archived), `Labour · ${l.name}`);
});

// Har ghante ke :59 par chalta hai; jo ghanta Settings me chuna hai (default raat 11 -> 11:59 PM)
// usi par din ka poora hisab bhejta hai (din me ek baar)
export const tgDaily = onSchedule({ schedule: '59 * * * *', timeZone: 'Asia/Kolkata' }, async () => {
  const cfg = await config();
  if (!active(cfg) || cfg.daily === false) return;
  const { date, hour } = istNow();
  if (hour !== Number(cfg.dailyHour ?? 23) || cfg.lastDaily === date) return;
  await db.doc(CFG).set({ lastDaily: date }, { merge: true });
  const [labs, entries, xm, settings] = await Promise.all([
    db.collection('biz/main/labours').get(),
    allEntries(),
    db.collection('biz/main/xmonths').get(),
    db.doc('biz/main/meta/settings').get(),
  ]);
  const labours = labs.docs.map((d) => ({ id: d.id, ...d.data() }));
  const expenses = xm.docs.flatMap((d) => Object.values(d.data().x || {}));
  await send(cfg, dailyMsg(labours, entries, expenses, settings.data()?.xcats || [], date), `Roz ka hisab · ${date}`);
});

// Settings ke buttons: { type: 'find' } group dhoondho, { type: 'test' } test message
export const tgAction = onDocumentCreated('private/telegram/actions/{id}', async (event) => {
  const ref = event.data.ref;
  const { type } = event.data.data() || {};
  const cfg = await config();
  try {
    if (type === 'find') {
      const me = await tgCall(cfg.token, 'getMe', {}, { base: apiBase() });
      const updates = await tgCall(cfg.token, 'getUpdates', { allowed_updates: ['message', 'my_chat_member', 'channel_post'] }, { base: apiBase() });
      await ref.set({ ok: true, bot: me.username || '', chats: groupsFromUpdates(updates), doneAt: FieldValue.serverTimestamp() }, { merge: true });
    } else {
      await sendTg(cfg, '✅ <b>Madhur Ganga Minerals</b>\nTelegram group jud gaya. Ab har nayi entry, kharcha aur roz ka hisab yahan apne aap aayega.', { base: apiBase() },
        (newId) => db.doc(CFG).set({ chatId: newId }, { merge: true }));
      await ref.set({ ok: true, doneAt: FieldValue.serverTimestamp() }, { merge: true });
      await status({ ok: true, error: '', last: 'Test message' });
    }
  } catch (err) {
    await ref.set({ ok: false, error: String(err?.message || err).slice(0, 300), doneAt: FieldValue.serverTimestamp() }, { merge: true });
  }
});
