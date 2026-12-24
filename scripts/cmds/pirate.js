"use strict";

/* ═══════════════════════════════════════════════════════════════════════════
   🏴‍☠️  PIRATE — RPG de pirates pour GoatBot V2 (Messenger)
   Navire, équipage, commerce entre ports, trésors, batailles navales,
   capitaines légendaires, raids entre joueurs et sauvetage en mer.
   Auteur : Master Charbel
   Utilisation : pirate aide
   ═══════════════════════════════════════════════════════════════════════════ */

const { norm, bold, withLock, head, sysWin, bar, setApi, makeEnv } = require("./pirate/core");
const { STORY } = require("./pirate/data");
const { loadUser, saveUser, newUser, normalizeUser, derive, emit, storyTick } = require("./pirate/player");
const { BATTLES, cleanupBattle, battleReply, rescueFlow } = require("./pirate/naval");
const { inBattleMsg, choiceReply, cmdSail, cmdHunt, cmdExplore, cmdContinue, cmdLegend, cmdRaid, cmdTavern, cmdRecruit, cmdFire, cmdCrew, cmdRumors, cmdDice, marketText, cmdBuy, cmdSell, cmdProvisions, yardText, cmdRepair, cmdUpgrade, cmdAmmo, cmdFigure, cmdBuyShip, cmdRename, cmdBank, cmdPardon, missionsText, cmdAccept, cmdTurnIn, cmdAbandon, cmdTreasure, cmdDig, profileText, portText, mapText, shipText, cmdCargo, cmdTalents, cmdRanking, helpText } = require("./pirate/commands");

/* ─────────────────────────── 29. ROUTEUR DE COMMANDES ─────────────────────────── */
const ALIASES = {
  aide: "aide", help: "aide", menu: "aide", h: "aide",
  capitaine: "profil", profil: "profil", p: "profil", moi: "profil", me: "profil", statut: "profil",
  bateau: "bateau", ship: "bateau",
  equipage: "equipage", crew: "equipage",
  carte: "carte", map: "carte", mers: "carte",
  naviguer: "naviguer", sail: "naviguer", partir: "naviguer", aller: "naviguer", voyager: "naviguer", appareiller: "naviguer",
  continuer: "continuer", reprendre: "continuer",
  chasser: "chasser", chasse: "chasser", hunt: "chasser", attaquer: "chasser",
  explorer: "explorer", explore: "explorer", patrouiller: "explorer",
  legende: "legende", legendes: "legende", boss: "legende",
  piller: "piller", pillage: "piller", raid: "piller",
  secourir: "secourir", sauver: "secourir", rescue: "secourir", sos: "secourir",
  port: "port", ici: "port",
  taverne: "taverne", bar: "taverne", tavern: "taverne",
  recruter: "recruter", engager: "recruter", recruit: "recruter",
  renvoyer: "renvoyer", virer: "renvoyer",
  rumeurs: "rumeurs", rumeur: "rumeurs",
  des: "des", dice: "des",
  marche: "marche", market: "marche", boutique: "marche",
  acheter: "acheter", buy: "acheter", achat: "acheter",
  vendre: "vendre", sell: "vendre", vente: "vendre",
  vivres: "vivres", nourriture: "vivres", rhum: "rhum",
  cale: "cale", cargo: "cale", soute: "cale",
  chantier: "chantier", yard: "chantier", arsenal: "chantier",
  reparer: "reparer", repair: "reparer", repare: "reparer",
  ameliorer: "ameliorer", upgrade: "ameliorer", ameliorations: "ameliorer",
  munitions: "munitions", munition: "munitions", ammo: "munitions",
  figure: "figure", proue: "figure",
  navire: "navire", acheternavire: "navire",
  nommer: "nommer", renommer: "nommer",
  banque: "banque", bank: "banque",
  gracier: "gracier", grace: "gracier", pardon: "gracier",
  missions: "missions", mission: "missions", capitainerie: "missions", contrats: "missions",
  accepter: "accepter", accept: "accepter",
  rendre: "rendre", livrer: "rendre", terminer: "rendre",
  abandonner: "abandonner",
  tresor: "tresor", carte_tresor: "tresor", creuser: "creuser", dig: "creuser",
  talents: "talents", talent: "talents",
  histoire: "histoire", story: "histoire", chapitre: "histoire",
  classement: "classement", top: "classement", rank: "classement",
  fuir: "fuir", reset: "reset",
};
const NEEDS_PORT = ["taverne", "recruter", "renvoyer", "rumeurs", "des", "marche", "acheter", "vendre", "vivres", "rhum", "chantier", "reparer", "ameliorer", "munitions", "figure", "navire", "nommer", "banque", "gracier", "missions", "accepter", "rendre", "abandonner", "naviguer", "chasser", "explorer", "legende", "piller", "creuser"];

