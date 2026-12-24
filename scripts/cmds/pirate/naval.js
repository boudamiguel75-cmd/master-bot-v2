"use strict";

/* Pirate — module « naval » (voir pirate.js) */

const { FIGHT_IDLE_MS, RESCUE_WINDOW_MS, HOOKS, rand, rf, chance, pick, clamp, fmt, now, norm, shuffle, bold, withLock, numE, head, section, sysWin, bar, pct, line, sendThread, timerEnv } = require("./core");
const { SHIP_LIST, SHIPS, CANNONS, AMMO, AMMO_KEYS, RELICS, GOODS, GOOD_IDS, PORT, TALENTS, ENEMY_TPL, LEGENDS } = require("./data");
const { loadUser, saveUser, normalizeUser, offLvl, derive, addGold, addBounty, addMorale, gainXp, addRep, cargoUsed, cargoFree, addGood, consume, emit, storyTick, addPiece } = require("./player");


/* ─────────────────────────── 16. ENNEMIS ─────────────────────────── */
const BATTLES = new Map(); /* uid -> bataille en cours */
const PRIZE_BY_TIER = [500, 2000, 6000, 18000, 50000, 140000, 300000];
/* Puissance de feu des ennemis par palier (équilibrage coque / canons) */
const ENEMY_FIRE = [1.2, 1.2, 1.5, 1.8, 2.2, 2.8, 3.2];

function makeEnemy(tpl, tier, opts = {}) {
  tier = clamp(tier, 0, 6);
  const base = SHIP_LIST[Math.min(tier, 6)];
  const m = tpl.m;
  const boss = !!opts.boss;
  const elite = !boss && !!opts.elite;
  const power = boss ? 1 : elite ? 1.0 : 0.85;
  const hull = Math.round(base[5] * m.hull * (elite ? 1.3 : 1) * (tier === 0 ? 0.85 : 1));
  const crew = Math.round(base[7] * m.crew * 0.7);
  const e = {
    id: tpl.id || opts.id || "ennemi", tpl, name: opts.name || tpl.name, emoji: tpl.emoji, cat: tpl.cat, tier,
    hull, maxHull: hull, armor: Math.round(base[10] * m.armor), guns: Math.round(base[6] * m.guns * 0.8 * (m.guns > 0 ? 1 : 0)),
    dmgGun: CANNONS[clamp(tier, 0, 5)].dmg * 0.85 * power * ENEMY_FIRE[tier], crew, maxCrew: crew, speed: base[9] * m.speed,
    sails: 100, morale: 100, boss, elite, tag: boss ? "BOSS" : elite ? "ÉLITE" : "", fire: null, charging: false, phase2: false,
    grappled: 0, special: tpl.special || null, loot: opts.loot || tpl.loot || [0, 0], legend: !!opts.legend,
  };
  if (e.guns === 0 && m.guns > 0) e.guns = 1;
  if (tpl.cat === "monster") e.guns = Math.max(2, Math.round(base[6] * m.guns * 0.4));
  e.price = PRIZE_BY_TIER[tier];
  return e;
}
function pickEnemy(tier, cats, opts = {}) {
  let pool = Object.entries(ENEMY_TPL).filter(([, t]) => tier >= t.tiers[0] - 1 && tier <= t.tiers[1]);
  if (cats) pool = pool.filter(([, t]) => cats.includes(t.cat));
  if (!pool.length) pool = Object.entries(ENEMY_TPL).filter(([, t]) => t.cat === "pirate");
  const [id, tpl] = pick(pool);
  const t = Object.assign({ id }, tpl);
  const elite = chance(9 + tier);
  return makeEnemy(t, tier + (chance(15) ? 1 : 0) - (chance(15) ? 1 : 0), { elite, ...opts });
}
function makeLegend(id) {
  const L = LEGENDS[id];
  const tpl = Object.assign({}, L, { loot: L.gold, flee: 0, rep: L.rep });
  const e = makeEnemy(tpl, L.tier, { boss: true, legend: true, id: L.id });
  e.legendId = id;
  return e;
}
/* Navire d'un joueur transformé en adversaire (raid) */
function makeRaidEnemy(tu) {
  const S = derive(tu);
  const e = {
    id: "joueur", tpl: { id: "joueur", cat: "pirate", flee: 0, rep: 0, bounty: 0 }, name: `${tu.ship.name} (${tu.name})`, emoji: S.sh.emoji, cat: "player", tier: S.sh.tier,
    hull: Math.max(1, Math.min(tu.ship.hull, S.maxHull)), maxHull: S.maxHull, armor: S.armor, guns: S.guns, dmgGun: S.dmgGun * S.fireMul * 0.9,
    crew: tu.crew.sailors, maxCrew: Math.max(tu.crew.sailors, 1), speed: S.speed, sails: tu.ship.sails, morale: tu.crew.morale, boss: false, elite: false, tag: "CAPITAINE",
    fire: null, charging: false, phase2: false, grappled: 0, special: null, loot: [0, 0], legend: false, price: Math.round(SHIPS[tu.ship.id].price * 0.2),
  };
  return e;
}

