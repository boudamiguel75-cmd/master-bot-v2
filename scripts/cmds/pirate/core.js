"use strict";

/* Pirate — module « core » (voir pirate.js) */


/* ─────────────────────────── 1. UTILITAIRES ─────────────────────────── */
const CMD = "pirate";
const MAX_LEVEL = 60;
const FIGHT_IDLE_MS = 5 * 60 * 1000;
const RESCUE_WINDOW_MS = 90 * 1000;
/* Passerelle entre modules (évite les dépendances circulaires) */
const HOOKS = {};

const rand = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
const rf = (a, b) => Math.random() * (b - a) + a;
const chance = (p) => Math.random() * 100 < p;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt = (n) => String(Math.floor(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const now = () => Date.now();
const todayStr = () => new Date().toISOString().slice(0, 10);
const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const shuffle = (arr) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(0, i);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
function weighted(list) {
  const total = list.reduce((s, x) => s + x.w, 0);
  let r = Math.random() * total;
  for (const x of list) {
    r -= x.w;
    if (r <= 0) return x;
  }
  return list[list.length - 1];
}

/* Texte en gras « mathématique » pour les titres */
function bold(str) {
  return String(str).replace(/[A-Za-z0-9]/g, (c) => {
    const code = c.charCodeAt(0);
    if (code >= 65 && code <= 90) return String.fromCodePoint(0x1d5d4 + code - 65);
    if (code >= 97 && code <= 122) return String.fromCodePoint(0x1d5ee + code - 97);
    return String.fromCodePoint(0x1d7ec + code - 48);
  });
}

/* Verrous par joueur (évite les doubles actions simultanées) */
const LOCKS = new Map();
async function withLock(uids, fn) {
  const ids = [...new Set([].concat(uids).map(String))].sort();
  const run = async (i) => {
    if (i >= ids.length) return fn();
    const id = ids[i];
    const prev = LOCKS.get(id) || Promise.resolve();
    let release;
    const gate = new Promise((r) => (release = r));
    const chain = prev.then(() => gate);
    LOCKS.set(id, chain);
    await prev;
    try {
      return await run(i + 1);
    } finally {
      release();
      if (LOCKS.get(id) === chain) LOCKS.delete(id);
    }
  };
  return run(0);
}

/* ─────────────────────────── 2. INTERFACE ─────────────────────────── */
const SEP = "━━━━━━━━━━━━━━━━━━━━";
const NUMS = ["0️⃣", "1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟"];
const numE = (n) => (n >= 0 && n <= 10 ? NUMS[n] : `【${n}】`);

function head(emoji, title) {
  return `┏━━━━━━━━━━━━━━━━━━━━┓\n  ${emoji} ${bold(title)}\n┗━━━━━━━━━━━━━━━━━━━━┛`;
}
function section(title) {
  return `━━━ ${title} ━━━`;
}
function sysWin(lines) {
  const body = (Array.isArray(lines) ? lines : [lines]).map((l) => `│ ${l}`).join("\n");
  return `╭────『 ${bold("SYSTÈME")} 』────╮\n${body}\n╰────────────────────╯`;
}
function bar(cur, max, len = 10, kind = "hp") {
  const ratio = max > 0 ? clamp(cur / max, 0, 1) : 0;
  let f = Math.round(ratio * len);
  if (cur > 0) f = Math.max(1, f);
  let on = "🟩";
  if (kind === "hp") on = ratio > 0.5 ? "🟩" : ratio > 0.25 ? "🟨" : "🟥";
  else if (kind === "mp") on = "🟦";
  else if (kind === "xp") on = "🟪";
  else if (kind === "en") on = "🟧";
  else if (kind === "sea") on = "🟦";
  else if (kind === "gold") on = "🟨";
  else if (kind === "boss") on = "🟥";
  return on.repeat(f) + "⬛".repeat(Math.max(0, len - f));
}
const pct = (cur, max) => (max > 0 ? Math.round((clamp(cur / max, 0, 1)) * 100) : 0);
function line(label, cur, max, kind, len = 10) {
  return `${label} ${bar(cur, max, len, kind)} ${fmt(cur)}/${fmt(max)} (${pct(cur, max)}%)`;
}

/* ─────────────────────────── 3. ENVOI DE MESSAGES ─────────────────────────── */
let API = null;
function setApi(a) {
  API = a;
}

function sendReply(message, text) {
  return new Promise((resolve) => {
    try {
      message.reply(text, (err, info) => resolve(err ? null : info));
    } catch (e) {
      resolve(null);
    }
  });
}
function sendThread(threadID, text) {
  return new Promise((resolve) => {
    if (!API) return resolve(null);
    try {
      API.sendMessage(text, threadID, (err, info) => resolve(err ? null : info));
    } catch (e) {
      resolve(null);
    }
  });
}
function reg(info, data) {
  if (info && info.messageID && global.GoatBot && global.GoatBot.onReply) {
    global.GoatBot.onReply.set(info.messageID, { commandName: CMD, messageID: info.messageID, ...data });
  }
}
/* env : contexte d'envoi (réponse directe ou message dans le fil via timer) */
function makeEnv(message, event, usersData) {
  const env = {
    uid: String(event.senderID),
    threadID: event.threadID,
    usersData,
    message,
    say: async (text, data) => {
      const info = message ? await sendReply(message, text) : await sendThread(event.threadID, text);
      if (data) reg(info, data);
      return info;
    },
    post: async (text, data) => {
      const info = await sendThread(event.threadID, text);
      if (data) reg(info, data);
      return info;
    },
  };
  return env;
}
function timerEnv(threadID, usersData, uid) {
  return {
    uid: String(uid),
    threadID,
    usersData,
    message: null,
    say: async (text, data) => {
      const info = await sendThread(threadID, text);
      if (data) reg(info, data);
      return info;
    },
    post: async (text, data) => {
      const info = await sendThread(threadID, text);
      if (data) reg(info, data);
      return info;
    },
  };
}

module.exports = {
  CMD,
  MAX_LEVEL,
  FIGHT_IDLE_MS,
  RESCUE_WINDOW_MS,
  HOOKS,
  rand,
  rf,
  chance,
  pick,
  clamp,
  fmt,
  now,
  todayStr,
  norm,
  shuffle,
  weighted,
  bold,
  LOCKS,
  withLock,
  SEP,
  NUMS,
  numE,
  head,
  section,
  sysWin,
  bar,
  pct,
  line,
  setApi,
  sendReply,
  sendThread,
  reg,
  makeEnv,
  timerEnv,
};
