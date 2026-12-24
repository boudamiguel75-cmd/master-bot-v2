"use strict";

/* Pirate — module « player » (voir pirate.js) */

const { MAX_LEVEL, pick, clamp, fmt, now, bold } = require("./core");
const { SHIP_LIST, SHIPS, CANNONS, FIGUREHEADS, AMMO, RELICS, GOODS, FACTIONS, PORT, ROLES, SHIP_NAMES, TALENTS, REP_RANKS, STORY, CLUES } = require("./data");


/* ─────────────────────────── 11. MODÈLE DU CAPITAINE ─────────────────────────── */
async function loadUser(usersData, uid) {
  const d = (await usersData.get(uid, "data")) || {};
  return d.pirate || null;
}
async function saveUser(usersData, uid, u) {
  const d = (await usersData.get(uid, "data")) || {};
  d.pirate = u;
  await usersData.set(uid, d, "data");
}
function newUser(name) {
  return {
    v: 1, name, level: 1, xp: 0, gold: 600, bank: 0, rep: 0, bounty: 0, loc: "tortue", day: 1,
    ship: { id: "chaloupe", name: pick(SHIP_NAMES), hull: 130, sails: 100, cannon: 0, plating: 0, sailT: 0, holdT: 0, figure: null },
    crew: { sailors: 5, morale: 70, officers: {}, unpaid: 0 },
    food: 40, rum: 10, ammo: { boulet: 20, rame: 0, mitraille: 0, incendiaire: 0 },
    cargo: {}, relics: [], talents: [], missions: [], missionsDone: {}, story: { ch: 0, p: 0 },
    map: { pieces: 0, target: null }, voyage: null, protectedUntil: 0, lastRaid: 0, lastTavern: "",
    st: { wins: 0, sunk: 0, captured: 0, fled: 0, wrecks: 0, trades: 0, profit: 0, discovered: 0, legends: {}, treasures: 0, distance: 0, raids: 0, rescues: 0, rescued: 0, days: 0, goldEarned: 0, bribes: 0 },
    title: "", created: now(),
  };
}
function normalizeUser(u) {
  u.cargo = u.cargo || {}; u.relics = u.relics || []; u.talents = u.talents || []; u.missions = u.missions || [];
  u.missionsDone = u.missionsDone || {}; u.story = u.story || { ch: 0, p: 0 }; u.map = u.map || { pieces: 0, target: null };
  u.crew.officers = u.crew.officers || {}; u.ammo = Object.assign({ boulet: 0, rame: 0, mitraille: 0, incendiaire: 0 }, u.ammo || {});
  u.st = Object.assign({ wins: 0, sunk: 0, captured: 0, fled: 0, wrecks: 0, trades: 0, profit: 0, discovered: 0, legends: {}, treasures: 0, distance: 0, raids: 0, rescues: 0, rescued: 0, days: 0, goldEarned: 0, bribes: 0 }, u.st || {});
  return u;
}