/* ─────────────────────────── 17. DÉROULEMENT D'UNE BATAILLE ─────────────────────────── */
function createBattle(env, u, enemy, ctx) {
  const f = {
    uid: env.uid, threadID: env.threadID, enemy, ctx: ctx || { type: "hunt" }, turn: 1, cd: {},
    p: { evade: false, evadeAll: false, aim: false, buff: null, fire: null, blind: 0, boardBonus: false, grappled: 0 },
    state: "active", rescue: null, timer: null, rescueTimer: null, usersData: env.usersData, acts: [],
  };
  BATTLES.set(env.uid, f);
  armIdle(f);
  return f;
}
function armIdle(f) {
  if (f.timer) clearTimeout(f.timer);
  f.timer = setTimeout(async () => {
    if (BATTLES.get(f.uid) !== f || f.state !== "active") return;
    await withLock(f.uid, async () => {
      if (BATTLES.get(f.uid) !== f) return;
      cleanupBattle(f);
      const u = normalizeUser(await loadUser(f.usersData, f.uid));
      u.voyage = null;
      await saveUser(f.usersData, f.uid, u);
      await sendThread(f.threadID, sysWin(["⏳ Bataille abandonnée (inactivité).", "L'ennemi a disparu dans la brume..."]));
    });
  }, FIGHT_IDLE_MS);
}
function cleanupBattle(f) {
  if (f.timer) clearTimeout(f.timer);
  if (f.rescueTimer) clearTimeout(f.rescueTimer);
  if (BATTLES.get(f.uid) === f) BATTLES.delete(f.uid);
  f.state = "over";
}
function accuracy(attSpeed, defSpeed, bonus = 0) {
  return clamp(0.78 + bonus - (defSpeed - attSpeed) * 0.03, 0.35, 0.97);
}
const mitigation = (armor) => armor / (armor + 30);

function battleActions(f, u) {
  const S = derive(u);
  const e = f.enemy;
  const acts = [];
  if (S.guns > 0) {
    for (const k of AMMO_KEYS) {
      if (u.ammo[k] > 0) acts.push({ k: "salvo", ammo: k, label: `${AMMO[k].emoji} Salve — ${AMMO[k].name} (x${u.ammo[k]})` });
    }
  }
  acts.push({ k: "maneuver", label: "⛵ Manœuvrer (esquive la prochaine salve)" });
  acts.push({ k: "repair", label: `🛠️ Réparer${offLvl(u, "charpentier") ? " (charpentier)" : ""}` });
  if (u.rum > 0) acts.push({ k: "rum", label: `🍾 Distribuer du rhum (x${u.rum}) +moral` });
  if (e.cat !== "monster") acts.push({ k: "board", label: "⚔️ Aborder !" });
  if (!["monster", "ghost", "player"].includes(e.cat) && !e.legend) acts.push({ k: "intimidate", label: "🏴 Hisser le drapeau noir (sommer de se rendre)" });
  for (const id of u.talents) {
    const t = TALENTS[id];
    const cd = f.cd[id] || 0;
    acts.push({ k: "talent", id, label: `${t.emoji} ${t.name} ${cd > 0 ? `(⏳${cd}t)` : ""}` });
  }
  if (!f.ctx.noflee) acts.push({ k: "flee", label: "💨 Fuir" });
  acts.push({ k: "surrender", label: "🏳️ Se rendre (payer rançon)" });
  return acts;
}
function battleCard(f, u, logs, extra) {
  const e = f.enemy;
  const S = derive(u);
  const out = [head("⚓", `BATAILLE NAVALE • Tour ${f.turn}`)];
  out.push(`${e.emoji} ${bold(e.name)}${e.tag ? ` 〔${e.tag}〕` : ""} — ${e.cat === "monster" ? "Monstre" : `Palier ${e.tier + 1}`}`);
  out.push(line("⚓", e.hull, e.maxHull, e.boss ? "boss" : "hp", 10));
  out.push(`⛵ Voiles ${bar(e.sails, 100, 6, "sea")} ${Math.round(e.sails)}%${e.maxCrew > 0 ? `   👥 ${e.crew}/${e.maxCrew}` : ""}`);
  const st = [];
  if (e.fire) st.push(`🔥 En feu (${e.fire.turns})`);
  if (e.grappled > 0) st.push("🪢 Immobilisé");
  if (st.length) out.push("   " + st.join(" "));
  out.push("        ⚔️ 𝗩𝗦 ⚔️");
  out.push(`${S.sh.emoji} ${bold(u.ship.name)} — Capitaine ${u.name} (Niv.${u.level})`);
  out.push(line("⚓", u.ship.hull, S.maxHull, "hp", 10));
  out.push(`⛵ Voiles ${bar(u.ship.sails, 100, 6, "sea")} ${Math.round(u.ship.sails)}%   👥 ${u.crew.sailors}/${S.crewCap}`);
  out.push(`💪 Moral ${bar(u.crew.morale, S.moraleMax, 6, "xp")} ${Math.round(u.crew.morale)}`);
  out.push(`💣 ${AMMO_KEYS.map((k) => `${AMMO[k].emoji}${u.ammo[k]}`).join(" ")}`);
  const ps = [];
  if (f.p.fire) ps.push(`🔥 Ton navire brûle (${f.p.fire.turns})`);
  if (f.p.buff) ps.push(`🎶 Ferveur +${f.p.buff.pct}% (${f.p.buff.turns})`);
  if (f.p.blind > 0) ps.push("🦑 Visibilité réduite");
  if (f.p.grappled > 0) ps.push("🪢 Tu es immobilisé");
  if (ps.length) out.push("   " + ps.join(" "));
  if (logs && logs.length) { out.push(section("Actions")); out.push(...logs.slice(-10)); }
  if (e.charging) out.push(`⚠️ ${bold(e.special || "ATTAQUE DÉVASTATRICE")} imminente ! Manœuvre conseillée !`);
  if (u.ship.hull / S.maxHull <= 0.25 && u.ship.hull > 0) out.push("🚨 COQUE CRITIQUE ! Répare, fuis ou prépare-toi à être secouru.");
  if (extra) out.push(extra);
  return out.join("\n");
}
function menuText(acts) {
  return [section("Ton ordre, Capitaine"), ...acts.map((a, i) => `${numE(i + 1)} ${a.label}`), "↩️ Réponds avec le numéro de l'ordre"].join("\n");
}

