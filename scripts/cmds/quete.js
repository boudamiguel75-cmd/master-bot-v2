"use strict";

/* ═══════════════════════════════════════════════════════════════════════════
   ⚔️  QUÊTE — RPG d'aventure pour GoatBot V2 (Messenger)
   Inspiré de Solo Leveling : Système, Rangs, Portails, Armée des Ombres
   ───────────────────────────────────────────────────────────────────────────
   • Villages, PNJ à rencontrer, missions, entraînement, quête quotidienne
   • Combats au tour par tour avec barres de vie, pouvoirs, statuts, bosses
   • Défaite possible : un autre joueur peut venir te SAUVER (réponds / sauver)
   • Portails (donjons), Portails Rouges, bandits, Extraction d'Ombres
   Utilisation : quete aide
   ═══════════════════════════════════════════════════════════════════════════ */

const { norm, withLock, sysWin, setApi, makeEnv } = require("./quete/core");
const { loadUser, saveUser, normalizeUser, regen } = require("./quete/player");
const { FIGHTS, cleanupFight, fightReply, rescueFlow } = require("./quete/combat");
const { helpText, classIntro, createPlayer, profileText, cmdStat, cmdVillage, cmdTalk, cmdQuests, cmdAccept, cmdTurnIn, cmdAbandon, cmdMap, cmdTravel, ensureDaily, dailyText, cmdTrain, inFightMsg, cmdHunt, cmdBandits, cmdGate, cmdBoss, contReply, choiceReply, cmdAdventure, shopText, cmdBuy, cmdSell, cmdBag, cmdUse, cmdEquip, cmdUnequip, cmdSkills, cmdLearn, cmdSlot, cmdRest, cmdForge, cmdTitles, cmdShadows, cmdRanking } = require("./quete/commands");

/* ─────────────────────────── 32. ROUTEUR DE COMMANDES ─────────────────────────── */
const ALIASES = {
  aide: "aide", help: "aide", menu: "aide", h: "aide",
  profil: "profil", p: "profil", statut: "profil", status: "profil", me: "profil",
  aventure: "aventure", adventure: "aventure", explorer: "aventure", explore: "aventure", go: "aventure",
  chasser: "chasser", chasse: "chasser", hunt: "chasser", combat: "chasser",
  bandits: "bandits", bandit: "bandits",
  portail: "portail", donjon: "portail", gate: "portail", portails: "portail",
  boss: "boss",
  village: "village", ville: "village", ici: "village",
  parler: "parler", talk: "parler", pnj: "parler",
  missions: "missions", mission: "missions", quetes: "missions", q: "missions",
  accepter: "accepter", accept: "accepter",
  rendre: "rendre", livrer: "rendre", terminer: "rendre",
  abandonner: "abandonner",
  carte: "carte", map: "carte", monde: "carte",
  voyager: "voyager", aller: "voyager", travel: "voyager",
  entrainer: "entrainer", entrainement: "entrainer", train: "entrainer", s: "entrainer",
  quotidien: "quotidien", daily: "quotidien", jour: "quotidien",
  boutique: "boutique", shop: "boutique", magasin: "boutique",
  acheter: "acheter", buy: "acheter",
  vendre: "vendre", sell: "vendre",
  sac: "sac", inventaire: "sac", inv: "sac", bag: "sac",
  utiliser: "utiliser", use: "utiliser",
  equiper: "equiper", equip: "equiper",
  retirer: "retirer", unequip: "retirer",
  pouvoirs: "pouvoirs", competences: "pouvoirs", skills: "pouvoirs", pouvoir: "pouvoirs",
  apprendre: "apprendre", learn: "apprendre",
  slot: "slot", emplacement: "slot",
  stat: "stat", stats: "stat", allouer: "stat",
  repos: "repos", reposer: "repos", auberge: "repos", rest: "repos", dormir: "repos",
  forger: "forger", forge: "forger", ameliorer: "forger",
  titre: "titre", titres: "titre", title: "titre",
  ombres: "ombres", ombre: "ombres", shadows: "ombres",
  sauver: "sauver", sauvetage: "sauver", rescue: "sauver", save: "sauver",
  classement: "classement", top: "classement", rank: "classement",
  fuir: "fuir", reset: "reset",
};

