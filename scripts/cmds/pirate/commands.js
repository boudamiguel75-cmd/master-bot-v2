"use strict";

/* Pirate — module « commands » (voir pirate.js) */

const { MAX_LEVEL, HOOKS, rand, rf, chance, pick, clamp, fmt, now, norm, weighted, bold, withLock, numE, head, section, sysWin, bar, line } = require("./core");
const { SHIP_LIST, SHIPS, CANNONS, PLATING_PRICE, SAIL_PRICE, HOLD_PRICE, FIGUREHEADS, AMMO, AMMO_KEYS, RELICS, GOODS, GOOD_IDS, FACTIONS, PORT_LIST, PORT, portDist, ROLES, ROLE_KEYS, FIRST_NAMES, NICKNAMES, TALENTS, TALENT_KEYS, LEGENDS, LEGEND_KEYS, RUMORS, STORY, CLUES } = require("./data");
const { loadUser, saveUser, normalizeUser, offLvl, crewTotal, derive, repRank, xpNeed, bountyLabel, addGold, addBounty, addMorale, gainXp, addRep, cargoUsed, cargoFree, addGood, wagePerDay, consume, payWages, hourSeed, hash01, goodPrice, buyPrice, sellPrice, emit, storyTick, addPiece } = require("./player");
const { BATTLES, pickEnemy, makeLegend, makeRaidEnemy, startBattle } = require("./naval");


/* ─────────────────────────── 20. VOYAGE & ÉVÉNEMENTS EN MER ─────────────────────────── */
const CHD = {}; /* gestionnaires des choix */
const inBattleMsg = () => "⚓ Tu es en pleine bataille ! Réponds au dernier message de combat (ou `pirate fuir`).";
async function askChoice(env, u, lines, options, handler, data) {
  const text = [...lines, "", ...options.map((o, i) => `${numE(i + 1)} ${o}`), "↩️ Réponds avec le numéro de ton choix."].join("\n");
  await saveUser(env.usersData, env.uid, u);
  return env.say(text, { type: "choice", author: env.uid, handler, data: data || {} });
}
async function choiceReply(env, Reply, body) {
  return withLock(env.uid, async () => {
    if (BATTLES.has(env.uid)) return env.say(inBattleMsg());
    const n = parseInt(norm(body), 10);
    if (!n || n < 1 || n > 5) return env.say("❓ Réponds avec le numéro de ton choix.", { type: "choice", author: env.uid, handler: Reply.handler, data: Reply.data });
    const u = normalizeUser(await loadUser(env.usersData, env.uid));
    const h = CHD[Reply.handler];
    if (!h) return;
    return h(env, u, derive(u), n, Reply.data || {});
  });
}
/* Reprend le voyage (ou termine l'action) */
async function resume(env, u, lines) {
  lines.push(...storyTick(u));
  if (u.voyage) return runVoyage(env, u, lines);
  await saveUser(env.usersData, env.uid, u);
  return env.say(lines.join("\n"));
}
HOOKS.afterBattle = async (env, u, ctx, outcome, lines) => {
  if (ctx && ctx.type === "port") u.voyage = u.voyage; /* arrivée déjà effectuée */
  return resume(env, u, lines);
};
function portTier(u) {
  const v = u.voyage;
  if (v && !v.local) return Math.round((PORT[v.from].tier + PORT[v.to].tier) / 2);
  return PORT[u.loc].tier;
}
function battleTier(u) {
  const t = portTier(u) + (u.level >= 25 ? 1 : 0) + (u.level >= 50 ? 1 : 0) - (chance(35) ? 1 : 0);
  return clamp(t, 0, 5);
}

async function cmdSail(env, u, args) {
  const q = norm(args.join(" "));
  const dest = /^\d+$/.test(q) ? PORT_LIST[parseInt(q, 10) - 1] : PORT_LIST.find((p) => q.length >= 3 && norm(p.name).includes(q));
  if (!dest) return env.say("❓ Destination inconnue. Tape `pirate carte`.");
  if (dest.id === u.loc) return env.say("⚓ Tu es déjà dans ce port !");
  if (u.voyage) return env.say("🧭 Tu es déjà en mer ! Tape `pirate continuer`.");
  const S = derive(u);
  if (u.ship.hull < S.maxHull * 0.2) return env.say("🛠️ Ton navire est trop endommagé pour prendre la mer. Passe au chantier (`pirate chantier`) !");
  const dist = portDist(u.loc, dest.id);
  const days = Math.max(1, Math.ceil(dist / (S.speed * 2.2)));
  const need = Math.ceil(crewTotal(u) * 0.3 * days * (1 - S.foodSave));
  if (u.food < need * 0.6) return env.say(`🍖 Pas assez de vivres : ${days} jour(s) de mer demandent ~${need} vivres (tu en as ${u.food}). Ravitaille-toi au marché : \`pirate vivres <n>\`.`);
  u.st.distance += Math.round(dist);
  const pre = [`${bold("DÉPART")} de ${PORT[u.loc].emoji} ${PORT[u.loc].name} ➜ ${dest.emoji} ${dest.name}`, `🧭 ${Math.round(dist)} lieues • ⛵ ${days} jour(s) de mer`];
  const cons = consume(u, days);
  pre.push(...cons);
  u.voyage = { from: u.loc, to: dest.id, days, events: 1 + (days >= 4 ? 1 : 0) + (days >= 7 ? 1 : 0), done: 0 };
  return runVoyage(env, u, pre);
}
async function runVoyage(env, u, lines) {
  const v = u.voyage;
  if (!v) { await saveUser(env.usersData, env.uid, u); return env.say(lines.join("\n")); }
  while (v.done < v.events) {
    v.done++;
    const r = await seaEvent(env, u, lines);
    if (r === "async") return;
  }
  return arrive(env, u, lines);
}
async function arrive(env, u, lines) {
  const v = u.voyage;
  u.voyage = null;
  if (v.local) {
    lines.push("", `⚓ Tu rentres à ${PORT[u.loc].name} après ta patrouille.`);
    lines.push(...storyTick(u));
    await saveUser(env.usersData, env.uid, u);
    return env.say(lines.join("\n"));
  }
  u.loc = v.to;
  const p = PORT[u.loc];
  lines.push("", head(p.emoji, `ARRIVÉE : ${p.name}`), `${FACTIONS[p.faction].emoji} ${FACTIONS[p.faction].name} • ${p.desc}`);
  const w = payWages(u);
  if (w) lines.push(w);
  emit(u, "travel", u.loc);
  lines.push(...storyTick(u));
  /* la Marine réagit à ta prime */
  const enf = FACTIONS[p.faction].enforce;
  if (enf > 0 && u.bounty >= 300 * enf && chance(Math.min(85, 20 + u.bounty / 40))) {
    const tier = clamp(p.tier + (u.bounty >= 3000 ? 1 : 0), 1, 6);
    const en = pickEnemy(tier, ["navy"], { elite: u.bounty >= 1500 });
    lines.push(`🚨 ${bold("ALERTE")} : des vaisseaux de la Marine t'ont reconnu à l'entrée du port ! Ta prime est de ${fmt(u.bounty)} !`);
    return startBattle(env, u, en, { type: "port", noflee: false }, lines.join("\n"));
  }
  lines.push("👉 `pirate port` pour voir les services.");
  await saveUser(env.usersData, env.uid, u);
  return env.say(lines.join("\n"));
}