/* Salve du joueur. Renvoie les dégâts de coque infligés. */
function playerVolley(f, u, S, ammoKey, logs, o = {}) {
  const e = f.enemy;
  const am = AMMO[ammoKey];
  const mulBuff = 1 + (f.p.buff ? f.p.buff.pct / 100 : 0);
  let raw = S.volley * rf(0.85, 1.15) * mulBuff * (o.mult || 1);
  const acc = accuracy(S.speed * (f.p.grappled > 0 ? 0.3 : 1), e.speed * (e.grappled > 0 ? 0.3 : 1) * (e.evade ? 1.4 : 1), S.acc + (f.p.aim || o.aim ? 0.15 : 0) - (f.p.blind > 0 ? 0.2 : 0) + (f.p.lastManeuver ? 0.1 : 0));
  let crit = false;
  if (chance(8) || o.crit) { raw *= 1.5; crit = true; }
  const armor = e.armor * (o.aim || f.p.aim ? 0.5 : 1);
  let d = Math.round(raw * acc * (1 - mitigation(armor)));
  if (d < 1) d = 1;
  const hullD = Math.round(d * am.hull);
  e.hull = Math.max(0, e.hull - hullD);
  let extra = "";
  if (am.sails > 0.5 || e.cat !== "monster") {
    const sd = clamp((d * am.sails) / e.maxHull * 100, 0, 40);
    e.sails = Math.max(10, e.sails - sd);
    if (sd >= 4) extra += ` ⛵-${Math.round(sd)}%`;
  }
  if (e.maxCrew > 0 && e.cat !== "monster") {
    const kills = Math.min(e.crew, Math.floor((d * am.crew) / 25));
    e.crew -= kills;
    if (kills > 0) extra += ` 👥-${kills}`;
  }
  if (am.fire || o.fire) {
    e.fire = { turns: 3, val: Math.max(2, Math.round(d * 0.25)) };
    extra += " 🔥";
  }
  logs.push(`${o.label || `${am.emoji} Salve de ${am.name.toLowerCase()}`} → ${fmt(hullD)} dégâts de coque${crit ? " 💥CRITIQUE" : ""}${extra}`);
  f.p.aim = false;
  return hullD;
}
function enemyMorale(e) {
  const hr = e.hull / e.maxHull;
  const cr = e.maxCrew > 0 ? e.crew / e.maxCrew : 1;
  e.morale = clamp(100 - (1 - hr) * 55 - (1 - cr) * 45, 0, 100);
}
/* Tour de l'ennemi */
function enemyTurn(f, u, S, logs) {
  const e = f.enemy;
  if (e.hull <= 0) return;
  /* feu */
  if (e.fire) {
    const d = e.fire.val;
    e.hull = Math.max(0, e.hull - d);
    logs.push(`🔥 L'incendie ronge ${e.name} : -${fmt(d)}`);
    e.fire.turns--;
    if (e.fire.turns <= 0) e.fire = null;
    if (e.hull <= 0) return;
  }
  if (e.boss && !e.phase2 && e.hull / e.maxHull <= 0.5) {
    e.phase2 = true;
    e.dmgGun *= 1.2;
    logs.push(`🔥 ${bold("PHASE 2")} — ${e.name} entre dans une fureur meurtrière ! (+20% de puissance)`);
  }
  enemyMorale(e);
  /* fuite de l'ennemi */
  if (e.tpl.flee > 0 && e.hull / e.maxHull < 0.55 && chance(e.tpl.flee * 25) && S.speed <= e.speed * 1.3) {
    f.enemyFled = true;
    logs.push(`💨 ${e.name} hisse toutes les voiles et prend la fuite !`);
    return;
  }
  if (e.grappled > 0) e.grappled--;
  e.evade = false;
  const evade = f.p.evadeAll ? 0 : f.p.evade ? 0.25 : 0;
  const mySpeed = S.speed * (f.p.grappled > 0 ? 0.3 : 1);
  let mult = 1;
  let name = "Salve";
  let pierce = 0;
  let kind = "volley";
  /* attaque spéciale chargée */
  if (e.charging) {
    e.charging = false;
    mult = 2.2;
    name = e.special || "ANÉANTISSEMENT";
    pierce = 0.3;
  } else if ((e.boss || e.elite) && f.turn % 4 === 3) {
    e.charging = true;
    logs.push(`⚠️ ${e.name} prépare ${e.special || "une attaque dévastatrice"}...`);
    return;
  } else if (e.cat === "monster") {
    const r = Math.random();
    if (r < 0.3) { name = "Tentacules"; pierce = 0.5; mult = 1.2; }
    else if (r < 0.5 && e.tier >= 3) { name = "Étreinte"; kind = "grapple"; mult = 0.8; }
    else if (r < 0.65) { name = "Jet d'encre"; kind = "ink"; mult = 0.4; }
    else if (r < 0.85) { name = "Morsure"; mult = 1.3; }
    else { name = "Vague géante"; kind = "wave"; mult = 0.9; }
  } else if (e.cat === "ghost") {
    const r = Math.random();
    if (r < 0.35) { name = "Salve spectrale"; pierce = 1; mult = 1.1; }
    else if (r < 0.5) { name = "Terreur"; kind = "terror"; mult = 0.6; }
  } else {
    const r = Math.random();
    if (e.guns <= 0) { logs.push(`🛳️ ${e.name} tente de manœuvrer pour s'échapper...`); return; }
    if (r < 0.1) { e.evade = true; logs.push(`⛵ ${e.name} manœuvre pour esquiver.`); return; }
    if (r < 0.18 && e.hull / e.maxHull < 0.5 && e.cat !== "player") {
      const h = Math.round(e.maxHull * 0.06);
      e.hull = Math.min(e.maxHull, e.hull + h);
      logs.push(`🔨 L'équipage de ${e.name} colmate la coque (+${fmt(h)}).`);
      return;
    }
    if (e.cat === "pirate" && chance(18)) { name = "Boulets incendiaires"; kind = "fire"; mult = 0.8; }
  }
  /* calcul des dégâts */
  const crewF = e.maxCrew > 0 ? clamp(e.crew / (e.maxCrew * 0.6), 0.35, 1.1) : 1;
  const mor = 0.7 + 0.3 * clamp(e.morale / 100, 0, 1);
  let raw = e.guns * e.dmgGun * crewF * mor * mult * rf(0.85, 1.15);
  const acc = f.p.evadeAll ? 0 : clamp(0.7 - (mySpeed - e.speed) * 0.03 - evade - (e.cat === "monster" ? 0 : 0), 0.25, 0.95);
  let d = Math.round(raw * acc * (1 - mitigation(S.armor * (1 - pierce))));
  if (f.p.evadeAll) {
    logs.push(`🌀 ${name} de ${e.name} passe à côté grâce à ta manœuvre éclair !`);
    return;
  }
  if (d <= 0) { logs.push(`💨 ${name} de ${e.name} manque sa cible.`); return; }
  d = Math.max(1, d);
  const hullD = Math.round(d * 0.9);
  u.ship.hull = Math.max(0, u.ship.hull - hullD);
  let extra = "";
  const sd = clamp((d * 0.3) / S.maxHull * 100, 0, 30) * (kind === "wave" ? 3 : 1);
  if (sd >= 3) { u.ship.sails = Math.max(10, u.ship.sails - sd); extra += ` ⛵-${Math.round(sd)}%`; }
  const medic = 1 - Math.min(0.6, 0.03 * offLvl(u, "medecin"));
  const kills = Math.min(u.crew.sailors - 1, Math.floor((d * (e.cat === "monster" ? 0.25 : 0.15) * medic) / 25));
  if (kills > 0) { u.crew.sailors -= kills; extra += ` 👥-${kills}`; }
  addMorale(u, -Math.max(0, Math.round((hullD / S.maxHull) * 30)));
  logs.push(`${e.emoji} ${e.name} → ${name} : ${fmt(hullD)} dégâts de coque${extra}`);
  if (kind === "fire" && !f.p.fire) { f.p.fire = { turns: 3, val: Math.max(2, Math.round(d * 0.2)) }; logs.push("🔥 Ton navire prend feu !"); }
  if (kind === "grapple") { f.p.grappled = 2; logs.push("🪢 Les tentacules t'immobilisent ! (vitesse réduite, fuite impossible)"); }
  if (kind === "ink") { f.p.blind = 2; logs.push("🦑 Un nuage d'encre aveugle tes canonniers !"); }
  if (kind === "terror") { addMorale(u, -15); logs.push("👻 Des hurlements glacent le sang de tes hommes (moral -15) !"); }
}
/* Abordage : retourne "captured" | null */
function doBoarding(f, u, S, logs, forced) {
  const e = f.enemy;
  const bonus = f.p.boardBonus ? 1.5 : 1;
  f.p.boardBonus = false;
  if (u.crew.sailors < 4) { logs.push("⚔️ Ton équipage est trop réduit pour aborder !"); return null; }
  const grapple = forced ? 100 : clamp(55 + (S.speed - e.speed) * 4 + (e.sails < 60 ? 15 : 0) + (e.grappled ? 20 : 0), 15, 92);
  if (!chance(grapple)) { logs.push(`🪝 Les grappins se détachent... ${e.name} t'échappe !`); return "failed"; }
  const my = u.crew.sailors * (0.8 + u.crew.morale / 250) * (1 + 0.03 * offLvl(u, "bosco")) * (1 + 0.02 * u.level) * bonus;
  enemyMorale(e);
  const their = Math.max(1, e.crew) * (0.8 + e.morale / 250) * (e.tpl.board || 1) * (e.boss ? 1.3 : 1);
  const r = my / their;
  const winP = Math.pow(r, 1.6) / (Math.pow(r, 1.6) + 1);
  logs.push(`⚔️ ${bold("ABORDAGE !")} Force ${Math.round(my)} contre ${Math.round(their)}...`);
  const medic = 1 - Math.min(0.6, 0.03 * offLvl(u, "medecin"));
  if (Math.random() < winP) {
    const lost = Math.min(u.crew.sailors - 1, Math.round(u.crew.sailors * clamp(0.18 / r, 0.03, 0.4) * medic));
    u.crew.sailors -= lost;
    e.crew = 0;
    logs.push(`🏴 Tes hommes submergent le pont ! Victoire ! (${lost} perte(s))`);
    addMorale(u, 8);
    return "captured";
  }
  const lost = Math.min(u.crew.sailors - 1, Math.round(u.crew.sailors * rf(0.3, 0.5) * medic));
  u.crew.sailors -= lost;
  e.crew = Math.max(0, Math.round(e.crew * 0.65));
  addMorale(u, -10);
  logs.push(`🩸 L'abordage est repoussé ! Tu perds ${lost} homme(s) mais l'ennemi est affaibli.`);
  return "repelled";
}
/* Un tour complet. Retourne : null | win | captured | yield | fled | down | efled | paid */
function processRound(f, u, S, act, logs) {
  const e = f.enemy;
  f.p.evade = false;
  f.p.evadeAll = false;
  f.p.lastManeuver = false;
  if (f.p.fire) {
    const d = Math.min(u.ship.hull, f.p.fire.val);
    u.ship.hull -= d;
    logs.push(`🔥 L'incendie ravage ton navire : -${fmt(d)}`);
    f.p.fire.turns--;
    if (f.p.fire.turns <= 0) f.p.fire = null;
    if (u.ship.hull <= 0) return "down";
  }
  switch (act.k) {
    case "salvo":
      u.ammo[act.ammo]--;
      playerVolley(f, u, S, act.ammo, logs);
      break;
    case "maneuver":
      f.p.evade = true;
      f.p.lastManeuver = true;
      logs.push("⛵ Tu fais virer ton navire : l'ennemi aura du mal à te toucher, et ta prochaine salve sera plus précise.");
      break;
    case "repair": {
      const carp = offLvl(u, "charpentier");
      const h = Math.round(S.maxHull * (0.05 + 0.015 * carp));
      u.ship.hull = Math.min(S.maxHull, u.ship.hull + h);
      u.ship.sails = Math.min(100, u.ship.sails + 8 + 2 * carp);
      if (f.p.fire) { f.p.fire = null; logs.push("🧯 Tu éteins l'incendie !"); }
      logs.push(`🛠️ Réparations : +${fmt(h)} de coque, voiles ravaudées.`);
      break;
    }
    case "rum":
      u.rum--;
      addMorale(u, 18);
      logs.push("🍾 Tu fais distribuer une tournée de rhum : l'équipage rugit ! (moral +18)");
      break;
    case "intimidate": {
      enemyMorale(e);
      const base = e.morale >= 65 ? 5 : (65 - e.morale) * 1.6;
      const ch = clamp(base + S.fear, 0, 92);
      if (chance(ch)) { logs.push(`🏴 ${e.name} amène son pavillon : « Nous nous rendons ! »`); return "yield"; }
      logs.push(`🏴 ${e.name} refuse de se rendre et riposte !`);
      break;
    }
    case "board": {
      const r = doBoarding(f, u, S, logs, false);
      if (r === "captured") return "captured";
      if (r === "failed" || r === null) break;
      break;
    }
    case "flee": {
      if (f.p.grappled > 0) { logs.push("🪢 Impossible de fuir : tu es immobilisé !"); break; }
      const ch = clamp(45 + (S.speed - e.speed) * 7 - (e.cat === "monster" ? 10 : 0), 10, 92);
      if (chance(ch)) return "fled";
      logs.push("💨 Tu tentes de prendre la fuite mais l'ennemi te rattrape !");
      break;
    }
    case "surrender":
      return "paid";
    case "talent": {
      const t = TALENTS[act.id];
      f.cd[act.id] = t.cd + 1;
      if (act.id === "tir_precis") { f.p.aim = true; playerVolley(f, u, S, "boulet", logs, { aim: true, crit: true, label: "🎯 Tir de précision" }); }
      else if (act.id === "manoeuvre") { f.p.evadeAll = true; logs.push("🌀 Manœuvre éclair ! Ton navire glisse hors de la ligne de tir."); }
      else if (act.id === "chant") { addMorale(u, 25); f.p.buff = { turns: 4, pct: 20 }; logs.push("🎶 Ton équipage entonne un chant de guerre ! (moral +25, dégâts +20%)"); }
      else if (act.id === "brulot") playerVolley(f, u, S, "incendiaire", logs, { mult: 2.2, fire: true, label: "☄️ Brûlot" });
      else if (act.id === "sang_froid") { const h = Math.round(S.maxHull * 0.25); u.ship.hull = Math.min(S.maxHull, u.ship.hull + h); f.p.fire = null; logs.push(`🧊 Sang-froid : +${fmt(h)} de coque, incendies éteints.`); }
      else if (act.id === "abordage_furieux") { f.p.boardBonus = true; const r = doBoarding(f, u, S, logs, true); if (r === "captured") return "captured"; }
      else if (act.id === "tempete_plomb") { for (let i = 0; i < 3; i++) playerVolley(f, u, S, "boulet", logs, { label: `🌩️ Salve ${i + 1}/3` }); }
      break;
    }
  }
  if (e.hull <= 0) return "win";
  enemyTurn(f, u, S, logs);
  if (f.enemyFled) return "efled";
  if (e.hull <= 0) return "win";
  if (u.ship.hull <= 0) return "down";
  /* fin de tour */
  for (const k of Object.keys(f.cd)) if (f.cd[k] > 0) f.cd[k]--;
  if (f.p.buff && --f.p.buff.turns <= 0) f.p.buff = null;
  if (f.p.blind > 0) f.p.blind--;
  if (f.p.grappled > 0) f.p.grappled--;
  f.turn++;
  return null;
}

