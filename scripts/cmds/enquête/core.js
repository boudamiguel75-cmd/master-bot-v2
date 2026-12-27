"use strict";

/* Enquête — module « core » (voir enquete.js) */


/* ─────────────────────────── 1. UTILITAIRES ─────────────────────────── */
const CMD = "enquete";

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
function makeEnv(message, event, usersData, threadsData) {
  const env = {
    uid: String(event.senderID),
    threadID: event.threadID,
    isGroup: !!event.isGroup || (event.participantIDs ? event.participantIDs.length > 2 : false),
    usersData,
    threadsData,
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


/* ─────────────────────────── SAUVEGARDE & RESTAURATION ─────────────────────────── */
/* La progression est stockée dans la base de Goat-Bot (usersData). Pour qu'elle survive à un
   redéploiement même si le disque du serveur est effacé :
   • chaque joueur peut exporter un code de secours personnel (sauvegarde / restaurer) ;
   • un admin peut exporter toutes les progressions dans un fichier à versionner sur GitHub ;
   • une sauvegarde automatique est écrite toutes les heures, et la progression d'un joueur
     est retrouvée toute seule dans ces fichiers s'il n'a plus de données. */
const zlib = require("zlib");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

let SAVE = { tag: "GAME", label: "Joueur", cmd: "jeu", keys: [] };
function setSaveConfig(cfg) {
  SAVE = Object.assign({}, SAVE, cfg);
}
function saveSecret() {
  const cfg = global.GoatBot && global.GoatBot.config;
  return process.env.GAME_SAVE_SECRET || (cfg && cfg.gameSaveSecret) || "changez-ce-secret-dans-config-json";
}
const signCode = (body) => crypto.createHmac("sha256", saveSecret()).update(`${SAVE.tag}.${body}`).digest("base64url").slice(0, 24);
function packSave(obj) {
  const body = zlib.deflateSync(Buffer.from(JSON.stringify(obj), "utf8")).toString("base64url");
  return `${SAVE.tag}.${body}.${signCode(body)}`;
}
function unpackSave(code) {
  const parts = String(code || "").replace(/\s+/g, "").split(".");
  if (parts.length !== 3 || parts[0] !== SAVE.tag || parts[2] !== signCode(parts[1])) return null;
  try {
    return JSON.parse(zlib.inflateSync(Buffer.from(parts[1], "base64url")).toString("utf8"));
  } catch (e) {
    return null;
  }
}
async function readSnap(usersData, uid) {
  const d = (await usersData.get(uid, "data")) || {};
  const snap = {};
  for (const k of SAVE.keys) if (d[k] !== undefined && d[k] !== null) snap[k] = d[k];
  return snap;
}
async function writeSnap(usersData, uid, snap) {
  const d = (await usersData.get(uid, "data")) || {};
  for (const k of SAVE.keys) if (snap[k] !== undefined && snap[k] !== null) d[k] = snap[k];
  delete d[`noRestore_${SAVE.tag}`];
  await usersData.set(uid, d, "data");
}
const hasSnap = (snap) => Object.keys(snap).length > 0;
const backupDir = () => path.join(__dirname, "backup");
const backupFile = () => path.join(backupDir(), `${SAVE.tag.toLowerCase()}.json`);
const autoFile = () => path.join(backupDir(), `${SAVE.tag.toLowerCase()}.auto.json`);
const fmtDate = (t) => new Date(t).toLocaleString("fr-FR");

/* Code de secours personnel */
async function cmdBackup(env) {
  const snap = await readSnap(env.usersData, env.uid);
  if (!hasSnap(snap)) return env.say(`💾 Tu n'as encore aucune progression à sauvegarder. Lance d'abord le jeu avec \`${SAVE.cmd}\`.`);
  const code = packSave({ v: 1, uid: env.uid, savedAt: now(), data: snap });
  await env.say([
    head("💾", "SAUVEGARDE"),
    "Voici ton code de secours dans le message suivant. Copie-le et garde-le en lieu sûr (notes, messages enregistrés...).",
    "",
    `♻️ Pour retrouver ta progression : \`${SAVE.cmd} restaurer <code>\``,
    "⚠️ Ne le partage à personne : il contient toute ta progression et ne marche que sur ton compte.",
    `📅 Sauvegarde du ${fmtDate(now())}`,
  ].join("\n"));
  return env.say(code);
}
async function cmdRestore(env, args, role) {
  const code = args.join("");
  if (!code) return env.say(`♻️ Usage : \`${SAVE.cmd} restaurer <code>\` (le code obtenu avec \`${SAVE.cmd} sauvegarde\`).`);
  const pack = unpackSave(code);
  if (!pack || !pack.data) return env.say("❌ Code invalide ou modifié. Vérifie que tu l'as copié en entier.");
  const target = String(pack.uid);
  if (target !== env.uid && !(role >= 2)) return env.say("🔒 Ce code appartient à un autre compte. (Un admin du bot peut le restaurer pour toi.)");
  const cur = await readSnap(env.usersData, target);
  if (!hasSnap(cur)) {
    await writeSnap(env.usersData, target, pack.data);
    return env.say(sysWin(["♻️ Progression restaurée !", `Sauvegarde du ${fmtDate(pack.savedAt)}`, `Tape \`${SAVE.cmd}\` pour reprendre.`]));
  }
  return env.say(sysWin(["⚠️ Une progression existe déjà.", `La restauration (sauvegarde du ${fmtDate(pack.savedAt)}) la remplacera complètement.`]) + "\n↩️ Réponds `confirmer` pour valider.", { type: "restore", author: env.uid, code });
}
async function restoreReply(env, Reply, body) {
  if (String(env.uid) !== String(Reply.author)) return;
  if (norm(body) !== "confirmer") return env.say("♻️ Restauration annulée.");
  const pack = unpackSave(Reply.code);
  if (!pack) return env.say("❌ Code invalide.");
  await writeSnap(env.usersData, String(pack.uid), pack.data);
  return env.say(sysWin(["♻️ Progression restaurée !", `Tape \`${SAVE.cmd}\` pour reprendre.`]));
}

/* Sauvegarde globale (admins du bot) */
async function collectAll(usersData) {
  const all = await usersData.getAll();
  const players = {};
  for (const u of all) {
    const d = u.data || {};
    const snap = {};
    for (const k of SAVE.keys) if (d[k] !== undefined && d[k] !== null) snap[k] = d[k];
    if (hasSnap(snap)) players[String(u.userID)] = snap;
  }
  return players;
}
function readBackupFile(file) {
  try {
    const j = JSON.parse(fs.readFileSync(file, "utf8"));
    return j && j.tag === SAVE.tag && j.players ? j : null;
  } catch (e) {
    return null;
  }
}
function writeBackupFile(file, players) {
  fs.mkdirSync(backupDir(), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ tag: SAVE.tag, savedAt: now(), count: Object.keys(players).length, players }));
}
async function cmdBackupAll(env, role) {
  if (!(role >= 2)) return env.say("🔒 Réservé aux admins du bot.");
  const players = await collectAll(env.usersData);
  const n = Object.keys(players).length;
  if (!n) return env.say("💾 Aucune progression à sauvegarder pour le moment.");
  writeBackupFile(backupFile(), players);
  return env.say({
    body: [head("💾", "SAUVEGARDE GLOBALE"), `✅ ${n} joueur(s) sauvegardé(s).`, "", "📎 Fichier ci-joint. Pour survivre à un redéploiement :", `1️⃣ place-le dans \`scripts/cmds/${SAVE.cmd}/backup/${SAVE.tag.toLowerCase()}.json\` de ton dépôt GitHub`, "2️⃣ commit + push", "3️⃣ après le redéploiement, chaque joueur retrouve sa progression automatiquement (ou `restaurertout`)."].join("\n"),
    attachment: fs.createReadStream(backupFile()),
  });
}
async function cmdRestoreAll(env, role, args) {
  if (!(role >= 2)) return env.say("🔒 Réservé aux admins du bot.");
  const j = readBackupFile(backupFile()) || readBackupFile(autoFile());
  if (!j) return env.say(`📂 Aucun fichier de sauvegarde trouvé dans \`scripts/cmds/${SAVE.cmd}/backup/\`.`);
  const force = norm(args[0] || "") === "forcer";
  let restored = 0;
  let skipped = 0;
  for (const [uid, snap] of Object.entries(j.players)) {
    if (!force && hasSnap(await readSnap(env.usersData, uid))) { skipped++; continue; }
    await writeSnap(env.usersData, uid, snap);
    restored++;
  }
  return env.say(sysWin(["♻️ Restauration globale terminée", `Fichier du ${fmtDate(j.savedAt)}`, `✅ ${restored} restauré(s) • ⏭️ ${skipped} ignoré(s) (déjà en base${force ? "" : " ; `forcer` pour écraser"})`]));
}
/* Sauvegarde automatique horaire (jamais écrasée par une base vide) */
let lastAuto = 0;
function autoBackup(usersData) {
  if (now() - lastAuto < 3600 * 1000) return;
  lastAuto = now();
  collectAll(usersData).then((players) => {
    const n = Object.keys(players).length;
    const prev = readBackupFile(autoFile());
    if (!n || (prev && n < prev.count * 0.7)) return;
    writeBackupFile(autoFile(), players);
  }).catch(() => {});
}
/* Retrouve automatiquement la progression d'un joueur qui n'a plus de données */
async function tryAutoRestore(env) {
  const d = (await env.usersData.get(env.uid, "data")) || {};
  if (d[`noRestore_${SAVE.tag}`]) return false;
  if (hasSnap(await readSnap(env.usersData, env.uid))) return false;
  for (const file of [backupFile(), autoFile()]) {
    const j = readBackupFile(file);
    if (j && j.players[env.uid]) {
      await writeSnap(env.usersData, env.uid, j.players[env.uid]);
      await env.say(sysWin(["♻️ Ta progression a été retrouvée dans la sauvegarde du bot !", `Sauvegarde du ${fmtDate(j.savedAt)}`]));
      return true;
    }
  }
  return false;
}

module.exports = {
  setSaveConfig,
  cmdBackup,
  cmdRestore,
  restoreReply,
  cmdBackupAll,
  cmdRestoreAll,
  autoBackup,
  tryAutoRestore,
  CMD,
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