/* événements : retournent "auto" (résolu) ou "async" (attend le joueur) */
const SEA_EVENTS = [
  { w: 14, id: "merchant" }, { w: 13, id: "pirate" }, { w: 9, id: "navy" }, { w: 9, id: "storm" },
  { w: 4, id: "calm" }, { w: 7, id: "monster" }, { w: 5, id: "ghost" }, { w: 7, id: "wreck" },
  { w: 4, id: "bottle" }, { w: 5, id: "castaway" }, { w: 5, id: "reef" }, { w: 3, id: "mermaid" },
  { w: 5, id: "smuggler" }, { w: 5, id: "fish" }, { w: 8, id: "island" },
];
function eventPool(u) {
  const t = portTier(u);
  return SEA_EVENTS.filter((e) => (e.id !== "monster" || t >= 1) && (e.id !== "ghost" || t >= 2)).map((e) => ({ ...e, w: e.id === "navy" ? e.w + Math.min(14, Math.floor(u.bounty / 300)) : e.w }));
}
async function seaEvent(env, u, lines) {
  const S = derive(u);
  const ev = weighted(eventPool(u)).id;
  const tier = battleTier(u);
  const ctx = { type: "sea", voyage: true };
  const sea = lines.length ? lines.join("\n") + "\n\n" : "";
  const flush = () => { lines.length = 0; };
  switch (ev) {
    case "merchant": {
      const en = pickEnemy(tier, ["merchant", "smuggler"]);
      const msg = [`${sea}🌊 Une voile à l'horizon ! C'est ${en.emoji} ${bold(en.name)} (palier ${en.tier + 1}).`];
      flush();
      await askChoice(env, u, msg, ["🏴‍☠️ L'attaquer !", "⛵ Passer ton chemin"], "merchant", { enemy: en });
      return "async";
    }
    case "pirate": {
      const en = pickEnemy(tier, ["pirate"]);
      const msg = [`${sea}☠️ ${en.emoji} ${bold(en.name)} (palier ${en.tier + 1}) hisse le drapeau noir et fonce sur toi !`];
      flush();
      await askChoice(env, u, msg, ["⚔️ Combattre", "💨 Tenter de fuir", `💰 Payer un tribut (${fmt(Math.round(u.gold * 0.08))} or)`], "pirate", { enemy: en });
      return "async";
    }
    case "navy": {
      if (u.bounty < 100 && !Object.keys(u.cargo).some((g) => GOODS[g].contraband)) {
        lines.push("⚜️ Une patrouille de la Marine t'arraisonne pour un contrôle de routine : rien à signaler. Tu repars.");
        return "auto";
      }
      const en = pickEnemy(Math.max(1, tier), ["navy"], { elite: u.bounty >= 1500 });
      const bribe = 200 + Math.round(u.bounty * 0.15);
      const msg = [`${sea}⚜️ ${en.emoji} ${bold(en.name)} te somme de stopper ! ${u.bounty > 0 ? `Ta prime : ${fmt(u.bounty)}.` : "Ils fouillent ta cale..."}`];
      flush();
      await askChoice(env, u, msg, ["⚔️ Combattre la Marine", "💨 Tenter de fuir", `💰 Corrompre le capitaine (${fmt(bribe)} or)`], "navy", { enemy: en, bribe });
      return "async";
    }
    case "storm": {
      const nav = offLvl(u, "navigateur");
      if (chance(30 + nav * 6)) { lines.push("⛈️ Une tempête se lève, mais ton navigateur trouve le passage entre les nuages : aucun dégât !"); return "auto"; }
      const d = Math.round(S.maxHull * rf(0.08, 0.2));
      u.ship.hull = Math.max(1, u.ship.hull - d);
      u.ship.sails = Math.max(20, u.ship.sails - rand(10, 30));
      addMorale(u, -8);
      const lostC = [];
      for (const g of Object.keys(u.cargo)) { const t = Math.floor(u.cargo[g] * 0.1); if (t > 0) { addGood(u, g, -t); lostC.push(`${GOODS[g].emoji}×${t}`); } }
      lines.push(`⛈️ ${bold("TEMPÊTE")} ! Les vagues ravagent ton navire : -${fmt(d)} de coque, voiles déchirées, moral -8.${lostC.length ? ` Cargaison perdue : ${lostC.join(" ")}` : ""}`);
      return "auto";
    }
    case "calm": {
      lines.push(`🌫️ ${bold("PLAT CALME")} : plus un souffle de vent. Une journée de plus en mer...`, ...consume(u, 1));
      addMorale(u, -4);
      return "auto";
    }
    case "monster": {
      const en = pickEnemy(Math.max(1, tier), ["monster"]);
      lines.push(`🌊 ${bold("LES EAUX BOUILLONNENT")} ! ${en.emoji} ${bold(en.name)} surgit des profondeurs !`);
      const intro = lines.join("\n");
      flush();
      await startBattle(env, u, en, { ...ctx, noflee: false }, intro);
      return "async";
    }
    case "ghost": {
      const en = pickEnemy(Math.max(2, tier), ["ghost"]);
      const msg = [`${sea}👻 Un navire translucide sort de la brume : ${en.emoji} ${bold(en.name)}. Son pont est vide... ou presque.`];
      flush();
      await askChoice(env, u, msg, ["⚔️ L'affronter", "💨 Fuir à toute voile"], "ghost", { enemy: en });
      return "async";
    }
    case "wreck": {
      const msg = [`${sea}🪵 Une épave dérive à la surface. Des coffres flottent peut-être encore dans la cale...`];
      flush();
      await askChoice(env, u, msg, ["🤿 Fouiller l'épave", "⛵ L'ignorer"], "wreck");
      return "async";
    }
    case "bottle": {
      if (chance(45)) { lines.push("🍾 Une bouteille flotte à tes pieds... avec un morceau de carte à l'intérieur !", ...addPiece(u, 1)); }
      else { const g = Math.round(40 + u.level * 18 + rand(0, 80)); addGold(u, g); lines.push(`🍾 Une bouteille contient un message d'un naufragé... et ${fmt(g)} pièces d'or en guise de remerciement !`); }
      return "auto";
    }
    case "castaway": {
      const msg = [`${sea}🧍 Un naufragé s'accroche à un débris et appelle à l'aide !`];
      flush();
      await askChoice(env, u, msg, ["🤝 Le secourir", "⛵ Passer"], "castaway");
      return "async";
    }
    case "reef": {
      const nav = offLvl(u, "navigateur");
      if (chance(35 + nav * 6)) { lines.push("🪨 Des récifs affleurent... ton navigateur les évite de justesse."); return "auto"; }
      const d = Math.round(S.maxHull * rf(0.06, 0.15));
      u.ship.hull = Math.max(1, u.ship.hull - d);
      lines.push(`🪨 ${bold("RÉCIFS")} ! La coque racle les roches : -${fmt(d)} de coque.`);
      return "auto";
    }
    case "mermaid": {
      const msg = [`${sea}🧜 Un chant envoûtant résonne dans la nuit. Des sirènes t'appellent...`];
      flush();
      await askChoice(env, u, msg, ["🎶 Écouter le chant", "🙉 Faire boucher les oreilles de l'équipage"], "mermaid");
      return "async";
    }
    case "smuggler": {
      const gid = pick(GOOD_IDS);
      const g = GOODS[gid];
      const qty = Math.max(2, Math.min(Math.floor(cargoFree(u) / g.weight), rand(4, 10)));
      const price = Math.round(g.base * 0.5);
      if (qty < 2) { lines.push("🛥️ Un contrebandier te propose de la marchandise, mais ta cale est pleine."); return "auto"; }
      const msg = [`${sea}🛥️ Un contrebandier se range à couple : « Psst, Capitaine... j'ai ${qty} ${g.emoji} ${g.name} à moitié prix ! (${fmt(price)} or l'unité) »`];
      flush();
      await askChoice(env, u, msg, [`💰 Tout acheter (${fmt(price * qty)} or)`, "⛵ Refuser"], "smuggler", { gid, qty, price });
      return "async";
    }
    case "fish": {
      const f = rand(10, 25) + crewTotal(u);
      u.food = Math.min(S.foodCap, u.food + f);
      lines.push(`🐟 Un banc de poissons ! Tes marins pêchent : +${f} vivres.`);
      return "auto";
    }
    case "island": {
      const msg = [`${sea}🏝️ Terre en vue ! Une île inconnue, absente de toutes les cartes, se dresse devant toi.`];
      flush();
      await askChoice(env, u, msg, ["🧭 Débarquer et explorer", "⛵ Continuer ta route"], "island");
      return "async";
    }
  }
  return "auto";
}
/* gestionnaires de choix */
const flightChance = (u, e) => clamp(45 + (derive(u).speed - e.speed) * 7, 12, 90);
CHD.merchant = async (env, u, S, n, d) => {
  if (n === 2) return resume(env, u, ["⛵ Tu laisses le navire marchand poursuivre sa route."]);
  return startBattle(env, u, d.enemy, { type: "sea", voyage: true }, `🏴‍☠️ Tu hisses le drapeau noir et fonces sur ${d.enemy.emoji} ${bold(d.enemy.name)} !`);
};
CHD.pirate = async (env, u, S, n, d) => {
  if (n === 1) return startBattle(env, u, d.enemy, { type: "sea", voyage: true }, `⚔️ Les canons tonnent ! ${d.enemy.emoji} ${bold(d.enemy.name)} approche !`);
  if (n === 2) {
    if (chance(flightChance(u, d.enemy))) { u.st.fled++; return resume(env, u, ["💨 Tu sèmes les pirates dans la brume !"]); }
    return startBattle(env, u, d.enemy, { type: "sea", voyage: true }, "💨 La fuite échoue : les pirates t'ont rattrapé !");
  }
  const t = Math.round(u.gold * 0.08);
  u.gold -= t;
  return resume(env, u, [`💰 Tu verses ${fmt(t)} or de tribut. Les pirates ricanent et s'éloignent.`]);
};
CHD.navy = async (env, u, S, n, d) => {
  if (n === 1) return startBattle(env, u, d.enemy, { type: "sea", voyage: true }, `⚔️ Tu refuses de te rendre ! ${d.enemy.emoji} ${bold(d.enemy.name)} ouvre le feu !`);
  if (n === 2) {
    if (chance(flightChance(u, d.enemy))) { u.st.fled++; return resume(env, u, ["💨 Tu échappes à la Marine à la faveur de la nuit !"]); }
    return startBattle(env, u, d.enemy, { type: "sea", voyage: true }, "💨 La Marine te rattrape !");
  }
  if (u.gold < d.bribe) return startBattle(env, u, d.enemy, { type: "sea", voyage: true }, `💸 Tu n'as pas les ${fmt(d.bribe)} or nécessaires : l'officier se fâche !`);
  u.gold -= d.bribe;
  u.st.bribes++;
  if (chance(75)) return resume(env, u, [`💰 Tu glisses ${fmt(d.bribe)} or à l'officier. « Je n'ai rien vu, Capitaine. »`]);
  addBounty(u, 100);
  return startBattle(env, u, d.enemy, { type: "sea", voyage: true }, "😠 L'officier empoche l'or... puis ordonne l'attaque !");
};
CHD.ghost = async (env, u, S, n, d) => {
  if (n === 1) return startBattle(env, u, d.enemy, { type: "sea", voyage: true }, `👻 Les canons spectraux s'allument ! ${d.enemy.emoji} ${bold(d.enemy.name)} attaque !`);
  if (chance(flightChance(u, d.enemy) - 10)) return resume(env, u, ["💨 Tu t'enfuis à toute voile... les rires des morts s'éloignent."]);
  return startBattle(env, u, d.enemy, { type: "sea", voyage: true }, "👻 Le vaisseau fantôme te rattrape sans effort !");
};
CHD.wreck = async (env, u, S, n) => {
  if (n === 2) return resume(env, u, ["⛵ Tu laisses l'épave à son sommeil."]);
  const r = Math.random();
  const t = battleTier(u);
  if (r < 0.2) {
    const en = pickEnemy(Math.max(2, t), ["ghost"]);
    return startBattle(env, u, en, { type: "sea", voyage: true }, `👻 Les fantômes de l'épave s'éveillent ! ${en.emoji} ${bold(en.name)} se dresse !`);
  }
  if (r < 0.4) {
    const d = Math.round(S.maxHull * 0.07);
    u.ship.hull = Math.max(1, u.ship.hull - d);
    addMorale(u, -5);
    return resume(env, u, [`💥 Un piège explose dans la cale : -${fmt(d)} de coque, moral -5.`]);
  }
  const gold = Math.round((120 + t * 260) * rf(0.7, 1.4));
  addGold(u, gold);
  const lines = [`🤿 Tes plongeurs remontent des coffres : 💰 +${fmt(gold)} or !`];
  if (chance(40) && cargoFree(u) > 3) { const g = pick(GOOD_IDS); const q = rand(2, 5); if (cargoFree(u) >= q * GOODS[g].weight) { addGood(u, g, q); lines.push(`📦 ${GOODS[g].emoji} ${GOODS[g].name} ×${q}`); } }
  if (chance(20)) lines.push(...addPiece(u, 1));
  return resume(env, u, lines);
};
CHD.castaway = async (env, u, S, n) => {
  if (n === 2) return resume(env, u, ["⛵ Tu détournes les yeux. La mer est cruelle."]);
  const r = Math.random();
  if (r < 0.4 && Object.keys(u.crew.officers).length < ROLE_KEYS.length) {
    const free = ROLE_KEYS.filter((x) => !u.crew.officers[x]);
    const role = pick(free);
    const lvl = rand(1, 2 + portTier(u));
    const name = `${pick(FIRST_NAMES)} ${pick(NICKNAMES)}`;
    u.crew.officers[role] = { name, role, lvl };
    addRep(u, 3);
    return resume(env, u, [`🤝 Le naufragé est ${bold(name)}, un ancien ${ROLES[role].name.toLowerCase()} de niveau ${lvl} ! Il rejoint ton équipage par gratitude.`]);
  }
  if (r < 0.75) {
    const g = Math.round(80 + u.level * 25 + portTier(u) * 120);
    addGold(u, g);
    return resume(env, u, [`🤝 Le naufragé, un riche marchand, te récompense : 💰 +${fmt(g)} or !`]);
  }
  const room = Math.max(0, derive(u).crewCap - u.crew.sailors);
  const k = Math.min(room, rand(2, 4));
  u.crew.sailors += k;
  return resume(env, u, [`🤝 Il y avait d'autres survivants ! ${k} marin(s) rejoignent ton équipage.`]);
};
CHD.mermaid = async (env, u, S, n) => {
  if (n === 2) { const xp = 30 + u.level * 6; return resume(env, u, [`🙉 Tes hommes se bouchent les oreilles avec de la cire. Le chant s'éteint, déçu.`, `✨ +${xp} XP`, ...gainXp(u, xp)]); }
  if (chance(50)) {
    addGood(u, "perles", Math.min(4, Math.floor(cargoFree(u))));
    addMorale(u, 10);
    return resume(env, u, ["🧜 Les sirènes sont charmées par ton équipage et t'offrent des perles ! (moral +10)"]);
  }
  const lost = Math.min(u.crew.sailors - 1, rand(2, 4));
  u.crew.sailors -= lost;
  addMorale(u, -10);
  return resume(env, u, [`🧜 Le chant envoûte ${lost} marin(s) qui plongent dans les flots... Moral -10.`]);
};
CHD.smuggler = async (env, u, S, n, d) => {
  if (n === 2) return resume(env, u, ["🛥️ Le contrebandier s'éloigne en maugréant."]);
  const cost = d.price * d.qty;
  if (u.gold < cost) return resume(env, u, ["💸 Tu n'as pas assez d'or pour conclure."]);
  u.gold -= cost;
  addGood(u, d.gid, d.qty);
  return resume(env, u, [`🛥️ Affaire conclue : ${GOODS[d.gid].emoji} ${GOODS[d.gid].name} ×${d.qty} pour ${fmt(cost)} or.`]);
};
CHD.island = async (env, u, S, n) => {
  if (n === 2) return resume(env, u, ["⛵ Tu notes l'île sur ta carte et continues ta route."]);
  u.st.discovered++;
  emit(u, "discover", null);
  const r = Math.random();
  const lines = [`🏝️ ${bold("ÎLE DÉCOUVERTE")} (${u.st.discovered}e découverte)`];
  const xp = 60 + u.level * 14 + portTier(u) * 20;
  if (r < 0.25) {
    const d = Math.round(S.maxHull * 0.05);
    addMorale(u, -4);
    lines.push("🌴 Des indigènes hostiles tirent des flèches enflammées : quelques marins blessés (moral -4).");
    u.ship.hull = Math.max(1, u.ship.hull - d);
  } else if (r < 0.6) {
    const g = Math.round((100 + portTier(u) * 250) * rf(0.7, 1.4));
    addGold(u, g);
    lines.push(`💎 Tu trouves un coffre de naufragés : 💰 +${fmt(g)} or !`);
  } else if (r < 0.85) {
    const f = rand(20, 40);
    u.food = Math.min(S.foodCap, u.food + f);
    addMorale(u, 6);
    lines.push(`🥥 Fruits, eau fraîche et gibier : +${f} vivres, moral +6.`);
  } else lines.push("🌺 Une plage paradisiaque... tes hommes en profitent pour se reposer (moral +10).", (addMorale(u, 10), ""));
  if (chance(12)) lines.push(...addPiece(u, 1));
  lines.push(`✨ +${fmt(xp)} XP de découverte`, ...gainXp(u, xp));
  return resume(env, u, lines.filter((x) => x !== ""));
};