/* ─────────────────────────── 18. LANCEMENT & RÉPONSES ─────────────────────────── */
async function startBattle(env, u, enemy, ctx, intro) {
  const f = createBattle(env, u, enemy, ctx);
  enemyMorale(enemy);
  await saveUser(env.usersData, env.uid, u);
  f.acts = battleActions(f, u);
  await env.say((intro ? intro + "\n\n" : "") + battleCard(f, u, []) + "\n" + menuText(f.acts), { type: "battle", author: env.uid });
}
async function sendBattleState(env, f, u, logs) {
  f.acts = battleActions(f, u);
  armIdle(f);
  await env.say(battleCard(f, u, logs) + "\n" + menuText(f.acts), { type: "battle", author: env.uid });
}
const ACT_ALIAS = { salve: "salvo", tir: "salvo", feu: "salvo", manoeuvre: "maneuver", virer: "maneuver", reparer: "repair", rhum: "rum", aborder: "board", abordage: "board", fuir: "flee", fuite: "flee", rendre: "surrender", drapeau: "intimidate" };
async function battleReply(env, body) {
  return withLock(env.uid, async () => {
    const f = BATTLES.get(env.uid);
    if (!f || f.state === "over") return env.say("⚓ Aucune bataille en cours. Lance `pirate chasser` pour trouver un adversaire.");
    if (f.state === "down") return env.say("🌊 Ton navire coule... attends qu'un capitaine vienne à ton secours !");
    const u = normalizeUser(await loadUser(env.usersData, env.uid));
    const S = derive(u);
    f.acts = battleActions(f, u);
    const t = norm(body);
    let act = null;
    if (/^\d+$/.test(t)) act = f.acts[parseInt(t, 10) - 1];
    else if (ACT_ALIAS[t]) act = f.acts.find((a) => a.k === ACT_ALIAS[t]);
    if (!act) return env.say("❓ Ordre invalide. Réponds avec le numéro.\n" + menuText(f.acts));
    if (act.k === "talent" && (f.cd[act.id] || 0) > 0) return env.say(`⏳ ${TALENTS[act.id].name} est en recharge (${f.cd[act.id]} tour(s)).`);
    if (act.k === "board" && u.crew.sailors < 4) return env.say("⚔️ Il te faut au moins 4 marins pour aborder.");
    const logs = [];
    const res = processRound(f, u, S, act, logs);
    if (res) return endBattle(env, f, u, S, logs, res);
    await saveUser(env.usersData, env.uid, u);
    return sendBattleState(env, f, u, logs);
  });
}