/* ─────────────────────────── 12. STATISTIQUES DU NAVIRE ─────────────────────────── */
const shipDef = (u) => SHIPS[u.ship.id];
function relicFx(u) {
  const t = {};
  for (const id of u.relics) {
    const r = RELICS[id];
    if (r) for (const [k, v] of Object.entries(r.fx)) t[k] = (t[k] || 0) + v;
  }
  const f = u.ship.figure && FIGUREHEADS[u.ship.figure];
  if (f) for (const [k, v] of Object.entries(f.fx)) t[k] = (t[k] || 0) + v;
  return t;
}
const offLvl = (u, role) => (u.crew.officers[role] ? u.crew.officers[role].lvl : 0);
const crewTotal = (u) => u.crew.sailors + Object.keys(u.crew.officers).length;
function derive(u) {
  const sh = shipDef(u);
  const fx = relicFx(u);
  const S = { sh, fx };
  S.maxHull = Math.round(sh.hull * (1 + 0.08 * u.ship.plating) * (1 + (fx.hull || 0)));
  S.armor = sh.armor + 3 * u.ship.plating;
  S.guns = sh.guns;
  S.dmgGun = CANNONS[u.ship.cannon].dmg;
  S.crewCap = sh.crew;
  S.cargoCap = Math.round(sh.cargo * (1 + 0.15 * u.ship.holdT));
  S.moraleMax = 100 + (fx.morale || 0);
  S.moraleF = 0.7 + 0.3 * clamp(u.crew.morale / 100, 0, 1.2);
  S.crewF = clamp(u.crew.sailors / (sh.crew * 0.6), 0.35, 1.15);
  S.fireMul = (1 + 0.03 * offLvl(u, "canonnier")) * (1 + (fx.fire || 0)) * (1 + u.level * 0.01);
  S.speed = (sh.speed + u.ship.sailT + (fx.speed || 0)) * (1 + 0.02 * offLvl(u, "navigateur")) * (0.5 + 0.5 * (u.ship.sails / 100));
  S.volley = S.guns * S.dmgGun * S.crewF * S.moraleF * S.fireMul;
  S.acc = fx.acc || 0;
  S.fear = (fx.fear || 0) + Math.min(25, u.rep / 400);
  S.foodCap = sh.crew * 8 + 60;
  S.tradeBonus = fx.trade || 0;
  S.foodSave = clamp(0.015 * offLvl(u, "navigateur") + 0.02 * offLvl(u, "cuisinier") + (fx.food || 0), 0, 0.6);
  return S;
}
function repRank(u) {
  let r = REP_RANKS[0];
  for (const x of REP_RANKS) if (u.rep >= x.min) r = x;
  return r;
}
const xpNeed = (lvl) => Math.floor(60 * Math.pow(lvl, 1.5));
function bountyLabel(b) {
  if (b >= 5000) return "🔴 Ennemi public n°1";
  if (b >= 2000) return "🟠 Très recherché";
  if (b >= 500) return "🟡 Recherché";
  if (b > 0) return "⚪ Suspect";
  return "🟢 Aucun avis de recherche";
}
function addGold(u, n) {
  u.gold = Math.max(0, u.gold + Math.floor(n));
  if (n > 0) u.st.goldEarned += Math.floor(n);
}
function addBounty(u, n) {
  u.bounty = Math.max(0, Math.round(u.bounty + n));
}
function addMorale(u, n) {
  u.crew.morale = clamp(Math.round(u.crew.morale + n), 0, derive(u).moraleMax);
}
function gainXp(u, amount) {
  const msgs = [];
  u.xp += Math.max(0, Math.floor(amount));
  let ups = 0;
  while (u.level < MAX_LEVEL && u.xp >= xpNeed(u.level)) {
    u.xp -= xpNeed(u.level);
    u.level++;
    ups++;
    for (const [id, t] of Object.entries(TALENTS)) {
      if (t.lvl <= u.level && !u.talents.includes(id)) {
        u.talents.push(id);
        msgs.push(`🌟 Nouveau talent de capitaine : ${t.emoji} ${t.name} !`);
      }
    }
    for (const s of SHIP_LIST) if (s[3] === u.level && s[4] > 0) msgs.push(`⛵ Tu peux désormais acheter : ${s[2]} ${s[1]} !`);
  }
  if (u.level >= MAX_LEVEL) u.xp = 0;
  if (ups) msgs.unshift(`🎉 ${bold("NIVEAU SUPÉRIEUR")} ! Capitaine niveau ${u.level}`);
  return msgs;
}
function addRep(u, n) {
  const before = repRank(u).name;
  u.rep = Math.max(0, u.rep + Math.round(n));
  const after = repRank(u).name;
  return after !== before ? [`🏅 Nouveau rang : ${after} !`] : [];
}