/* ─────────────────────────── 21. CHASSE, EXPLORATION, LÉGENDES, RAIDS ─────────────────────────── */
async function cmdHunt(env, u, args) {
  const S = derive(u);
  if (u.voyage) return env.say("🧭 Tu es en mer ! Tape `pirate continuer`.");
  if (u.ship.hull < S.maxHull * 0.2) return env.say("🛠️ Ton navire est trop endommagé. Passe au chantier (`pirate chantier`) !");
  if (u.food < Math.ceil(crewTotal(u) * 0.3)) return env.say("🍖 Pas assez de vivres pour appareiller. `pirate vivres <n>`.");
  const key = norm(args[0] || "");
  const map = { marchands: ["merchant", "smuggler"], marchand: ["merchant", "smuggler"], pirates: ["pirate"], pirate: ["pirate"], marine: ["navy"], monstres: ["monster"], monstre: ["monster"], fantomes: ["ghost"], fantome: ["ghost"] };
  const cats = map[key] || null;
  if (key && !cats) return env.say("🎯 Cibles : `pirate chasser [marchands|pirates|marine|monstres|fantomes]`");
  const tier = battleTier(u);
  if (cats && cats.includes("navy") && PORT[u.loc].faction === "navy") return env.say("⚜️ Tu ne peux pas attaquer la Marine sous les canons de son propre port ! Éloigne-toi en mer.");
  const cons = consume(u, 1);
  const en = pickEnemy(tier, cats);
  const intro = [`${bold("CHASSE EN MER")} autour de ${PORT[u.loc].name}`, ...cons, `🔭 La vigie crie : « Navire en vue ! » ${en.emoji} ${bold(en.name)} (palier ${en.tier + 1})${en.elite ? " ⚠️ ÉLITE" : ""}`].join("\n");
  return startBattle(env, u, en, { type: "hunt" }, intro);
}
async function cmdExplore(env, u) {
  const S = derive(u);
  if (u.voyage) return env.say("🧭 Tu es déjà en mer ! Tape `pirate continuer`.");
  if (u.ship.hull < S.maxHull * 0.2) return env.say("🛠️ Ton navire est trop endommagé pour explorer.");
  if (u.food < Math.ceil(crewTotal(u) * 0.3)) return env.say("🍖 Pas assez de vivres. `pirate vivres <n>`.");
  const lines = [`${bold("EXPLORATION")} des eaux de ${PORT[u.loc].name}`, ...consume(u, 1)];
  u.voyage = { from: u.loc, to: u.loc, days: 1, events: 1, done: 0, local: true };
  return runVoyage(env, u, lines);
}
async function cmdContinue(env, u) {
  if (!u.voyage) return env.say("⚓ Tu es au port. Rien à reprendre.");
  return runVoyage(env, u, ["⛵ Tu reprends la mer..."]);
}
async function cmdLegend(env, u, args) {
  const id = norm(args[0] || "");
  const L = LEGENDS[id];
  if (!L) return env.say(["👑 Capitaines légendaires :", ...LEGEND_KEYS.map((k) => `${LEGENDS[k].emoji} ${LEGENDS[k].name} — ${PORT[LEGENDS[k].port].name} — recommandé : niveau ${LEGENDS[k].tier * 8 + 6}\n    \`pirate legende ${k}\``)].join("\n"));
  if (u.loc !== L.port) return env.say(`🧭 ${L.emoji} ${L.name} ne se montre qu'aux alentours de ${PORT[L.port].name}.`);
  const S = derive(u);
  if (u.voyage) return env.say("🧭 Tu es en mer ! Tape `pirate continuer`.");
  if (u.ship.hull < S.maxHull * 0.5) return env.say("🛠️ Répare ton navire avant d'affronter une légende (coque ≥ 50%).");
  if (u.food < Math.ceil(crewTotal(u) * 0.6)) return env.say("🍖 Il te faut des vivres pour 2 jours de mer.");
  const cons = consume(u, 2);
  const en = makeLegend(id);
  const warn = u.level < L.tier * 8 + 3 ? `\n⚠️ Niveau recommandé : ${L.tier * 8 + 6}. Tu es en danger...` : "";
  return startBattle(env, u, en, { type: "legend" }, [head("👑", "CAPITAINE LÉGENDAIRE"), `${L.emoji} ${bold(L.name)}`, "Ses voiles noires cachent le soleil...", ...cons, warn].filter(Boolean).join("\n"));
}
async function cmdRaid(env, u, event) {
  const men = event.mentions ? Object.keys(event.mentions)[0] : null;
  if (!men) return env.say("🏴‍☠️ Usage : `pirate piller @capitaine` (mentionne un joueur du groupe).");
  if (String(men) === env.uid) return env.say("🙃 Tu ne peux pas te piller toi-même !");
  const tu = await loadUser(env.usersData, men);
  if (!tu) return env.say("🤷 Ce joueur n'est pas capitaine.");
  const t = normalizeUser(tu);
  if (t.protectedUntil > now()) return env.say(`🛡️ ${t.name} est sous protection (pillé récemment). Reviens plus tard.`);
  if (t.level < 3) return env.say("🍼 Ce capitaine est trop novice pour être pillé.");
  if (Math.abs(t.level - u.level) > 15) return env.say("⚖️ L'écart de niveau est trop important pour un raid équitable (±15).");
  if (now() - (u.lastRaid || 0) < 5 * 60 * 1000) return env.say("⏳ Ton équipage doit souffler : 5 minutes entre deux raids.");
  const S = derive(u);
  if (u.ship.hull < S.maxHull * 0.4) return env.say("🛠️ Ton navire est trop endommagé pour un raid.");
  if (u.food < Math.ceil(crewTotal(u) * 0.3)) return env.say("🍖 Pas assez de vivres.");
  u.lastRaid = now();
  const cons = consume(u, 1);
  const en = makeRaidEnemy(t);
  return startBattle(env, u, en, { type: "raid", targetUid: String(men) }, [head("🏴‍☠️", "RAID !"), `Tu attaques le navire de ${bold(t.name)} : ${en.emoji} ${bold(t.ship.name)} !`, "(Son navire est piloté par son équipage fantôme.)", ...cons].join("\n"));
}

