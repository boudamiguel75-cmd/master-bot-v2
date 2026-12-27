"use strict";

/* ═══════════════════════════════════════════════════════════════════════════
   🕵️  ENQUÊTE — Jeu de meurtre mystérieux pour GoatBot V2 (Messenger)
   Une affaire générée à chaque partie : suspects, alibis, indices, autopsie,
   laboratoire, confrontations et accusation finale. Solo ou en groupe.
   Auteur : Master Charbel
   Utilisation : enquete aide
   ═══════════════════════════════════════════════════════════════════════════ */

const { norm, withLock, sysWin, setApi, makeEnv, setSaveConfig, cmdBackup, cmdRestore, restoreReply, cmdBackupAll, cmdRestoreAll, autoBackup, tryAutoRestore } = require("./enquete/core");
const { MOTIVES } = require("./enquete/data");
const { caseKey, loadCase, loc, theme, suspectsText, locationsText, notebookText } = require("./enquete/state");
const { noCaseText, isNum, footer, diffMenu, cmdNew, diffReply, cmdDaily, cmdHub, hubReply, cmdSearch, cmdInterrogate, cmdAutopsy, labList, cmdAnalyze, confrontList, cmdConfront, cmdHint, accuseList, weaponMenu, accuseReply, resolveAccusation, giveUp, cmdProfile, cmdRanking, cmdMark, helpText, cmdAchievements } = require("./enquete/actions");

/* ─────────────────────────── 21. ROUTEUR DE COMMANDES ─────────────────────────── */
setSaveConfig({ tag: "ENQUETE", label: "Détective", cmd: "enquete", keys: ["enquete_profile", "enquete_case"] });

const ALIASES = {
  sauvegarde: "sauvegarde", sauvegarder: "sauvegarde", backup: "sauvegarde", export: "sauvegarde",
  restaurer: "restaurer", restore: "restaurer", import: "restaurer",
  sauvegardertout: "sauvegardertout", backupall: "sauvegardertout", restaurertout: "restaurertout", restoreall: "restaurertout",
  aide: "aide", help: "aide", h: "aide",
  nouvelle: "nouvelle", new: "nouvelle", nouveau: "nouvelle", start: "nouvelle", affaire: "nouvelle",
  qg: "hub", menu: "hub", hub: "hub", reprendre: "hub",
  fouiller: "fouiller", fouille: "fouiller", examiner: "fouiller", chercher: "fouiller", search: "fouiller",
  lieux: "lieux", lieu: "lieux", carte: "lieux",
  interroger: "interroger", interrogatoire: "interroger", questionner: "interroger", parler: "interroger",
  suspects: "suspects", suspect: "suspects", liste: "suspects",
  autopsie: "autopsie", legiste: "autopsie",
  labo: "labo", laboratoire: "labo", analyser: "labo", analyse: "labo",
  confronter: "confronter", confrontation: "confronter", confront: "confronter",
  carnet: "carnet", notes: "carnet", dossier: "carnet",
  indice: "indice", hint: "indice",
  accuser: "accuser", accusation: "accuser", accuse: "accuser",
  abandonner: "abandonner", solution: "abandonner", quitter: "abandonner",
  exclure: "exclure", innocenter: "exclure", suspecter: "suspecter", marquer: "suspecter", demarquer: "demarquer",
  profil: "profil", rang: "profil", stats: "profil", moi: "profil",
  classement: "classement", top: "classement", rank: "classement",
  defi: "defi", quotidien: "defi", daily: "defi", jour: "defi",
  succes: "succes", achievements: "succes", trophees: "succes",
};

async function withCase(env, fn) {
  return withLock(caseKey(env), async () => {
    const c = await loadCase(env);
    if (!c) return env.say(noCaseText());
    return fn(c);
  });
}
function idxArg(a) {
  const n = parseInt(a, 10);
  return Number.isFinite(n) ? n - 1 : -1;
}
function findLoc(c, q) {
  const t = norm(q);
  if (/^\d+$/.test(t)) return parseInt(t, 10) - 1;
  return theme(c).locs.findIndex((l) => norm(l[2]).includes(t) || l[0] === t);
}
function findSuspect(c, q) {
  const t = norm(q);
  if (/^\d+$/.test(t)) return parseInt(t, 10) - 1;
  return c.suspects.findIndex((s) => norm(s.name).includes(t) && t.length >= 3);
}