/* ─────────────────────────── 19. FIN DE BATAILLE & BUTIN ─────────────────────────── */
function rollLoot(e, kind) {
  const loot = { gold: 0, goods: {}, items: [] };
  const share = kind === "captured" ? 1 : kind === "yield" ? 0.75 : 0.4;
  const [a, b] = e.loot || [0, 0];
  if (b > 0) loot.gold = Math.round(rand(a, b) * (1 + e.tier * 0.9) * share * (e.elite ? 1.5 : 1));
  const types = e.tpl.goods || 0;
  if (types > 0 && e.cat !== "player") {
    const pool = shuffle(GOOD_IDS).slice(0, types);
    for (const g of pool) {
      if (kind === "win" && chance(45)) continue;
      loot.goods[g] = Math.max(1, Math.round(rand(2, 6) * (1 + e.tier * 0.5) * share));
    }
  }
  return loot;
}
async function endBattle(env, f, u, S, logs, res) {
  const e = f.enemy;
  const ctx = f.ctx;
  cleanupBattle(f);
  const out = [battleCard(f, u, logs), ""];
  if (res === "down") { return goDown(env, f, u, S, logs); }
  if (res === "paid") return payRansom(env, f, u, S, out);
  if (res === "fled") {
    u.st.fled++;
    out.push(sysWin(["💨 Tu sèmes l'ennemi dans la brume !", `⚓ Coque : ${fmt(u.ship.hull)}/${fmt(S.maxHull)}`]));
    return HOOKS.afterBattle(env, u, ctx, "fled", out);
  }
  if (res === "efled") {
    out.push(sysWin([`💨 ${e.name} a pris la fuite.`, "Pas de butin cette fois."]));
    out.push(...gainXp(u, Math.round(10 + e.tier * 10)));
    return HOOKS.afterBattle(env, u, ctx, "efled", out);
  }
  /* victoire : sunk | captured | yield */
  const kind = res === "win" ? "win" : res;
  out.push(sysWin([kind === "captured" ? `🏴 ${bold("NAVIRE CAPTURÉ")} !` : kind === "yield" ? `🏴 ${bold("L'ENNEMI SE REND")} !` : `💥 ${bold("NAVIRE COULÉ")} !`, `${e.emoji} ${e.name}`]));
  if (ctx.type === "raid") return finishRaid(env, f, u, S, out, kind);
  const loot = rollLoot(e, kind);
  const share = Math.round(loot.gold * 0.15);
  addGold(u, loot.gold - share);
  out.push(`💰 Butin : ${fmt(loot.gold)} or (part de l'équipage : -${fmt(share)}, moral +5)`);
  addMorale(u, 5);
  const free = cargoFree(u);
  let used = 0;
  const gt = [];
  for (const [g, n] of Object.entries(loot.goods)) {
    const w = GOODS[g].weight;
    const take = Math.min(n, Math.floor((free - used) / w));
    if (take > 0) { addGood(u, g, take); used += take * w; gt.push(`${GOODS[g].emoji} ${GOODS[g].name} ×${take}`); }
  }
  if (gt.length) out.push(`📦 Cargaison : ${gt.join(", ")}`);
  if (Object.keys(loot.goods).length && !gt.length) out.push("📦 Ta cale est pleine : la cargaison reste à bord de l'épave.");
  if (kind === "captured") {
    const prize = Math.round(e.price * clamp(e.hull / e.maxHull, 0.3, 1) * 0.3);
    if (prize > 0) { addGold(u, prize); out.push(`🛳️ Le navire est vendu comme prise : +${fmt(prize)} or`); }
    u.st.captured++;
  }
  const xp = Math.round((30 + e.tier * 55) * (e.boss ? 5 : e.elite ? 1.8 : 1) * (kind === "captured" ? 1.25 : 1));
  const mulBounty = 1 + e.tier * 0.4;
  out.push(`✨ +${fmt(xp)} XP`);
  out.push(...gainXp(u, xp));
  out.push(...addRep(u, Math.round((e.tpl.rep || 2) * (1 + e.tier * 0.5))));
  const bnt = Math.round((e.tpl.bounty || 0) * mulBounty);
  if (bnt !== 0) { addBounty(u, bnt); out.push(bnt > 0 ? `📜 Ta prime augmente : +${fmt(bnt)} (total ${fmt(u.bounty)})` : `📜 Ta prime baisse : ${fmt(bnt)} (total ${fmt(u.bounty)})`); }
  u.st.wins++;
  u.st.sunk++;
  emit(u, "win", null);
  emit(u, "sink", e.cat);
  emit(u, "sink", "any");
  if (e.legend) {
    u.st.legends[e.legendId] = (u.st.legends[e.legendId] || 0) + 1;
    emit(u, "boss", e.legendId);
    const L = LEGENDS[e.legendId];
    if (L.rel && !u.relics.includes(L.rel)) { u.relics.push(L.rel); out.push(`${RELICS[L.rel].emoji} ${bold("RELIQUE LÉGENDAIRE")} : ${RELICS[L.rel].name} — ${RELICS[L.rel].desc}`); }
    out.push(...addPiece(u, 1));
  } else if ((e.cat === "monster" || e.cat === "ghost") && chance(30)) out.push(...addPiece(u, 1));
  else if (e.elite && chance(15)) out.push(...addPiece(u, 1));
  out.push(...storyTick(u));
  return HOOKS.afterBattle(env, u, ctx, kind, out);
}