/* ─────────────────────────── 13. CALE, VIVRES, ÉQUIPAGE ─────────────────────────── */
function cargoUsed(u) {
  let t = 0;
  for (const [id, n] of Object.entries(u.cargo)) if (GOODS[id]) t += GOODS[id].weight * n;
  return t;
}
const cargoFree = (u) => derive(u).cargoCap - cargoUsed(u);
function addGood(u, id, n) {
  u.cargo[id] = (u.cargo[id] || 0) + n;
  if (u.cargo[id] <= 0) delete u.cargo[id];
}
function wagePerDay(u) {
  let w = u.crew.sailors * 2;
  for (const o of Object.values(u.crew.officers)) w += ROLES[o.role].wage * o.lvl;
  return w;
}
/* Consommation de vivres et de rhum pour `days` jours de mer */
function consume(u, days) {
  const S = derive(u);
  const n = crewTotal(u);
  const needFood = Math.ceil(n * 0.3 * days * (1 - S.foodSave));
  const needRum = Math.ceil(n * 0.1 * days);
  const out = [];
  u.crew.unpaid += wagePerDay(u) * days;
  u.st.days += days;
  u.day += days;
  if (u.food >= needFood) u.food -= needFood;
  else {
    const missing = needFood - u.food;
    u.food = 0;
    const lack = Math.max(1, Math.ceil(missing / Math.max(1, n * 0.3)));
    addMorale(u, -12 * lack);
    const lost = Math.min(u.crew.sailors - 1, Math.floor(u.crew.sailors * 0.04 * lack));
    if (lost > 0) { u.crew.sailors -= lost; out.push(`🍖 ${bold("FAMINE")} : ${lost} marin(s) meurent de faim !`); }
    else out.push("🍖 Les vivres manquent : l'équipage a faim et le moral s'effondre !");
  }
  if (u.rum >= needRum) u.rum -= needRum;
  else { u.rum = 0; addMorale(u, -4 * days); out.push("🍾 Plus de rhum ! Les hommes grognent."); }
  const cook = offLvl(u, "cuisinier");
  if (cook) addMorale(u, cook);
  const carp = offLvl(u, "charpentier");
  if (carp && u.ship.hull < S.maxHull) u.ship.hull = Math.min(S.maxHull, u.ship.hull + Math.round(S.maxHull * 0.01 * carp * days));
  return out;
}
/* Paie de l'équipage à quai */
function payWages(u) {
  if (u.crew.unpaid <= 0) return null;
  const due = Math.floor(u.crew.unpaid);
  if (u.gold >= due) {
    u.gold -= due;
    u.crew.unpaid = 0;
    addMorale(u, 4);
    return `💰 Tu as payé la solde de l'équipage : -${fmt(due)} or (moral +4)`;
  }
  const paid = u.gold;
  u.crew.unpaid -= paid;
  u.gold = 0;
  addMorale(u, -15);
  return `💸 Tu n'as pu verser que ${fmt(paid)} or sur ${fmt(due)} de solde... l'équipage gronde (moral -15) !`;
}

/* ─────────────────────────── 14. MARCHÉ ─────────────────────────── */
const hourSeed = () => Math.floor(now() / (3 * 3600 * 1000));
function hash01(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}
function goodPrice(portId, goodId, seed) {
  const p = PORT[portId];
  const g = GOODS[goodId];
  let mul = 1;
  if (p.prod.includes(goodId)) mul = 0.62;
  else if (p.dem.includes(goodId)) mul = 1.55;
  const noise = 1 + (hash01(`${portId}|${goodId}|${seed === undefined ? hourSeed() : seed}`) - 0.5) * 0.3;
  let price = g.base * mul * noise;
  if (g.contraband && FACTIONS[p.faction].enforce > 0) price *= 1.8;
  return Math.max(1, Math.round(price));
}
function buyPrice(u, portId, goodId) {
  return Math.max(1, Math.round(goodPrice(portId, goodId) * (1 + FACTIONS[PORT[portId].faction].tax) * (1 - derive(u).tradeBonus)));
}
function sellPrice(u, portId, goodId) {
  return Math.max(1, Math.round(goodPrice(portId, goodId) * (0.94 + derive(u).tradeBonus) * (1 - FACTIONS[PORT[portId].faction].tax)));
}