async function onStartImpl({ message, event, args, role, usersData, threadsData, api }) {
  setApi(api);
  const env = makeEnv(message, event, usersData, threadsData);
  const sub = ALIASES[norm(args[0] || "")] || (args[0] ? "?" : "");
  const rest = args.slice(1);
  if (sub === "aide") return env.say(helpText());
  autoBackup(usersData);
  if (sub === "sauvegarde") return cmdBackup(env);
  if (sub === "restaurer") return withLock(env.uid, async () => cmdRestore(env, rest, role));
  if (sub === "sauvegardertout") return cmdBackupAll(env, role);
  if (sub === "restaurertout") return cmdRestoreAll(env, role, rest);
  await tryAutoRestore(env);
  if (sub === "profil") return cmdProfile(env);
  if (sub === "classement") return cmdRanking(env);
  if (sub === "succes") return cmdAchievements(env);
  if (sub === "defi") return withLock(caseKey(env), async () => cmdDaily(env));
  if (sub === "nouvelle") return withLock(caseKey(env), async () => cmdNew(env, rest));
  if (sub === "") {
    return withLock(caseKey(env), async () => {
      const c = await loadCase(env);
      if (!c) return env.say(diffMenu(), { type: "diff" });
      return cmdHub(env, c);
    });
  }
  if (sub === "?") return env.say("❓ Commande inconnue. Tape `enquete aide`.");
  return withCase(env, async (c) => {
    switch (sub) {
      case "hub": return cmdHub(env, c);
      case "fouiller": {
        if (!rest.length) return env.say(locationsText(c, true), { type: "loc" });
        return cmdSearch(env, c, findLoc(c, rest.join(" ")));
      }
      case "lieux": return env.say(locationsText(c, true), { type: "loc" });
      case "interroger": {
        if (!rest.length) return env.say(suspectsText(c, true), { type: "sus" });
        const si = findSuspect(c, rest[0]);
        const ti = rest[1] ? idxArg(rest[1]) : null;
        return cmdInterrogate(env, c, si, ti);
      }
      case "suspects": return env.say(suspectsText(c, true), { type: "sus" });
      case "autopsie": return cmdAutopsy(env, c);
      case "labo": return rest.length ? cmdAnalyze(env, c, idxArg(rest[0])) : labList(env, c);
      case "confronter": return rest.length ? cmdConfront(env, c, idxArg(rest[0])) : confrontList(env, c);
      case "carnet": return env.say(notebookText(c) + "\n\n" + footer(c));
      case "indice": return cmdHint(env, c);
      case "accuser": {
        if (!rest.length) return accuseList(env, c);
        const s = c.suspects[findSuspect(c, rest[0])];
        if (!s) return env.say("❓ Suspect inconnu. Tape `enquete suspects`.");
        if (c.attempts <= 0) return env.say("🎯 Plus aucune accusation possible.");
        if (rest.length === 1) return env.say(weaponMenu(c, s), { type: "acc2", sid: s.id });
        const wi = idxArg(rest[1]);
        const w = wi >= 0 ? theme(c).weapons[wi] : null;
        const mk = rest[2] ? Object.keys(MOTIVES)[idxArg(rest[2])] : null;
        return resolveAccusation(env, c, s, w ? w[0] : null, mk || null);
      }
      case "abandonner": return env.say(sysWin(["🏳️ Abandonner l'enquête ?", "La solution sera révélée et l'affaire classée."]) + "\n↩️ Réponds `confirmer` pour valider.", { type: "giveup" });
      case "exclure": return cmdMark(env, c, "exclu", findSuspect(c, rest[0] || ""));
      case "suspecter": return cmdMark(env, c, "suspect", findSuspect(c, rest[0] || ""));
      case "demarquer": return cmdMark(env, c, "clear", findSuspect(c, rest[0] || ""));
      default: return env.say("❓ Commande inconnue. Tape `enquete aide`.");
    }
  });
}

async function onReplyImpl({ message, event, Reply, usersData, threadsData, api }) {
  setApi(api);
  const env = makeEnv(message, event, usersData, threadsData);
  const body = event.body || "";
  const t = norm(body);
  if (Reply.type === "restore") return restoreReply(env, Reply, body);
  if (Reply.type === "diff") return diffReply(env, body);
  return withCase(env, async (c) => {
    const n = parseInt(t, 10);
    switch (Reply.type) {
      case "hub": return hubReply(env, c, n);
      case "loc": return isNum(t) ? cmdSearch(env, c, n - 1) : env.say("❓ Réponds avec le numéro du lieu.", { type: "loc" });
      case "sus": return isNum(t) ? cmdInterrogate(env, c, n - 1, null) : env.say("❓ Réponds avec le numéro du suspect.", { type: "sus" });
      case "topic": {
        if (!isNum(t)) return env.say("❓ Réponds avec le numéro du sujet.", { type: "topic", sid: Reply.sid });
        return cmdInterrogate(env, c, c.suspects.findIndex((s) => s.id === Reply.sid), n - 1);
      }
      case "lab": return isNum(t) ? cmdAnalyze(env, c, n - 1) : env.say("❓ Réponds avec le numéro de l'indice.", { type: "lab" });
      case "conf": return isNum(t) ? cmdConfront(env, c, n - 1) : env.say("❓ Réponds avec le numéro du suspect.", { type: "conf" });
      case "acc1": case "acc2": case "acc3": return accuseReply(env, c, Reply, body);
      case "giveup": return t === "confirmer" ? giveUp(env, c) : env.say("🏳️ Abandon annulé : l'enquête continue !");
      default:
    }
  });
}

/* ─────────────────────────── 22. EXPORT GOATBOT V2 ─────────────────────────── */
module.exports = {
  config: {
    name: "enquete",
    aliases: ["enquête", "detective", "meurtre", "cluedo"],
    version: "1.0.0",
    author: "Master Charbel",
    countDown: 2,
    role: 0,
    description: {
      fr: "Jeu d'enquête : une affaire générée à chaque partie, suspects, indices, alibis et accusation finale (solo ou en groupe)",
      en: "Murder mystery game: a new case each time, suspects, clues, alibis and final accusation (solo or group)",
    },
    category: "game",
    guide: {
      fr: "{pn} : ouvrir le QG / nouvelle affaire\n{pn} nouvelle [facile|normal|difficile]\n{pn} aide : toutes les commandes\n{pn} fouiller | interroger | autopsie | carnet | accuser",
      en: "{pn} : start a case\n{pn} aide : all commands",
    },
  },
  onStart: onStartImpl,
  onReply: onReplyImpl,
};