/* Défaite : naufrage ou rançon */
async function payRansom(env, f, u, S, out) {
  const e = f.enemy;
  const lostGold = Math.floor(u.gold * 0.25);
  u.gold -= lostGold;
  const goods = Object.keys(u.cargo);
  const lostGoods = [];
  for (const g of goods) { const t = Math.floor(u.cargo[g] * 0.5); if (t > 0) { addGood(u, g, -t); lostGoods.push(`${GOODS[g].emoji}×${t}`); } }
  addMorale(u, -20);
  out.push(sysWin(["🏳️ Tu as amené ton pavillon.", `${e.name} te laisse partir contre rançon :`, `💰 -${fmt(lostGold)} or${lostGoods.length ? `   📦 -${lostGoods.join(" ")}` : ""}`, "Moral -20"]));
  return HOOKS.afterBattle(env, u, f.ctx, "paid", out);
}
async function resolveWreck(env, f, u) {
  const e = f.enemy;
  cleanupBattle(f);
  const S = derive(u);
  const lostGold = Math.floor(u.gold * 0.25);
  u.gold -= lostGold;
  const cargoLost = cargoUsed(u);
  u.cargo = {};
  const dead = Math.floor(u.crew.sailors * 0.4);
  u.crew.sailors = Math.max(1, u.crew.sailors - dead);
  for (const k of AMMO_KEYS) u.ammo[k] = Math.floor(u.ammo[k] / 2);
  u.ship.hull = Math.max(1, Math.round(S.maxHull * 0.15));
  u.ship.sails = 40;
  u.crew.morale = 30;
  u.st.wrecks++;
  if (u.voyage) u.loc = u.voyage.from;
  u.voyage = null;
  await saveUser(env.usersData, env.uid, u);
  return env.say([
    head("🌊", "NAUFRAGE"),
    `${e.emoji} ${e.name} a envoyé ton navire par le fond...`,
    "",
    sysWin(["Des pêcheurs t'ont repêché, toi et les survivants.", `💰 -${fmt(lostGold)} or   📦 cargaison perdue (${cargoLost})`, `👥 ${dead} marin(s) perdus   🔫 munitions réduites de moitié`, `⚓ Coque : ${fmt(u.ship.hull)}/${fmt(S.maxHull)} — passe au chantier naval !`, `📍 Tu es de retour à ${PORT[u.loc].name}.`]),
    "« La mer te donne une seconde chance, Capitaine. »",
  ].join("\n"));
}
/* Ton navire coule : fenêtre de sauvetage */
async function goDown(env, f, u, S, logs) {
  const e = f.enemy;
  if (f.ctx.type === "raid" || f.ctx.type === "spar") {
    return resolveWreck(env, f, u);
  }
  BATTLES.set(env.uid, f);
  f.state = "down";
  if (f.timer) clearTimeout(f.timer);
  f.rescue = { until: now() + RESCUE_WINDOW_MS };
  await saveUser(env.usersData, env.uid, u);
  const alert = [
    "🚨🚨🚨 " + bold("SOS EN MER") + " 🚨🚨🚨",
    `🌊 Le navire de ${bold(u.name)} est en train de couler !`,
    `${e.emoji} ${e.name} (${e.tier + 1}e palier) — ⚓ ${pct(e.hull, e.maxHull)}% de coque restante`,
    `⏳ Il reste ${Math.round(RESCUE_WINDOW_MS / 1000)} secondes avant le naufrage...`,
    "",
    "👥 Un autre capitaine du groupe peut intervenir :",
    "↩️ RÉPONDS à ce message avec :",
    "1️⃣ ⚔️ Engager l'ennemi",
    "2️⃣ 🪢 Prendre le navire en remorque (fuite)",
    "ou tape : `pirate secourir` / `pirate secourir remorque`",
  ].join("\n");
  f.state = "down";
  await env.say(battleCard(f, u, logs));
  await env.post(alert, { type: "rescue", target: env.uid });
  f.rescueTimer = setTimeout(() => rescueExpire(f), RESCUE_WINDOW_MS + 500);
}
async function rescueExpire(f) {
  await withLock(f.uid, async () => {
    if (BATTLES.get(f.uid) !== f || f.state !== "down") return;
    const env = timerEnv(f.threadID, f.usersData, f.uid);
    const u = normalizeUser(await loadUser(f.usersData, f.uid));
    return resolveWreck(env, f, u);
  });
}
/* Duel simulé du capitaine sauveteur */
function simulateRescue(ru, Sr, enemy) {
  let hull = ru.ship.hull;
  let eh = enemy.hull;
  let dealt = 0;
  for (let r = 1; r <= 7; r++) {
    const acc = accuracy(Sr.speed, enemy.speed, Sr.acc + 0.05);
    const d = Math.round(Sr.volley * 1.1 * acc * rf(0.85, 1.15) * (1 - mitigation(enemy.armor)) * 0.9);
    eh -= d;
    dealt += d;
    if (eh <= 0) return { win: true, dealt: enemy.hull, hull };
    const ed = Math.round(enemy.guns * enemy.dmgGun * rf(0.85, 1.15) * clamp(0.7 - (Sr.speed - enemy.speed) * 0.03, 0.25, 0.95) * (1 - mitigation(Sr.armor)) * 0.9);
    hull -= ed;
    if (hull <= Sr.maxHull * 0.15) return { win: false, dealt, hull: Math.max(1, hull) };
  }
  return { win: false, dealt, hull: Math.max(1, hull) };
}
async function rescueFlow(env, mode, targetUid) {
  let f = targetUid ? BATTLES.get(String(targetUid)) : null;
  if (!f) f = [...BATTLES.values()].find((x) => x.state === "down" && x.threadID === env.threadID && x.uid !== env.uid) || null;
  if (!f || f.state !== "down") return env.say("🌊 Aucun navire en détresse ici pour le moment.");
  if (f.uid === env.uid) return env.say("🙃 Tu ne peux pas te secourir toi-même ! Attends qu'un autre capitaine arrive.");
  if (BATTLES.has(env.uid)) return env.say("⚓ Tu es déjà engagé dans une bataille !");
  return withLock([env.uid, f.uid], async () => {
    if (BATTLES.get(f.uid) !== f || f.state !== "down") return env.say("⌛ Trop tard... le navire a déjà coulé ou été sauvé.");
    let ru = await loadUser(env.usersData, env.uid);
    if (!ru) return env.say("📜 Tu n'es pas encore capitaine ! Tape `pirate` pour commencer.");
    ru = normalizeUser(ru);
    const Sr = derive(ru);
    const tu = normalizeUser(await loadUser(env.usersData, f.uid));
    const St = derive(tu);
    const e = f.enemy;
    if (ru.ship.hull < Sr.maxHull * 0.3) return env.say(`🛠️ Ton navire est trop endommagé pour intervenir (${fmt(ru.ship.hull)}/${fmt(Sr.maxHull)}). Passe au chantier !`);
    if (ru.voyage) return env.say("🧭 Termine d'abord ton voyage en cours.");
    let ok = false;
    const out = [head("🦸", "SECOURS EN MER")];
    if (mode === "remorque") {
      const ch = clamp(55 + (Sr.speed - e.speed) * 6, 20, 90);
      if (chance(ch)) {
        ok = true;
        tu.ship.hull = Math.max(1, Math.round(St.maxHull * 0.1));
        out.push(`🪢 ${bold(ru.name)} lance des cordages à ${bold(tu.name)} et l'arrache à la bataille !`);
      } else {
        const dmg = Math.round(e.guns * e.dmgGun * 0.6 * (1 - mitigation(Sr.armor)));
        ru.ship.hull = Math.max(1, ru.ship.hull - dmg);
        await saveUser(env.usersData, env.uid, ru);
        return env.say(sysWin(["🪢 La remorque casse sous le feu ennemi !", `${e.emoji} ${e.name} te touche : -${fmt(dmg)} de coque`, `⏳ ${tu.name} est toujours en péril — un autre capitaine ?`]));
      }
    } else {
      const sim = simulateRescue(ru, Sr, e);
      ru.ship.hull = sim.hull;
      if (sim.win) {
        ok = true;
        tu.ship.hull = Math.max(1, Math.round(St.maxHull * 0.25));
        const loot = rollLoot(e, "win");
        const xpR = Math.round((30 + e.tier * 55) * 0.8);
        addGold(ru, Math.round(loot.gold * 0.6));
        out.push(`⚔️ ${bold(ru.name)} fond sur ${e.emoji} ${e.name} et le coule !`);
        out.push(`🦸 Sauveteur : ✨ +${fmt(xpR)} XP, 💰 +${fmt(Math.round(loot.gold * 0.6))} or`);
        out.push(`🙏 ${tu.name} : ✨ +${fmt(Math.round(xpR * 0.5))} XP`);
        out.push(...gainXp(ru, xpR).map((m) => `[${ru.name}] ${m}`));
        out.push(...gainXp(tu, Math.round(xpR * 0.5)).map((m) => `[${tu.name}] ${m}`));
      } else {
        e.hull = Math.max(1, e.hull - sim.dealt);
        await saveUser(env.usersData, env.uid, ru);
        return env.say(sysWin([`⚔️ ${bold(ru.name)} engage l'ennemi mais ne fait pas le poids...`, `💥 ${fmt(sim.dealt)} dégâts infligés puis retraite !`, `⚓ ${e.name} : ${pct(e.hull, e.maxHull)}% de coque`, `⏳ ${tu.name} est toujours en péril — un renfort ?`]));
      }
    }
    cleanupBattle(f);
    const cons = consume(ru, 1);
    tu.voyage = null;
    tu.st.rescued++;
    ru.st.rescues++;
    addRep(ru, 15);
    out.push(`💚 ${tu.name} est sauvé (coque ${fmt(tu.ship.hull)}/${fmt(St.maxHull)}).`, `🌟 +15 de renommée pour ${ru.name} !`, ...cons);
    await saveUser(env.usersData, env.uid, ru);
    await saveUser(env.usersData, f.uid, tu);
    return env.say(out.join("\n"));
  });
}