/* ─────────────────────────── 22. TAVERNE & RECRUTEMENT ─────────────────────────── */
function seededRand(str) {
  let a = Math.floor(hash01(str) * 4294967295);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function recruitsFor(portId) {
  const r = seededRand(`${portId}|rec|${hourSeed()}`);
  const p = PORT[portId];
  const list = [{ kind: "sailors", price: 35 + p.tier * 6 }];
  for (let i = 0; i < 4; i++) {
    const role = ROLE_KEYS[Math.floor(r() * ROLE_KEYS.length)];
    const lvl = clamp(1 + Math.floor(r() * (2 + p.tier)), 1, 8);
    const name = `${FIRST_NAMES[Math.floor(r() * FIRST_NAMES.length)]} ${NICKNAMES[Math.floor(r() * NICKNAMES.length)]}`;
    list.push({ kind: "officer", role, lvl, name, price: Math.round(250 * Math.pow(lvl, 1.7)) });
  }
  return list;
}
function cmdTavern(u) {
  const p = PORT[u.loc];
  const S = derive(u);
  const out = [head("🍺", `TAVERNE — ${p.name}`), `${p.barman} essuie un verre et te fait signe.`, `💰 ${fmt(u.gold)} or • 👥 ${u.crew.sailors}/${S.crewCap} marins`, section("Recrues disponibles")];
  recruitsFor(u.loc).forEach((r, i) => {
    if (r.kind === "sailors") out.push(`${numE(i + 1)} 🧑‍✈️ Matelots — ${fmt(r.price)} or / marin`);
    else out.push(`${numE(i + 1)} ${ROLES[r.role].emoji} ${r.name} — ${ROLES[r.role].name} Niv.${r.lvl} — ${fmt(r.price)} or${u.crew.officers[r.role] ? " (remplace " + u.crew.officers[r.role].name + ")" : ""}`);
  });
  out.push("", "👉 `pirate recruter <n> [quantité]` • `pirate rumeurs` (10 or) • `pirate des <mise>`");
  return out.join("\n");
}
async function cmdRecruit(env, u, args) {
  const list = recruitsFor(u.loc);
  const n = parseInt(args[0], 10);
  const r = list[n - 1];
  if (!r) return env.say("❓ Numéro invalide. Tape `pirate taverne`.");
  const S = derive(u);
  if (r.kind === "sailors") {
    const room = S.crewCap - u.crew.sailors;
    const q = Math.min(room, Math.max(1, parseInt(args[1] || "1", 10) || 1));
    if (q <= 0) return env.say("👥 Ton navire est déjà plein d'équipage ! Achète un plus grand navire.");
    if (u.gold < q * r.price) return env.say(`💸 Il te faut ${fmt(q * r.price)} or pour ${q} marin(s).`);
    u.gold -= q * r.price;
    u.crew.sailors += q;
    addMorale(u, -2);
    await saveUser(env.usersData, env.uid, u);
    return env.say(`🧑‍✈️ ${q} marin(s) signent ton rôle d'équipage. (-${fmt(q * r.price)} or) — équipage : ${u.crew.sailors}/${S.crewCap}`);
  }
  if (u.gold < r.price) return env.say(`💸 Il te faut ${fmt(r.price)} or pour engager ${r.name}.`);
  const old = u.crew.officers[r.role];
  if (old && old.lvl >= r.lvl) return env.say(`⚠️ Tu as déjà ${old.name} (Niv.${old.lvl}) comme ${ROLES[r.role].name.toLowerCase()}. Choisis un officier de niveau supérieur.`);
  u.gold -= r.price;
  u.crew.officers[r.role] = { name: r.name, role: r.role, lvl: r.lvl };
  addMorale(u, 3);
  await saveUser(env.usersData, env.uid, u);
  return env.say(`${ROLES[r.role].emoji} ${bold(r.name)} rejoint ton équipage comme ${ROLES[r.role].name.toLowerCase()} (Niv.${r.lvl}) !${old ? ` ${old.name} est remercié.` : ""}\n${ROLES[r.role].desc}`);
}
async function cmdFire(env, u, args) {
  const role = ROLE_KEYS.find((k) => norm(ROLES[k].name).includes(norm(args[0] || "")) || k === norm(args[0] || ""));
  if (!role || !u.crew.officers[role]) return env.say("❓ Précise le rôle : `pirate renvoyer canonnier` (voir `pirate equipage`).");
  const o = u.crew.officers[role];
  delete u.crew.officers[role];
  addMorale(u, -5);
  await saveUser(env.usersData, env.uid, u);
  return env.say(`👋 ${o.name} quitte ton navire.`);
}
function cmdCrew(u) {
  const S = derive(u);
  const out = [head("👥", "ÉQUIPAGE"), `🧑‍✈️ Marins : ${u.crew.sailors}/${S.crewCap}`, `💪 Moral : ${bar(u.crew.morale, S.moraleMax, 8, "xp")} ${Math.round(u.crew.morale)}/${S.moraleMax}`, `💰 Solde due : ${fmt(u.crew.unpaid)} or (${fmt(wagePerDay(u))}/jour)`, section("Officiers")];
  for (const k of ROLE_KEYS) {
    const o = u.crew.officers[k];
    out.push(o ? `${ROLES[k].emoji} ${o.name} — ${ROLES[k].name} Niv.${o.lvl}` : `${ROLES[k].emoji} ${ROLES[k].name} — (poste vacant) ${ROLES[k].desc}`);
  }
  out.push("", "👉 `pirate taverne` pour recruter • `pirate renvoyer <rôle>`");
  return out.join("\n");
}
async function cmdRumors(env, u) {
  if (u.gold < 10) return env.say("💸 Il faut payer 10 or pour délier les langues.");
  u.gold -= 10;
  emit(u, "tavern", u.loc);
  const seed = hourSeed();
  const best = PORT_LIST.flatMap((p) => GOOD_IDS.map((g) => ({ p, g, v: goodPrice(p.id, g, seed) / GOODS[g].base }))).sort((a, b) => b.v - a.v)[0];
  const cheap = PORT_LIST.flatMap((p) => GOOD_IDS.map((g) => ({ p, g, v: goodPrice(p.id, g, seed) / GOODS[g].base }))).sort((a, b) => a.v - b.v)[0];
  const out = [`🍺 ${PORT[u.loc].barman} se penche vers toi :`, pick(RUMORS), "", `💡 « En ce moment, ${GOODS[best.g].emoji} ${GOODS[best.g].name} se vend à prix d'or à ${best.p.name}... et ${GOODS[cheap.g].emoji} ${GOODS[cheap.g].name} est bradé à ${cheap.p.name}. »`];
  out.push(...storyTick(u));
  await saveUser(env.usersData, env.uid, u);
  return env.say(out.join("\n"));
}
async function cmdDice(env, u, args) {
  const bet = parseInt(args[0], 10);
  if (!bet || bet < 10) return env.say("🎲 Usage : `pirate des <mise>` (minimum 10 or).");
  if (bet > u.gold) return env.say("💸 Tu n'as pas assez d'or.");
  if (bet > Math.max(100, u.gold * 0.3)) return env.say("🎲 Le tavernier refuse les mises supérieures à 30% de ta bourse.");
  const me = rand(1, 6) + rand(1, 6);
  const them = rand(1, 6) + rand(1, 6);
  let msg = `🎲 Tu fais ${me}, ton adversaire fait ${them}. `;
  if (me > them) { addGold(u, bet); msg += `Tu gagnes ${fmt(bet)} or ! 🎉`; }
  else if (me < them) { u.gold -= bet; msg += `Tu perds ${fmt(bet)} or...`; }
  else msg += "Égalité, personne ne gagne.";
  await saveUser(env.usersData, env.uid, u);
  return env.say(msg);
}

/* ─────────────────────────── 23. MARCHÉ ─────────────────────────── */
function marketText(u) {
  const p = PORT[u.loc];
  const S = derive(u);
  const out = [head("⚖️", `MARCHÉ — ${p.name}`), `${FACTIONS[p.faction].emoji} Taxe ${Math.round(FACTIONS[p.faction].tax * 100)}% • 💰 ${fmt(u.gold)} or • 📦 ${cargoUsed(u)}/${S.cargoCap}`, ""];
  GOOD_IDS.forEach((id, i) => {
    const g = GOODS[id];
    const tag = p.prod.includes(id) ? "🟢 bradé" : p.dem.includes(id) ? "🔴 très demandé" : "";
    const stock = u.cargo[id] ? ` [cale: ${u.cargo[id]}]` : "";
    out.push(`${numE(i + 1) === `【${i + 1}】` ? `${i + 1}.` : numE(i + 1)} ${g.emoji} ${g.name}${g.contraband ? " ☠️" : ""} — Achat ${fmt(buyPrice(u, u.loc, id))} • Vente ${fmt(sellPrice(u, u.loc, id))} ${tag}${stock}`);
  });
  out.push("", `🍖 Vivres : 2 or l'unité (stock ${u.food}/${S.foodCap})  •  🍾 Rhum : 4 or (stock ${u.rum}/${S.foodCap})`);
  out.push("↩️ Réponds : `a <n> [qté]` pour acheter, `v <n> [qté|tout]` pour vendre.", "ou `pirate acheter <n> [qté]` • `pirate vendre <n> [qté|tout]` • `pirate vivres <n>` • `pirate rhum <n>`");
  return out.join("\n");
}
function findGood(q) {
  const t = norm(q);
  if (/^\d+$/.test(t)) return GOOD_IDS[parseInt(t, 10) - 1] || null;
  return GOOD_IDS.find((id) => id === t || norm(GOODS[id].name).includes(t)) || null;
}
async function cmdBuy(env, u, args) {
  const id = findGood(args[0] || "");
  if (!id) return env.say("❓ Bien inconnu. Tape `pirate marche`.");
  const S = derive(u);
  const price = buyPrice(u, u.loc, id);
  const g = GOODS[id];
  let q = args[1] === "max" ? 9999 : Math.max(1, parseInt(args[1] || "1", 10) || 1);
  q = Math.min(q, Math.floor(cargoFree(u) / g.weight), Math.floor(u.gold / price));
  if (q <= 0) return env.say(cargoFree(u) < g.weight ? "📦 Ta cale est pleine !" : `💸 Il te faut ${fmt(price)} or par unité.`);
  u.gold -= q * price;
  addGood(u, id, q);
  u.st.trades++;
  emit(u, "trade", null);
  const lines = [`✅ Achat : ${g.emoji} ${g.name} ×${q} pour ${fmt(q * price)} or (${fmt(price)}/u)`, `📦 Cale ${cargoUsed(u)}/${S.cargoCap} • 💰 ${fmt(u.gold)} or`, ...storyTick(u)];
  await saveUser(env.usersData, env.uid, u);
  return env.say(lines.join("\n"));
}
async function cmdSell(env, u, args) {
  if (norm(args[0] || "") === "tout" || norm(args[0] || "") === "tous") {
    if (!Object.keys(u.cargo).length) return env.say("📦 Ta cale est vide.");
    let total = 0;
    for (const id of Object.keys(u.cargo)) total += u.cargo[id] * sellPrice(u, u.loc, id);
    const n = Object.keys(u.cargo).length;
    u.cargo = {};
    addGold(u, total);
    u.st.trades += n;
    for (let i = 0; i < n; i++) emit(u, "trade", null);
    await saveUser(env.usersData, env.uid, u);
    return env.say(`💰 Toute ta cargaison est vendue : +${fmt(total)} or !`);
  }
  const id = findGood(args[0] || "");
  if (!id) return env.say("❓ Bien inconnu. Tape `pirate marche`.");
  if (!u.cargo[id]) return env.say("📦 Tu n'as pas ce bien en cale.");
  const g = GOODS[id];
  const p = PORT[u.loc];
  let q = args[1] === "tout" || !args[1] ? u.cargo[id] : Math.min(u.cargo[id], Math.max(1, parseInt(args[1], 10) || 1));
  const lines = [];
  if (g.contraband && FACTIONS[p.faction].enforce > 0 && chance(25 * FACTIONS[p.faction].enforce)) {
    addGood(u, id, -q);
    const fine = Math.min(u.gold, Math.round(q * g.base * 0.4));
    u.gold -= fine;
    addBounty(u, 60);
    await saveUser(env.usersData, env.uid, u);
    return env.say(sysWin(["🚨 INSPECTION DOUANIÈRE !", `La Marine confisque ${g.emoji} ${g.name} ×${q}`, `💸 Amende : ${fmt(fine)} or • 📜 Prime +60`]));
  }
  const price = sellPrice(u, u.loc, id);
  addGood(u, id, -q);
  addGold(u, q * price);
  u.st.trades++;
  emit(u, "trade", null);
  lines.push(`💰 Vente : ${g.emoji} ${g.name} ×${q} → +${fmt(q * price)} or (${fmt(price)}/u)`, ...storyTick(u));
  await saveUser(env.usersData, env.uid, u);
  return env.say(lines.join("\n"));
}
async function cmdProvisions(env, u, args, kind) {
  const S = derive(u);
  const unit = kind === "food" ? 2 : 4;
  const have = kind === "food" ? u.food : u.rum;
  let q = args[0] === "max" ? 9999 : parseInt(args[0], 10);
  if (!q || q < 1) return env.say(`${kind === "food" ? "🍖" : "🍾"} Usage : \`pirate ${kind === "food" ? "vivres" : "rhum"} <quantité|max>\` (${unit} or l'unité, stock ${have}/${S.foodCap})`);
  q = Math.min(q, S.foodCap - have, Math.floor(u.gold / unit));
  if (q <= 0) return env.say("🚫 Soit la cambuse est pleine, soit tu n'as plus d'or.");
  u.gold -= q * unit;
  if (kind === "food") u.food += q; else u.rum += q;
  await saveUser(env.usersData, env.uid, u);
  return env.say(`${kind === "food" ? "🍖" : "🍾"} +${q} ${kind === "food" ? "vivres" : "rhum"} chargés (-${fmt(q * unit)} or). Stock : ${kind === "food" ? u.food : u.rum}/${S.foodCap}`);
}

/* ─────────────────────────── 24. CHANTIER NAVAL ─────────────────────────── */
const repairCost = (u) => {
  const S = derive(u);
  const missing = S.maxHull - u.ship.hull;
  const sails = 100 - u.ship.sails;
  return Math.round(missing * (0.8 + S.sh.tier * 0.5) + sails * (2 + S.sh.tier * 2));
};
function yardText(u) {
  const S = derive(u);
  const sh = S.sh;
  const p = PORT[u.loc];
  const out = [head("⚒️", `CHANTIER — ${p.name}`), `${p.yard} t'accueille sur le quai.`, `${sh.emoji} ${bold(u.ship.name)} (${sh.name})`, line("⚓", u.ship.hull, S.maxHull, "hp", 10), `⛵ Voiles ${Math.round(u.ship.sails)}% • 💰 ${fmt(u.gold)} or`];
  out.push(`🛠️ Réparation complète : ${fmt(repairCost(u))} or → \`pirate reparer\``);
  const cn = u.ship.cannon;
  out.push(section("Améliorations"));
  out.push(`💣 Canons : ${CANNONS[cn].name} (${S.dmgGun} dégâts) ${cn < 5 ? `→ ${CANNONS[cn + 1].name} : ${fmt(CANNONS[cn + 1].price * sh.guns)} or` : "(MAX)"}  \`ameliorer canons\``);
  out.push(`🛡️ Blindage : ${u.ship.plating}/5 ${u.ship.plating < 5 ? `→ ${fmt(PLATING_PRICE[u.ship.plating])} or` : "(MAX)"}  \`ameliorer blindage\``);
  out.push(`⛵ Voiles : ${u.ship.sailT}/5 ${u.ship.sailT < 5 ? `→ ${fmt(SAIL_PRICE[u.ship.sailT])} or` : "(MAX)"}  \`ameliorer voiles\``);
  out.push(`📦 Cales : ${u.ship.holdT}/5 ${u.ship.holdT < 5 ? `→ ${fmt(HOLD_PRICE[u.ship.holdT])} or` : "(MAX)"}  \`ameliorer cale\``);
  out.push(section("Munitions (stock max 200)"));
  for (const k of AMMO_KEYS) out.push(`${AMMO[k].emoji} ${AMMO[k].name} — ${AMMO[k].price} or • ${AMMO[k].desc} (stock ${u.ammo[k]})`);
  out.push("👉 `pirate munitions <boulet|rame|mitraille|incendiaire> <qté>`");
  out.push(section("Figures de proue"));
  Object.entries(FIGUREHEADS).forEach(([id, f], i) => out.push(`${i + 1}. ${f.emoji} ${f.name} — ${fmt(f.price)} or — ${f.desc}${u.ship.figure === id ? " ✔️" : ""}`));
  out.push("👉 `pirate figure <n>`");
  out.push(section("Navires à vendre (reprise de l'ancien : 50%)"));
  SHIP_LIST.forEach((s, i) => {
    if (s[0] === "fantome") return;
    out.push(`${i + 1}. ${s[2]} ${s[1]} — Niv.${s[3]} — ${fmt(s[4])} or — ⚓${s[5]} 💣${s[6]} 👥${s[7]} 📦${s[8]} ⛵${s[9]}${u.ship.id === s[0] ? " ✔️" : ""}`);
  });
  out.push("👉 `pirate navire <n>` • `pirate nommer <nom>`");
  return out.join("\n");
}
async function cmdRepair(env, u) {
  const c = repairCost(u);
  if (c <= 0) return env.say("🛠️ Ton navire est en parfait état !");
  const S = derive(u);
  if (u.gold < c) {
    const per = c / Math.max(1, (S.maxHull - u.ship.hull) + (100 - u.ship.sails));
    const afford = Math.floor(u.gold / Math.max(0.5, per));
    if (afford <= 0) return env.say(`💸 La réparation coûte ${fmt(c)} or. Tu n'as pas assez.`);
    u.ship.hull = Math.min(S.maxHull, u.ship.hull + afford);
    u.gold = 0;
    await saveUser(env.usersData, env.uid, u);
    return env.say(`🛠️ Réparations partielles avec ton dernier or : +${fmt(afford)} de coque.`);
  }
  u.gold -= c;
  u.ship.hull = S.maxHull;
  u.ship.sails = 100;
  await saveUser(env.usersData, env.uid, u);
  return env.say(sysWin([`🛠️ ${PORT[u.loc].yard} remet ton navire à neuf !`, `⚓ Coque : ${fmt(S.maxHull)}/${fmt(S.maxHull)} • ⛵ Voiles 100%`, `💰 -${fmt(c)} or`]));
}
async function cmdUpgrade(env, u, args) {
  const k = norm(args[0] || "");
  const S = derive(u);
  let cost, label, apply;
  if (["canons", "canon", "batterie"].includes(k)) {
    if (u.ship.cannon >= 5) return env.say("💣 Tes canons sont déjà au maximum !");
    cost = CANNONS[u.ship.cannon + 1].price * S.sh.guns;
    label = `${CANNONS[u.ship.cannon + 1].name} ×${S.sh.guns}`;
    apply = () => { u.ship.cannon++; };
  } else if (["blindage", "coque", "armure"].includes(k)) {
    if (u.ship.plating >= 5) return env.say("🛡️ Blindage déjà au maximum !");
    cost = PLATING_PRICE[u.ship.plating];
    label = `Blindage niveau ${u.ship.plating + 1}`;
    apply = () => { u.ship.plating++; u.ship.hull = Math.min(derive(u).maxHull, u.ship.hull + Math.round(S.sh.hull * 0.08)); };
  } else if (["voiles", "voile", "gréement", "greement"].includes(k)) {
    if (u.ship.sailT >= 5) return env.say("⛵ Voiles déjà au maximum !");
    cost = SAIL_PRICE[u.ship.sailT];
    label = `Voiles niveau ${u.ship.sailT + 1}`;
    apply = () => { u.ship.sailT++; };
  } else if (["cale", "cales", "soute"].includes(k)) {
    if (u.ship.holdT >= 5) return env.say("📦 Cales déjà au maximum !");
    cost = HOLD_PRICE[u.ship.holdT];
    label = `Cales renforcées niveau ${u.ship.holdT + 1}`;
    apply = () => { u.ship.holdT++; };
  } else return env.say("🔧 Usage : `pirate ameliorer <canons|blindage|voiles|cale>`");
  if (u.gold < cost) return env.say(`💸 ${label} coûte ${fmt(cost)} or (il te manque ${fmt(cost - u.gold)}).`);
  u.gold -= cost;
  apply();
  await saveUser(env.usersData, env.uid, u);
  return env.say(sysWin([`⚒️ ${label} installé !`, `💰 -${fmt(cost)} or`]));
}
async function cmdAmmo(env, u, args) {
  const k = AMMO_KEYS.find((x) => x === norm(args[0] || "") || norm(AMMO[x].name).includes(norm(args[0] || "")) && norm(args[0] || "").length >= 3);
  let q = parseInt(args[1], 10);
  if (!k || !q || q < 1) return env.say("💣 Usage : `pirate munitions <boulet|rame|mitraille|incendiaire> <quantité>`");
  q = Math.min(q, 200 - u.ammo[k], Math.floor(u.gold / AMMO[k].price));
  if (q <= 0) return env.say("🚫 Stock plein (200) ou plus assez d'or.");
  u.gold -= q * AMMO[k].price;
  u.ammo[k] += q;
  await saveUser(env.usersData, env.uid, u);
  return env.say(`${AMMO[k].emoji} +${q} ${AMMO[k].name.toLowerCase()} (-${fmt(q * AMMO[k].price)} or). Stock : ${u.ammo[k]}`);
}
async function cmdFigure(env, u, args) {
  const ids = Object.keys(FIGUREHEADS);
  const id = ids[parseInt(args[0], 10) - 1];
  if (!id) return env.say("❓ Choisis un numéro dans `pirate chantier`.");
  const f = FIGUREHEADS[id];
  if (u.ship.figure === id) return env.say("✔️ Cette figure de proue est déjà installée.");
  if (u.gold < f.price) return env.say(`💸 ${f.name} coûte ${fmt(f.price)} or.`);
  u.gold -= f.price;
  u.ship.figure = id;
  await saveUser(env.usersData, env.uid, u);
  return env.say(sysWin([`${f.emoji} ${f.name} orne désormais ta proue !`, f.desc]));
}
async function cmdBuyShip(env, u, args) {
  const s = SHIP_LIST[parseInt(args[0], 10) - 1];
  if (!s || s[0] === "fantome") return env.say("❓ Choisis un numéro de navire dans `pirate chantier`.");
  if (s[0] === u.ship.id) return env.say("⛵ Tu possèdes déjà ce navire.");
  if (u.level < s[3]) return env.say(`🔒 Niveau ${s[3]} requis pour ${s[1]}.`);
  const old = SHIPS[u.ship.id];
  const trade = Math.round(old.price * 0.5);
  const cost = s[4] - trade;
  if (norm(args[1] || "") !== "oui") return env.say(`${s[2]} ${bold(s[1])} : ${fmt(s[4])} or (reprise de ${old.name} : ${fmt(trade)} or) → ${bold(fmt(cost) + " or")}\nTes améliorations de canons/blindage/voiles sont conservées.\nConfirme avec : \`pirate navire ${args[0]} oui\``);
  if (u.gold < cost) return env.say(`💸 Il te manque ${fmt(cost - u.gold)} or.`);
  u.gold -= cost;
  u.ship.id = s[0];
  u.ship.hull = derive(u).maxHull;
  u.ship.sails = 100;
  await saveUser(env.usersData, env.uid, u);
  return env.say(sysWin([`${s[2]} ${s[1]} est à toi, Capitaine !`, `Équipage max : ${s[7]} • Canons : ${s[6]} • Cale : ${s[8]}`, `💰 -${fmt(cost)} or`]));
}
async function cmdRename(env, u, args) {
  const name = args.join(" ").slice(0, 28).trim();
  if (name.length < 3) return env.say("✏️ Usage : `pirate nommer <nom du navire>` (3 à 28 caractères).");
  u.ship.name = name;
  await saveUser(env.usersData, env.uid, u);
  return env.say(`✏️ Ton navire s'appelle désormais ${bold(name)} !`);
}

/* ─────────────────────────── 25. BANQUE & GRÂCE ─────────────────────────── */
async function cmdBank(env, u, args) {
  const t = Date.now();
  if (u.lastBank && u.bank > 0) {
    const days = Math.min(5, Math.floor((t - u.lastBank) / 86400000));
    if (days > 0) {
      const interest = Math.min(2000, Math.round(u.bank * 0.01 * days));
      u.bank += interest;
      u.lastBank = u.lastBank + days * 86400000;
    }
  } else u.lastBank = t;
  const sub = norm(args[0] || "");
  if (sub === "depot" || sub === "deposer") {
    const n = args[1] === "tout" ? u.gold : parseInt(args[1], 10);
    if (!n || n < 1 || n > u.gold) return env.say("🏦 Usage : `pirate banque depot <montant|tout>`");
    u.gold -= n;
    u.bank += n;
    if (!u.lastBank) u.lastBank = t;
    await saveUser(env.usersData, env.uid, u);
    return env.say(`🏦 ${fmt(n)} or déposés en lieu sûr (à l'abri des pillards et des naufrages). Solde : ${fmt(u.bank)}`);
  }
  if (sub === "retrait" || sub === "retirer") {
    const n = args[1] === "tout" ? u.bank : parseInt(args[1], 10);
    if (!n || n < 1 || n > u.bank) return env.say("🏦 Usage : `pirate banque retrait <montant|tout>`");
    u.bank -= n;
    u.gold += n;
    await saveUser(env.usersData, env.uid, u);
    return env.say(`🏦 ${fmt(n)} or retirés. Solde : ${fmt(u.bank)}`);
  }
  await saveUser(env.usersData, env.uid, u);
  return env.say([head("🏦", "BANQUE"), `💰 Sur toi : ${fmt(u.gold)} or`, `🏦 En banque : ${fmt(u.bank)} or (intérêt 1% par jour, max 2 000)`, "", "L'or en banque est protégé des raids et des naufrages.", "👉 `pirate banque depot <n|tout>` • `pirate banque retrait <n|tout>`"].join("\n"));
}
async function cmdPardon(env, u) {
  const p = PORT[u.loc];
  if (FACTIONS[p.faction].enforce === 0) return env.say("🏴‍☠️ Seuls les ports de la Marine et des marchands délivrent des grâces.");
  if (u.bounty <= 0) return env.say("🟢 Tu n'as aucun avis de recherche.");
  const cost = Math.round(u.bounty * 2.5);
  if (u.gold < cost) return env.say(`💸 Le Gouverneur exige ${fmt(cost)} or pour effacer ta prime de ${fmt(u.bounty)}.`);
  u.gold -= cost;
  u.bounty = 0;
  await saveUser(env.usersData, env.uid, u);
  return env.say(sysWin(["📜 Lettre de grâce signée !", `💰 -${fmt(cost)} or`, "Ta prime est effacée."]));
}

/* ─────────────────────────── 26. MISSIONS DE LA CAPITAINERIE ─────────────────────────── */
function missionOffers(u) {
  const day = Math.floor(now() / 86400000);
  const r = seededRand(`${u.loc}|mis|${day}`);
  const p = PORT[u.loc];
  const out = [];
  const tier = p.tier;
  for (let i = 0; i < 3; i++) {
    const id = `${u.loc}-${day}-${i}`;
    const kind = ["sink", "deliver", "discover", "monster", "smuggle", "sink"][Math.floor(r() * 6)];
    const m = { id, from: u.loc, prog: 0 };
    const mult = 1 + tier * 0.9;
    if (kind === "sink") {
      const cat = ["pirate", "merchant", "navy"][Math.floor(r() * 3)];
      const n = 2 + Math.floor(r() * 3);
      Object.assign(m, { type: "sink", target: cat, n, title: `Chasse aux ${{ pirate: "pirates", merchant: "marchands", navy: "navires de la Marine" }[cat]}`, desc: `Couler ${n} ${{ pirate: "navires pirates", merchant: "navires marchands", navy: "navires de la Marine" }[cat]}.`, rew: { gold: Math.round(350 * n * mult), xp: Math.round(60 * n * mult), rep: 6 * n } });
    } else if (kind === "deliver" || kind === "smuggle") {
      const goods = kind === "smuggle" ? ["poudre", "ivoire"] : GOOD_IDS.filter((g) => !GOODS[g].contraband);
      const g = goods[Math.floor(r() * goods.length)];
      const dests = PORT_LIST.filter((x) => x.id !== u.loc && (kind === "smuggle" ? true : true));
      const d = dests[Math.floor(r() * dests.length)];
      const n = 4 + Math.floor(r() * 8);
      const value = GOODS[g].base * n;
      Object.assign(m, { type: kind, target: g, to: d.id, n, title: kind === "smuggle" ? `Contrebande vers ${d.name}` : `Livraison vers ${d.name}`, desc: `Livrer ${n} ${GOODS[g].emoji} ${GOODS[g].name} à ${d.name} (${kind === "smuggle" ? "sans te faire prendre !" : "tu dois avoir la cargaison en cale"}).`, rew: { gold: Math.round(value * (kind === "smuggle" ? 2.6 : 1.7) + portDist(u.loc, d.id) * 6), xp: Math.round(70 * mult), rep: 8 } });
    } else if (kind === "discover") {
      const n = 2 + Math.floor(r() * 2);
      Object.assign(m, { type: "discover", target: "any", n, title: "Cartographe en herbe", desc: `Découvrir ${n} îles inconnues en mer.`, rew: { gold: Math.round(500 * n * mult), xp: Math.round(90 * n * mult), rep: 10 } });
    } else {
      Object.assign(m, { type: "sink", target: "monster", n: 1, title: "Terreur des mers", desc: "Couler un monstre marin (serpent, kraken...).", rew: { gold: Math.round(1200 * mult), xp: Math.round(220 * mult), rep: 25 } });
    }
    out.push(m);
  }
  return out.filter((m) => !u.missionsDone[m.id] && !u.missions.some((x) => x.id === m.id));
}
function missionsText(u) {
  const out = [head("📜", "CAPITAINERIE")];
  out.push(`${PORT[u.loc].master} te salue.`);
  out.push(section(`Contrats en cours (${u.missions.length}/3)`));
  if (!u.missions.length) out.push("— aucun —");
  u.missions.forEach((m, i) => out.push(`${numE(i + 1)} ${m.prog >= m.n ? "✅" : "🔸"} ${bold(m.title)} (${PORT[m.from].name})\n    ${m.desc}\n    ${m.type === "deliver" || m.type === "smuggle" ? `📦 ${Math.min(u.cargo[m.target] || 0, m.n)}/${m.n} en cale` : `Progression : ${m.prog}/${m.n}`} — 🎁 ${fmt(m.rew.gold)} or, ${fmt(m.rew.xp)} XP`));
  out.push(section("Nouveaux contrats ici"));
  const offers = missionOffers(u);
  if (!offers.length) out.push("— plus de contrat aujourd'hui, reviens demain —");
  offers.forEach((m, i) => out.push(`${numE(i + 1)} ${bold(m.title)}\n    ${m.desc}\n    🎁 ${fmt(m.rew.gold)} or, ${fmt(m.rew.xp)} XP, ${m.rew.rep} renommée`));
  out.push("", "👉 `pirate accepter <n>` • `pirate rendre` • `pirate abandonner <n>`");
  return out.join("\n");
}
async function cmdAccept(env, u, args) {
  const offers = missionOffers(u);
  const m = offers[parseInt(args[0] || "1", 10) - 1];
  if (!m) return env.say("❓ Aucun contrat avec ce numéro. Tape `pirate missions`.");
  if (u.missions.length >= 3) return env.say("📜 Tu as déjà 3 contrats en cours.");
  u.missions.push(m);
  await saveUser(env.usersData, env.uid, u);
  return env.say(sysWin([`📜 Contrat accepté : ${m.title}`, m.desc, `🎁 ${fmt(m.rew.gold)} or, ${fmt(m.rew.xp)} XP`]));
}
async function cmdTurnIn(env, u) {
  const out = [];
  const keep = [];
  for (const m of u.missions) {
    let done = false;
    if (m.type === "deliver" || m.type === "smuggle") {
      if (u.loc === m.to && (u.cargo[m.target] || 0) >= m.n) {
        const p = PORT[u.loc];
        if (m.type === "smuggle" && FACTIONS[p.faction].enforce > 0 && chance(30 * FACTIONS[p.faction].enforce)) {
          addGood(u, m.target, -m.n);
          addBounty(u, 80);
          out.push(`🚨 ${m.title} : la Marine fouille ta cale et confisque la contrebande ! Prime +80. Contrat échoué.`);
          u.missionsDone[m.id] = true;
          continue;
        }
        addGood(u, m.target, -m.n);
        done = true;
      }
    } else if (m.prog >= m.n && u.loc === m.from) done = true;
    if (!done) { keep.push(m); continue; }
    out.push(`✅ ${bold(m.title)} accompli !`, `🎁 💰 ${fmt(m.rew.gold)} or • ✨ ${fmt(m.rew.xp)} XP • 🏅 +${m.rew.rep} renommée`);
    addGold(u, m.rew.gold);
    out.push(...gainXp(u, m.rew.xp), ...addRep(u, m.rew.rep));
    u.missionsDone[m.id] = true;
  }
  u.missions = keep;
  if (!out.length) return env.say("📜 Aucun contrat à rendre ici. (Livraisons : au port de destination avec la cargaison. Autres : au port d'origine.)");
  out.push(...storyTick(u));
  await saveUser(env.usersData, env.uid, u);
  return env.say(out.join("\n"));
}
async function cmdAbandon(env, u, args) {
  const m = u.missions[parseInt(args[0], 10) - 1];
  if (!m) return env.say("❓ Usage : `pirate abandonner <n>`");
  u.missions = u.missions.filter((x) => x !== m);
  await saveUser(env.usersData, env.uid, u);
  return env.say(`🗑️ Contrat « ${m.title} » abandonné.`);
}

/* ─────────────────────────── 27. TRÉSOR ─────────────────────────── */
function cmdTreasure(u) {
  const out = [head("🗺️", "CARTE AU TRÉSOR")];
  out.push(`🧩 Fragments : ${u.map.pieces}/3`);
  if (u.map.target) out.push(`✨ Carte complète : ${CLUES[u.map.target]}`, `📍 Trouve l'île, puis tape \`pirate creuser\` (tu es à ${PORT[u.loc].name}).`);
  else out.push("Récupère 3 fragments (bouteilles, épaves, monstres, légendes...) pour révéler un trésor.");
  out.push(`💎 Trésors déterrés : ${u.st.treasures}`);
  return out.join("\n");
}
async function cmdDig(env, u) {
  if (u.voyage) return env.say("🧭 Tu es en mer !");
  if (!u.map.target) return env.say("🗺️ Tu n'as pas de carte complète. Récupère 3 fragments !");
  if (u.map.target !== u.loc) return env.say(`🧭 Ce n'est pas le bon endroit... L'indice : ${CLUES[u.map.target]}`);
  if (u.food < Math.ceil(crewTotal(u) * 0.3)) return env.say("🍖 Pas assez de vivres pour une expédition.");
  const cons = consume(u, 1);
  const out = [head("⛏️", "CHASSE AU TRÉSOR"), `Tes hommes creusent à ${PORT[u.loc].name}...`, ...cons];
  if (chance(40)) {
    const guards = rand(6, 10) + PORT[u.loc].tier * 4;
    const my = u.crew.sailors * (0.8 + u.crew.morale / 250) * (1 + 0.03 * offLvl(u, "bosco")) * (1 + 0.02 * u.level);
    const r = my / guards;
    const medic = 1 - Math.min(0.6, 0.03 * offLvl(u, "medecin"));
    out.push(`💀 Des squelettes gardiens surgissent du sable ! (${guards} contre ta force ${Math.round(my)})`);
    if (Math.random() > Math.pow(r, 1.5) / (Math.pow(r, 1.5) + 1)) {
      const lost = Math.min(u.crew.sailors - 1, Math.round(u.crew.sailors * 0.35 * medic));
      u.crew.sailors -= lost;
      addMorale(u, -10);
      out.push(`🩸 Les squelettes repoussent ton équipage : ${lost} marin(s) perdus. Le trésor reste enterré... réessaie !`);
      await saveUser(env.usersData, env.uid, u);
      return env.say(out.join("\n"));
    }
    const lost = Math.min(u.crew.sailors - 1, Math.round(u.crew.sailors * 0.08 * medic));
    u.crew.sailors -= lost;
    out.push(`⚔️ Tes marins brisent les gardiens (${lost} perte(s)) !`);
  }
  const gold = Math.round((2500 + u.level * 700 + PORT[u.loc].tier * 1500) * rf(0.8, 1.4));
  addGold(u, gold);
  out.push("", sysWin([`💎 ${bold("TRÉSOR DÉTERRÉ")} !`, `💰 +${fmt(gold)} or`]));
  const free = cargoFree(u);
  if (free >= 6) { const g = pick(["perles", "or", "soie"]); const q = rand(3, 6); addGood(u, g, q); out.push(`📦 ${GOODS[g].emoji} ${GOODS[g].name} ×${q}`); }
  const missing = Object.keys(RELICS).filter((r) => !u.relics.includes(r));
  if (missing.length && chance(40)) { const r = pick(missing); u.relics.push(r); out.push(`${RELICS[r].emoji} ${bold("RELIQUE")} : ${RELICS[r].name} — ${RELICS[r].desc}`); }
  u.map.target = null;
  u.st.treasures++;
  emit(u, "treasure", null);
  const xp = 200 + u.level * 40;
  out.push(`✨ +${fmt(xp)} XP`, ...gainXp(u, xp), ...addRep(u, 20), ...storyTick(u));
  await saveUser(env.usersData, env.uid, u);
  return env.say(out.join("\n"));
}

/* ─────────────────────────── 28. PROFIL, NAVIRE, CARTE, DIVERS ─────────────────────────── */
function profileText(u) {
  const S = derive(u);
  const rk = repRank(u);
  const need = u.level >= MAX_LEVEL ? 1 : xpNeed(u.level);
  const p = PORT[u.loc];
  const out = [
    head("🏴‍☠️", "CAPITAINE"),
    `${bold(u.name)}${u.title ? ` — « ${u.title} »` : ""}`,
    `🏅 ${rk.name} • Niveau ${u.level} • Jour ${u.day}`,
    line("✨", u.level >= MAX_LEVEL ? 1 : u.xp, need, "xp", 8),
    `💰 Or : ${fmt(u.gold)} • 🏦 Banque : ${fmt(u.bank)}`,
    `📜 Prime : ${fmt(u.bounty)} — ${bountyLabel(u.bounty)}`,
    `📍 ${p.emoji} ${p.name} (${FACTIONS[p.faction].emoji} ${FACTIONS[p.faction].name})${u.voyage ? " — 🧭 en mer" : ""}`,
    section("Navire"),
    `${S.sh.emoji} ${bold(u.ship.name)} — ${S.sh.name}`,
    line("⚓", u.ship.hull, S.maxHull, "hp", 10),
    `💣 ${S.guns}× ${CANNONS[u.ship.cannon].name} • 🛡️ Blindage ${S.armor} • ⛵ Vitesse ${S.speed.toFixed(1)}`,
    `📦 Cale ${cargoUsed(u)}/${S.cargoCap} • 🍖 ${u.food} vivres • 🍾 ${u.rum} rhum`,
    `👥 ${u.crew.sailors}/${S.crewCap} marins • 💪 Moral ${Math.round(u.crew.morale)}/${S.moraleMax}`,
    `💣 Munitions : ${AMMO_KEYS.map((k) => `${AMMO[k].emoji}${u.ammo[k]}`).join(" ")}`,
  ];
  const offs = Object.values(u.crew.officers).map((o) => `${ROLES[o.role].emoji}${o.name.split(" ")[0]} N${o.lvl}`);
  out.push(`🎖️ Officiers : ${offs.length ? offs.join(", ") : "aucun"}`);
  if (u.relics.length) out.push(`🔮 Reliques : ${u.relics.map((r) => RELICS[r].emoji + RELICS[r].name).join(", ")}`);
  const st = STORY[u.story.ch];
  out.push(section("Histoire"));
  out.push(st ? `📖 Chapitre ${st.id} : ${st.title} (${Math.min(u.story.p, st.obj.n || 1)}/${st.obj.n || 1})\n    ${st.text}` : "🏆 Histoire terminée !");
  out.push(`🗺️ Fragments : ${u.map.pieces}/3${u.map.target ? " (carte complète !)" : ""}`);
  out.push(`📈 Victoires ${u.st.wins} • Navires coulés ${u.st.sunk} • Capturés ${u.st.captured} • Naufrages ${u.st.wrecks} • Sauvetages ${u.st.rescues}`);
  return out.join("\n");
}
function portText(u) {
  const p = PORT[u.loc];
  const f = FACTIONS[p.faction];
  const out = [head(p.emoji, p.name), `${f.emoji} ${f.name} • Palier de danger ${p.tier + 1}`, `📖 ${p.desc}`, section("Personnages"), `🧑‍✈️ ${p.master} (capitainerie)`, `🍺 ${p.barman} (taverne)`, `⚒️ ${p.yard} (chantier)`];
  out.push(section("Économie"));
  out.push(`🟢 Produit : ${p.prod.map((g) => GOODS[g].emoji + GOODS[g].name).join(", ")}`);
  out.push(`🔴 Recherche : ${p.dem.map((g) => GOODS[g].emoji + GOODS[g].name).join(", ")}`);
  out.push(section("Services"));
  out.push("🍺 `taverne` • ⚖️ `marche` • ⚒️ `chantier` • 🏦 `banque` • 📜 `missions`" + (f.enforce > 0 ? " • 📜 `gracier`" : ""));
  if (f.enforce > 0 && u.bounty > 0) out.push(`⚠️ Ici, la loi te recherche : prime ${fmt(u.bounty)} !`);
  return out.join("\n");
}
function mapText(u) {
  const S = derive(u);
  const out = [head("🧭", "CARTE DES MERS")];
  PORT_LIST.forEach((p, i) => {
    const d = portDist(u.loc, p.id);
    const days = Math.max(1, Math.ceil(d / (S.speed * 2.2)));
    out.push(`${i + 1}. ${p.emoji} ${bold(p.name)} ${FACTIONS[p.faction].emoji} — danger ${p.tier + 1}${p.id === u.loc ? "  📍 ICI" : `  • ${Math.round(d)} lieues, ${days} j`}`);
  });
  out.push("", "👉 `pirate naviguer <n|nom>` pour appareiller.");
  return out.join("\n");
}
function shipText(u) {
  const S = derive(u);
  const out = [head(S.sh.emoji, u.ship.name), `${S.sh.name} — ${S.sh.desc}`, line("⚓", u.ship.hull, S.maxHull, "hp", 10), `⛵ Voiles : ${Math.round(u.ship.sails)}%`, section("Caractéristiques")];
  out.push(`💣 Batterie : ${S.guns}× ${CANNONS[u.ship.cannon].name} (${S.dmgGun}) → salve ~${fmt(S.volley)}`);
  out.push(`🛡️ Blindage ${S.armor} • ⛵ Vitesse ${S.speed.toFixed(1)} • 📦 Cale ${S.cargoCap} • 👥 Équipage max ${S.crewCap}`);
  out.push(`🛡️ Niveaux : blindage ${u.ship.plating}/5 • voiles ${u.ship.sailT}/5 • cales ${u.ship.holdT}/5`);
  const f = u.ship.figure && FIGUREHEADS[u.ship.figure];
  out.push(`🗿 Figure de proue : ${f ? `${f.emoji} ${f.name} (${f.desc})` : "aucune"}`);
  if (u.relics.length) { out.push(section("Reliques")); u.relics.forEach((r) => out.push(`${RELICS[r].emoji} ${RELICS[r].name} — ${RELICS[r].desc}`)); }
  return out.join("\n");
}
function cmdCargo(u) {
  const S = derive(u);
  const out = [head("📦", "CALE"), `Capacité : ${cargoUsed(u)}/${S.cargoCap}`];
  const keys = Object.keys(u.cargo);
  if (!keys.length) out.push("— vide —");
  for (const g of keys) out.push(`${GOODS[g].emoji} ${GOODS[g].name}${GOODS[g].contraband ? " ☠️" : ""} ×${u.cargo[g]} (~${fmt(sellPrice(u, u.loc, g))} or/u ici)`);
  return out.join("\n");
}
function cmdTalents(u) {
  const out = [head("🌟", "TALENTS DU CAPITAINE")];
  for (const id of TALENT_KEYS) {
    const t = TALENTS[id];
    out.push(`${u.talents.includes(id) ? "✅" : "🔒"} ${t.emoji} ${bold(t.name)} (Niv.${t.lvl}) — ${t.desc} • recharge ${t.cd} tours`);
  }
  out.push("", "Ils apparaissent automatiquement dans le menu de bataille.");
  return out.join("\n");
}
async function cmdRanking(env) {
  const all = await env.usersData.getAll();
  const rows = all.filter((x) => x.data && x.data.pirate).map((x) => x.data.pirate);
  rows.sort((a, b) => b.rep - a.rep || b.level - a.level);
  const out = [head("🏆", "CLASSEMENT DES CAPITAINES")];
  rows.slice(0, 10).forEach((r, i) => out.push(`${["🥇", "🥈", "🥉"][i] || `${i + 1}.`} ${r.name} — ${repRank(r).name} (🏅${fmt(r.rep)}) • Niv.${r.level} • ${SHIPS[r.ship.id].emoji}`));
  if (!rows.length) out.push("Aucun capitaine pour le moment.");
  return env.say(out.join("\n"));
}
function helpText() {
  return [
    head("🏴‍☠️", "PIRATES — AIDE"),
    sysWin(["Bâtis ta légende sur les mers !", "Navire • Équipage • Commerce • Trésors"]),
    "",
    section("Navigation & combat"),
    "🧭 carte • naviguer <n|nom> • continuer",
    "🎯 chasser [marchands|pirates|marine|monstres|fantomes]",
    "🔭 explorer — patrouille autour du port",
    "👑 legende [nom] — capitaines légendaires",
    "🏴‍☠️ piller @capitaine — raid contre un joueur",
    "🆘 secourir [remorque] — sauver un capitaine qui coule",
    section("Port"),
    "⚓ port • 🍺 taverne • recruter <n> • rumeurs • des <mise>",
    "⚖️ marche • acheter <n> [qté] • vendre <n|tout> • vivres <n> • rhum <n>",
    "⚒️ chantier • reparer • ameliorer <canons|blindage|voiles|cale>",
    "💣 munitions <type> <qté> • figure <n> • navire <n> • nommer <nom>",
    "🏦 banque • 📜 missions • accepter <n> • rendre • abandonner <n>",
    "🗺️ tresor • creuser • 📜 gracier",
    section("Capitaine"),
    "👤 capitaine • 🚢 bateau • 👥 equipage • renvoyer <rôle>",
    "📦 cale • 🌟 talents • 📖 histoire • 🏆 classement • ♻️ reset",
    "",
    "💡 En bataille : réponds au message avec le numéro de ton ordre.",
  ].join("\n");
}

module.exports = {
  CHD,
  inBattleMsg,
  askChoice,
  choiceReply,
  resume,
  portTier,
  battleTier,
  cmdSail,
  runVoyage,
  arrive,
  SEA_EVENTS,
  eventPool,
  seaEvent,
  flightChance,
  cmdHunt,
  cmdExplore,
  cmdContinue,
  cmdLegend,
  cmdRaid,
  seededRand,
  recruitsFor,
  cmdTavern,
  cmdRecruit,
  cmdFire,
  cmdCrew,
  cmdRumors,
  cmdDice,
  marketText,
  findGood,
  cmdBuy,
  cmdSell,
  cmdProvisions,
  repairCost,
  yardText,
  cmdRepair,
  cmdUpgrade,
  cmdAmmo,
  cmdFigure,
  cmdBuyShip,
  cmdRename,
  cmdBank,
  cmdPardon,
  missionOffers,
  missionsText,
  cmdAccept,
  cmdTurnIn,
  cmdAbandon,
  cmdTreasure,
  cmdDig,
  profileText,
  portText,
  mapText,
  shipText,
  cmdCargo,
  cmdTalents,
  cmdRanking,
  helpText,
};