function introText(name) {
  return [
    head("🏴‍☠️", "BIENVENUE, CAPITAINE"),
    sysWin([`Capitaine ${name}, la mer t'appelle !`, "Tu reçois une chaloupe, 5 marins, 600 or et ton pavillon."]),
    "",
    "📍 Tu es à Port-Tortue, le repaire des pirates débutants.",
    "👉 Premiers pas :",
    "1️⃣ `pirate chasser` — ta première bataille navale",
    "2️⃣ `pirate marche` — commercer entre les ports",
    "3️⃣ `pirate taverne` — recruter des officiers",
    "4️⃣ `pirate histoire` — ton objectif : devenir le Roi des Pirates !",
    "ℹ️ `pirate aide` pour toutes les commandes.",
  ].join("\n");
}

async function onStartImpl({ message, event, args, usersData, api }) {
  setApi(api);
  const env = makeEnv(message, event, usersData);
  const uid = env.uid;
  const sub = ALIASES[norm(args[0] || "")] || (args[0] ? "?" : "");
  const rest = args.slice(1);
  if (sub === "aide") return env.say(helpText());
  let u = await loadUser(usersData, uid);
  if (!u) {
    if (sub === "secourir") return env.say("📜 Tu n'es pas encore capitaine ! Tape `pirate` pour commencer.");
    let name = "Capitaine";
    try { name = (await usersData.getName(uid)) || "Capitaine"; } catch (e) { /* ignore */ }
    const nu = newUser(name);
    nu.ship.hull = derive(nu).maxHull;
    await saveUser(usersData, uid, nu);
    return env.say(introText(name));
  }
  if (sub === "classement") return cmdRanking(env);
  if (sub === "secourir") {
    const mode = ["remorque", "fuite", "fuir"].includes(norm(rest[0] || "")) ? "remorque" : "combat";
    const men = event.mentions ? Object.keys(event.mentions)[0] : null;
    return rescueFlow(env, mode, men);
  }
  return withLock(uid, async () => {
    u = normalizeUser(await loadUser(usersData, uid));
    const battle = BATTLES.get(uid);
    if (sub === "fuir") {
      if (!battle) return env.say("💨 Tu n'es pas en bataille.");
      if (battle.state === "down") return env.say("🌊 Ton navire coule, attends qu'on te secoure !");
      return battleReply(env, "fuir");
    }
    if (battle && sub !== "" && !["profil", "bateau", "equipage", "cale", "talents", "histoire", "aide", "carte"].includes(sub)) return env.say(inBattleMsg());
    if (NEEDS_PORT.includes(sub) && u.voyage && !["naviguer"].includes(sub) && !(sub === "chasser" || sub === "explorer")) {
      return env.say("🧭 Tu es en mer ! Réponds au dernier événement, ou tape `pirate continuer`.");
    }
    switch (sub) {
      case "": case "profil": return env.say(profileText(u) + (sub === "" ? "\n\n💡 `pirate aide` pour toutes les commandes." : ""));
      case "bateau": return env.say(shipText(u));
      case "equipage": return env.say(cmdCrew(u));
      case "carte": return env.say(mapText(u));
      case "naviguer": return cmdSail(env, u, rest);
      case "continuer": return cmdContinue(env, u);
      case "chasser": return cmdHunt(env, u, rest);
      case "explorer": return cmdExplore(env, u);
      case "legende": return cmdLegend(env, u, rest);
      case "piller": return cmdRaid(env, u, event);
      case "port": return env.say(portText(u));
      case "taverne": {
        emit(u, "tavern", u.loc);
        const extra = storyTick(u);
        await saveUser(usersData, uid, u);
        return env.say(cmdTavern(u) + (extra.length ? "\n" + extra.join("\n") : ""));
      }
      case "recruter": return cmdRecruit(env, u, rest);
      case "renvoyer": return cmdFire(env, u, rest);
      case "rumeurs": return cmdRumors(env, u);
      case "des": return cmdDice(env, u, rest);
      case "marche": return env.say(marketText(u), { type: "market", author: uid });
      case "acheter": return cmdBuy(env, u, rest);
      case "vendre": return cmdSell(env, u, rest);
      case "vivres": return cmdProvisions(env, u, rest, "food");
      case "rhum": return cmdProvisions(env, u, rest, "rum");
      case "cale": return env.say(cmdCargo(u));
      case "chantier": return env.say(yardText(u));
      case "reparer": return cmdRepair(env, u);
      case "ameliorer": return cmdUpgrade(env, u, rest);
      case "munitions": return cmdAmmo(env, u, rest);
      case "figure": return cmdFigure(env, u, rest);
      case "navire": return cmdBuyShip(env, u, rest);
      case "nommer": return cmdRename(env, u, rest);
      case "banque": return cmdBank(env, u, rest);
      case "gracier": return cmdPardon(env, u);
      case "missions": return env.say(missionsText(u));
      case "accepter": return cmdAccept(env, u, rest);
      case "rendre": return cmdTurnIn(env, u);
      case "abandonner": return cmdAbandon(env, u, rest);
      case "tresor": return env.say(cmdTreasure(u));
      case "creuser": return cmdDig(env, u);
      case "talents": return env.say(cmdTalents(u));
      case "histoire": {
        const st = STORY[u.story.ch];
        return env.say([head("📖", "HISTOIRE PRINCIPALE"), ...STORY.map((s) => `${s.id < u.story.ch + 1 ? "✅" : s.id === u.story.ch + 1 ? "▶️" : "🔒"} ${s.id}. ${s.title}`), "", st ? `📖 ${bold(st.title)}\n${st.text}\n🎯 Progression : ${Math.min(u.story.p, st.obj.n || 1)}/${st.obj.n || 1}` : "🏆 Tu es le Roi des Pirates !"].join("\n"));
      }
      case "reset": return env.say(sysWin(["♻️ Abandonner ta carrière de pirate ?", "Toute ta progression sera perdue."]) + "\n↩️ Réponds `confirmer` pour valider.", { type: "reset", author: uid });
      default: return env.say("❓ Commande inconnue. Tape `pirate aide`.");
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
      if (["1", "combat", "combattre", "engager", "oui"].includes(t)) mode = "combat";
      else if (["2", "remorque", "remorquer", "fuite"].includes(t)) mode = "remorque";
      if (!mode) return;
      return rescueFlow(env, mode, Reply.target);
    }
    case "battle":
      if (sender !== String(Reply.author)) return;
      return battleReply(env, body);
    case "choice":
      if (sender !== String(Reply.author)) return;
      return choiceReply(env, Reply, body);
    case "market": {
      if (sender !== String(Reply.author)) return;
      return withLock(sender, async () => {
        if (BATTLES.has(sender)) return env.say(inBattleMsg());
        const u = normalizeUser(await loadUser(usersData, sender));
        if (u.voyage) return env.say("🧭 Tu es en mer !");
        const parts = norm(body).split(/\s+/);
        const verb = parts[0];
        if (["a", "achat", "acheter"].includes(verb)) return cmdBuy(env, u, parts.slice(1));
        if (["v", "vente", "vendre"].includes(verb)) return cmdSell(env, u, parts.slice(1));
        return env.say("↩️ Réponds `a <n> [qté]` pour acheter ou `v <n> [qté|tout]` pour vendre.");
      });
    }
    case "reset":
      if (sender !== String(Reply.author)) return;
      if (norm(body) !== "confirmer") return env.say("♻️ Réinitialisation annulée.");
      return withLock(sender, async () => {
        const f = BATTLES.get(sender);
        if (f) cleanupBattle(f);
        const d = (await usersData.get(sender, "data")) || {};
        delete d.pirate;
        await usersData.set(sender, d, "data");
        return env.say("♻️ Carrière effacée. Tape `pirate` pour hisser de nouveau les voiles.");
      });
    default:
  }
}

/* ─────────────────────────── 30. EXPORT GOATBOT V2 ─────────────────────────── */
module.exports = {
  config: {
    name: "pirate",
    aliases: ["pirates", "corsaire", "mer", "capitaine"],
    version: "1.0.0",
    author: "Master Charbel",
    countDown: 3,
    role: 0,
    description: {
      fr: "RPG de pirates : navire, équipage, commerce, trésors, batailles navales et raids entre joueurs",
      en: "Pirate RPG: ship, crew, trading, treasure, naval battles and player raids",
    },
    category: "game",
    guide: {
      fr: "{pn} : devenir capitaine / voir ton profil\n{pn} aide : toutes les commandes\n{pn} chasser | naviguer <port> | marche | taverne | chantier\n{pn} secourir : secourir un capitaine qui coule",
      en: "{pn} : start / profile\n{pn} aide : all commands",
    },
  },
  onStart: onStartImpl,
  onReply: onReplyImpl,
};