/* Raid contre un autre joueur */
async function finishRaid(env, f, u, S, out, kind) {
  const ctx = f.ctx;
  const tu = normalizeUser(await loadUser(env.usersData, ctx.targetUid));
  const take = Math.min(Math.floor(tu.gold * 0.1), 2000 + u.level * 300);
  tu.gold -= take;
  addGold(u, take);
  const lostGoods = [];
  const free = cargoFree(u);
  let used = 0;
  for (const g of Object.keys(tu.cargo)) {
    const t = Math.floor(tu.cargo[g] * 0.3);
    const fit = Math.min(t, Math.floor((free - used) / GOODS[g].weight));
    if (fit > 0) { addGood(tu, g, -fit); addGood(u, g, fit); used += fit * GOODS[g].weight; lostGoods.push(`${GOODS[g].emoji}×${fit}`); }
  }
  tu.protectedUntil = now() + 2 * 3600 * 1000;
  addBounty(u, 80);
  u.st.raids++;
  const xp = Math.round(60 + tu.level * 20);
  out.push(`🏴‍☠️ Tu pilles ${bold(tu.name)} : 💰 +${fmt(take)} or${lostGoods.length ? `, 📦 ${lostGoods.join(" ")}` : ""}`, `📜 Ta prime augmente de 80 (total ${fmt(u.bounty)})`, `✨ +${fmt(xp)} XP`);
  out.push(...gainXp(u, xp));
  await saveUser(env.usersData, ctx.targetUid, tu);
  return HOOKS.afterBattle(env, u, ctx, kind, out);
}

module.exports = {
  BATTLES,
  PRIZE_BY_TIER,
  ENEMY_FIRE,
  makeEnemy,
  pickEnemy,
  makeLegend,
  makeRaidEnemy,
  createBattle,
  armIdle,
  cleanupBattle,
  accuracy,
  mitigation,
  battleActions,
  battleCard,
  menuText,
  playerVolley,
  enemyMorale,
  enemyTurn,
  doBoarding,
  processRound,
  startBattle,
  sendBattleState,
  ACT_ALIAS,
  battleReply,
  rollLoot,
  endBattle,
  payRansom,
  resolveWreck,
  goDown,
  rescueExpire,
  simulateRescue,
  rescueFlow,
  finishRaid,
};