/* ─────────────────────────── 15. MISSIONS & HISTOIRE ─────────────────────────── */
function emit(u, type, target, n = 1) {
  const st = STORY[u.story.ch];
  if (st) {
    const o = st.obj;
    if (o.type === type && (!o.target || o.target === target)) u.story.p += n;
  }
  for (const m of u.missions) {
    if (m.type !== type) continue;
    if (m.target && m.target !== "any" && m.target !== target) continue;
    m.prog = Math.min(m.n, m.prog + n);
  }
}
function storyDone(u) {
  const st = STORY[u.story.ch];
  if (!st) return false;
  const o = st.obj;
  return u.story.p >= (o.n || 1);
}
function applyReward(u, r) {
  const out = [];
  if (r.gold) { addGold(u, r.gold); out.push(`💰 ${fmt(r.gold)} or`); }
  if (r.ammo) for (const [k, v] of Object.entries(r.ammo)) { u.ammo[k] += v; out.push(`${AMMO[k].emoji} ${AMMO[k].name} ×${v}`); }
  if (r.map) { out.push(...addPiece(u, r.map)); }
  if (r.relic && !u.relics.includes(r.relic)) { u.relics.push(r.relic); out.push(`${RELICS[r.relic].emoji} Relique : ${RELICS[r.relic].name}`); }
  if (r.title) { u.title = r.title; out.push(`🏷️ Titre : ${r.title}`); }
  if (r.ship) { u.ship.id = r.ship; u.ship.hull = derive(u).maxHull; out.push(`👻 Nouveau navire : ${SHIPS[r.ship].emoji} ${SHIPS[r.ship].name} !`); }
  if (r.xp) out.push(...gainXp(u, r.xp));
  return out;
}
/* Vérifie l'avancement de l'histoire et distribue la récompense */
function storyTick(u) {
  const out = [];
  while (storyDone(u)) {
    const st = STORY[u.story.ch];
    out.push(`\n📖 ${bold("CHAPITRE TERMINÉ")} : ${st.title}`);
    out.push(...applyReward(u, st.rew));
    u.story.ch++;
    u.story.p = 0;
    const nx = STORY[u.story.ch];
    if (nx) out.push(`📖 Prochain chapitre : ${nx.title} — ${nx.text}`);
    else out.push("🏆 Tu as terminé l'histoire principale : la Légende des Mers est à toi !");
  }
  return out;
}
function addPiece(u, n) {
  const out = [];
  u.map.pieces += n;
  out.push(`🗺️ Fragment de carte au trésor trouvé (${u.map.pieces}/3)`);
  if (u.map.pieces >= 3 && !u.map.target) {
    u.map.pieces -= 3;
    const ids = Object.keys(CLUES).filter((id) => id !== u.loc);
    u.map.target = pick(ids);
    out.push(`✨ Les 3 fragments s'assemblent ! Une carte complète : ${CLUES[u.map.target]}`, "👉 Trouve l'île, puis `pirate creuser`.");
  }
  return out;
}
function checkMissionsText(u) {
  return u.missions.map((m) => `${m.prog >= m.n ? "✅" : "🔸"} ${m.title} — ${m.prog}/${m.n}`);
}

module.exports = {
  loadUser,
  saveUser,
  newUser,
  normalizeUser,
  shipDef,
  relicFx,
  offLvl,
  crewTotal,
  derive,
  repRank,
  xpNeed,
  bountyLabel,
  addGold,
  addBounty,
  addMorale,
  gainXp,
  addRep,
  cargoUsed,
  cargoFree,
  addGood,
  wagePerDay,
  consume,
  payWages,
  hourSeed,
  hash01,
  goodPrice,
  buyPrice,
  sellPrice,
  emit,
  storyDone,
  applyReward,
  storyTick,
  addPiece,
  checkMissionsText,
};