async function onStartImpl({ message, event, args, usersData, api }) {
  setApi(api);
  const env = makeEnv(message, event, usersData);
  const uid = env.uid;
  const sub = ALIASES[norm(args[0] || "")] || (args[0] ? "?" : "");
  const rest = args.slice(1);
  if (sub === "aide") return env.say(helpText());
  let u = await loadUser(usersData, uid);
  if (!u) {
    if (sub === "sauver") return env.say("📜 Tu n'es pas encore un Joueur ! Tape `quete` pour commencer.");
    return env.say(classIntro(), { type: "class", author: uid });
  }
  if (sub === "classement") return cmdRanking(env);
  if (sub === "sauver") {
    const mode = norm(rest[0] || "") === "fuite" || norm(rest[0] || "") === "fuir" ? "fuite" : "combat";
    const men = event.mentions ? Object.keys(event.mentions)[0] : null;
    return rescueFlow(env, mode, men);
  }
  return withLock(uid, async () => {
    u = normalizeUser(await loadUser(usersData, uid));
    const fight = FIGHTS.get(uid);
    const P = regen(u, !!fight);
    const penalty = ensureDaily(u);
    if (penalty) await env.say(penalty);
    if (sub === "fuir") {
      if (!fight) return env.say("💨 Tu n'es pas en combat.");
      if (fight.state === "down") return env.say("💀 Tu es à terre, attends qu'on te sauve !");
      if (fight.ctx.red) return env.say("🔴 Impossible de fuir un Portail Rouge !");
      cleanupFight(fight);
      await saveUser(usersData, uid, u);
      return env.say(sysWin(["💨 Tu abandonnes le combat et prends la fuite."]));
    }
    const needFree = ["aventure", "chasser", "bandits", "portail", "boss", "voyager", "entrainer", "repos", "forger", "equiper", "retirer", "utiliser", "boutique", "acheter", "vendre", "apprendre", "slot", "rendre", "accepter", "reset", "stat"];
    if (fight && needFree.includes(sub)) return env.say(inFightMsg());
    switch (sub) {
      case "": {
        await saveUser(usersData, uid, u);
        return env.say(profileText(u) + "\n\n💡 `quete aide` pour toutes les commandes.");
      }
      case "profil": await saveUser(usersData, uid, u); return env.say(profileText(u));
      case "aventure": return cmdAdventure(env, u, P);
      case "chasser": return cmdHunt(env, u);
      case "bandits": return cmdBandits(env, u);
      case "portail": return cmdGate(env, u);
      case "boss": return cmdBoss(env, u, rest);
      case "village": await saveUser(usersData, uid, u); return env.say(cmdVillage(u));
      case "parler": return cmdTalk(env, u, rest);
      case "missions": await saveUser(usersData, uid, u); return env.say(cmdQuests(u));
      case "accepter": return cmdAccept(env, u, rest);
      case "rendre": return cmdTurnIn(env, u, rest);
      case "abandonner": return cmdAbandon(env, u, rest);
      case "carte": await saveUser(usersData, uid, u); return env.say(cmdMap(u));
      case "voyager": return cmdTravel(env, u, rest);
      case "entrainer": return cmdTrain(env, u, rest);
      case "quotidien": await saveUser(usersData, uid, u); return env.say(dailyText(u));
      case "boutique": await saveUser(usersData, uid, u); return env.say(shopText(u), { type: "shop", author: uid });
      case "acheter": return cmdBuy(env, u, rest);
      case "vendre": return cmdSell(env, u, rest);
      case "sac": await saveUser(usersData, uid, u); return env.say(cmdBag(u));
      case "utiliser": return cmdUse(env, u, P, rest);
      case "equiper": return cmdEquip(env, u, rest);
      case "retirer": return cmdUnequip(env, u, rest);
      case "pouvoirs": await saveUser(usersData, uid, u); return env.say(cmdSkills(u));
      case "apprendre": return cmdLearn(env, u, rest);
      case "slot": return cmdSlot(env, u, rest);
      case "stat": return cmdStat(env, u, rest);
      case "repos": return cmdRest(env, u, P);
      case "forger": return cmdForge(env, u, rest);
      case "titre": return cmdTitles(env, u, rest);
      case "ombres": await saveUser(usersData, uid, u); return env.say(cmdShadows(u));
      case "reset": return env.say(sysWin(["♻️ Réinitialiser ton personnage ?", "Toute ta progression sera perdue."]) + "\n↩️ Réponds `confirmer` pour valider.", { type: "reset", author: uid });
      default: return env.say("❓ Commande inconnue. Tape `quete aide`.");
    }
  });
}

async function onReplyImpl({ message, event, Reply, usersData, api }) {
  setApi(api);
  const env = makeEnv(message, event, usersData);
  const body = event.body || "";
  const sender = String(event.senderID);
  switch (Reply.type) {
    case "rescue": {
      if (sender === String(Reply.target)) return;
      const t = norm(body);
      let mode = null;
      if (["1", "combat", "combattre", "sauver", "oui"].includes(t)) mode = "combat";
      else if (["2", "fuite", "fuir", "emporter"].includes(t)) mode = "fuite";
      if (!mode) return;
      return rescueFlow(env, mode, Reply.target);
    }
    case "class":
      if (sender !== String(Reply.author)) return;
      return createPlayer(env, body);
    case "fight":
      if (sender !== String(Reply.author)) return;
      return fightReply(env, body);
    case "cont":
      if (sender !== String(Reply.author)) return;
      return contReply(env, Reply, body);
    case "choice":
      if (sender !== String(Reply.author)) return;
      return choiceReply(env, Reply, body);
    case "shop": {
      if (sender !== String(Reply.author)) return;
      return withLock(sender, async () => {
        const u = normalizeUser(await loadUser(usersData, sender));
        if (FIGHTS.has(sender)) return env.say(inFightMsg());
        regen(u, false);
        return cmdBuy(env, u, norm(body).split(/\s+/));
      });
    }
    case "reset":
      if (sender !== String(Reply.author)) return;
      if (norm(body) !== "confirmer") return env.say("♻️ Réinitialisation annulée.");
      return withLock(sender, async () => {
        const f = FIGHTS.get(sender);
        if (f) cleanupFight(f);
        const d = (await usersData.get(sender, "data")) || {};
        delete d.quest;
        await usersData.set(sender, d, "data");
        return env.say("♻️ Personnage supprimé. Tape `quete` pour recommencer une nouvelle légende.");
      });
    default:
  }
}

/* ─────────────────────────── 33. EXPORT GOATBOT V2 ─────────────────────────── */
module.exports = {
  config: {
    name: "quete",
    aliases: ["quête", "quest", "aventure", "adventure", "rpg"],
    version: "3.0.0",
    author: "Master Charbel",
    countDown: 3,
    role: 0,
    description: {
      fr: "RPG d'aventure inspiré de Solo Leveling : villages, missions, combats, portails, ombres",
      en: "Solo Leveling inspired adventure RPG: villages, quests, battles, gates, shadows",
    },
    category: "game",
    guide: {
      fr: "{pn} : commencer / voir ton profil\n{pn} aide : toutes les commandes\n{pn} aventure | chasser | bandits | portail | boss\n{pn} village | parler <n> | missions | carte | voyager <n>\n{pn} sauver : sauver un joueur à terre",
      en: "{pn} : start / profile\n{pn} aide : all commands",
    },
  },
  onStart: onStartImpl,
  onReply: onReplyImpl,
};
