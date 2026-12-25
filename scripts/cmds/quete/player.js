"use strict";

/* Quête — module « player » (voir quete.js) */

const { MAX_LEVEL, ENERGY_REGEN_MS, clamp, fmt, now, norm, bold } = require("./core");
const { CLASSES, STAT_INFO, STAT_KEYS, rankOf, xpNeed, ITEMS, SKILLS, MONSTERS, NPC_LIST, NPCS, QUESTS, TITLES } = require("./data");


/* ─────────────────────────── 12. MODÈLE JOUEUR ─────────────────────────── */
async function loadUser(usersData, uid) {
  const d = (await usersData.get(uid, "data")) || {};
  return d.quest || null;
}
async function saveUser(usersData, uid, u) {
  const d = (await usersData.get(uid, "data")) || {};
  d.quest = u;
  await usersData.set(uid, d, "data");
}
function newUser(name, clsKey) {
  const c = CLASSES[clsKey];
  const u = {
    v: 1, name, cls: clsKey, level: 1, xp: 0, points: 0,
    stats: Object.assign({}, c.base), sx: { str: 0, agi: 0, vit: 0, int: 0, per: 0 },
    hp: 1, mp: 1, gold: 120, energy: 60, eAt: now(), rAt: now(), loc: "aubepine",
    inv: { potion_s: 3, mana_s: 1 }, eq: { weapon: c.weapon, armor: null, boots: null, acc: null }, enh: {},
    skills: { [c.skill]: { uses: 0 } }, slots: [c.skill],
    quests: { active: [], done: [], qp: {} }, met: [], rel: {}, talked: {}, zk: {},
    st: { kills: {}, totalKills: 0, bandits: 0, adventures: 0, trains: 0, gates: 0, bosses: {}, rescues: 0, rescued: 0, deaths: 0, dailies: 0, goldEarned: 0, spar: 0 },
    flags: {}, shadows: [], titles: ["novice"], title: "novice",
    daily: { date: "", done: {}, claimed: false }, sparDay: { date: "", n: 0 }, created: now(),
  };
  const P = derive(u);
  u.hp = P.maxHp;
  u.mp = P.maxMp;
  return u;
}
function normalizeUser(u) {
  /* garde la compatibilité si de nouveaux champs sont ajoutés plus tard */
  u.inv = u.inv || {}; u.eq = u.eq || {}; u.enh = u.enh || {}; u.zk = u.zk || {};
  u.st = Object.assign({ kills: {}, totalKills: 0, bandits: 0, adventures: 0, trains: 0, gates: 0, bosses: {}, rescues: 0, rescued: 0, deaths: 0, dailies: 0, goldEarned: 0, spar: 0 }, u.st || {});
  u.flags = u.flags || {}; u.shadows = u.shadows || []; u.talked = u.talked || {};
  u.sparDay = u.sparDay || { date: "", n: 0 };
  return u;
}

/* ─────────────────────────── 13. ÉQUIPEMENT & STATS ─────────────────────────── */
function enhMul(u, slot) {
  return 1 + 0.08 * (u.enh[slot] || 0);
}
function equipTotals(u) {
  const tot = {};
  for (const slot of ["weapon", "armor", "boots", "acc"]) {
    const id = u.eq[slot];
    const it = id && ITEMS[id];
    if (!it || !it.st) continue;
    const mul = enhMul(u, slot);
    for (const [k, v] of Object.entries(it.st)) {
      let val = v;
      if (["atk", "def", "hp"].includes(k)) val = v * mul;
      if (slot === "weapon" && k === "atk" && it.cls && !it.cls.includes(u.cls)) val *= 0.6;
      tot[k] = (tot[k] || 0) + val;
    }
  }
  return tot;
}
function titleBonus(u) {
  const t = TITLES[u.title];
  return Object.assign({ atk: 0, def: 0, hp: 0, crit: 0, xp: 0, gold: 0 }, (t && t.bonus) || {});
}
function derive(u) {
  const eq = equipTotals(u);
  const tb = titleBonus(u);
  const s = {};
  for (const k of STAT_KEYS) s[k] = u.stats[k] + (eq[k] || 0);
  const P = {};
  P.s = s;
  P.maxHp = Math.round((90 + s.vit * 10 + u.level * 6 + (eq.hp || 0)) * (1 + tb.hp / 100));
  P.maxMp = Math.round(30 + s.int * 5 + u.level * 2 + (eq.mp || 0));
  P.atk = (4 + s.str * 2 + (eq.atk || 0)) * (1 + tb.atk / 100);
  P.mag = (4 + s.int * 2 + (eq.atk || 0) * 0.8) * (1 + tb.atk / 100);
  P.def = ((eq.def || 0) + s.vit * 0.5) * (1 + tb.def / 100);
  P.crit = clamp(5 + s.per * 0.6 + s.agi * 0.2 + (eq.crit || 0) + tb.crit, 0, 60);
  P.critDmg = 1.6;
  P.dodge = clamp(s.agi * 0.5 + (eq.dodge || 0), 0, 35);
  P.spd = s.agi * 2 + u.level;
  P.xpB = (eq.xp || 0) + tb.xp;
  P.goldB = (eq.gold || 0) + tb.gold;
  return P;
}
function maxEnergy(u) {
  return Math.min(250, 50 + u.level * 2);
}
function maxSlots(u) {
  return u.level >= 50 ? 5 : 4;
}
function shadowCap(u) {
  return Math.min(12, 3 + Math.floor(u.stats.int / 15));
}
/* Régénération passive : énergie, PV et PM hors combat */
function regen(u, inFight) {
  const t = now();
  const me = maxEnergy(u);
  if (u.energy >= me) {
    u.energy = Math.min(u.energy, me);
    u.eAt = t;
  } else {
    const gain = Math.floor((t - u.eAt) / ENERGY_REGEN_MS);
    if (gain > 0) {
      u.energy = Math.min(me, u.energy + gain);
      u.eAt = u.energy >= me ? t : u.eAt + gain * ENERGY_REGEN_MS;
    }
  }
  const P = derive(u);
  if (!inFight) {
    const mins = Math.floor((t - (u.rAt || t)) / 60000);
    if (mins > 0) {
      u.hp = Math.min(P.maxHp, u.hp + Math.ceil(P.maxHp * 0.02 * mins));
      u.mp = Math.min(P.maxMp, u.mp + Math.ceil(P.maxMp * 0.03 * mins));
      u.rAt = (u.rAt || t) + mins * 60000;
    }
  } else u.rAt = t;
  u.hp = clamp(u.hp, 0, P.maxHp);
  u.mp = clamp(u.mp, 0, P.maxMp);
  return P;
}
function spendEnergy(u, n) {
  if (u.energy < n) return false;
  if (u.energy >= maxEnergy(u)) u.eAt = now();
  u.energy -= n;
  return true;
}

/* ─────────────────────────── 14. INVENTAIRE ─────────────────────────── */
const invCount = (u, id) => u.inv[id] || 0;
function addItem(u, id, n = 1) {
  if (!ITEMS[id]) return;
  u.inv[id] = (u.inv[id] || 0) + n;
}
function takeItem(u, id, n = 1) {
  if ((u.inv[id] || 0) < n) return false;
  u.inv[id] -= n;
  if (u.inv[id] <= 0) delete u.inv[id];
  return true;
}
const TYPE_ORDER = { weapon: 0, armor: 1, boots: 2, acc: 3, use: 4, scroll: 5, mat: 6 };
function invList(u) {
  return Object.entries(u.inv)
    .filter(([id, n]) => ITEMS[id] && n > 0)
    .sort((a, b) => {
      const A = ITEMS[a[0]], B = ITEMS[b[0]];
      return (TYPE_ORDER[A.type] - TYPE_ORDER[B.type]) || ((A.tier || 0) - (B.tier || 0)) || A.name.localeCompare(B.name);
    });
}
function itemLabel(id) {
  const it = ITEMS[id];
  return it ? `${it.emoji} ${it.name}` : id;
}
function statsText(st) {
  const names = { atk: "ATQ", def: "DÉF", hp: "PV", mp: "PM", crit: "Crit%", dodge: "Esq%", str: "FOR", agi: "AGI", vit: "VIT", int: "INT", per: "PER", xp: "XP%", gold: "Or%" };
  return Object.entries(st || {}).map(([k, v]) => `${names[k] || k} +${Math.round(v * 10) / 10}`).join(" ");
}
function findItem(u, query) {
  const list = invList(u);
  const q = norm(query);
  if (!q) return null;
  if (/^\d+$/.test(q)) {
    const e = list[parseInt(q, 10) - 1];
    return e ? e[0] : null;
  }
  const exact = list.find(([id]) => id === q || norm(ITEMS[id].name) === q);
  if (exact) return exact[0];
  const part = list.find(([id]) => norm(ITEMS[id].name).includes(q));
  return part ? part[0] : null;
}
function sellPrice(it) {
  return Math.max(1, Math.floor((it.price || 1) * 0.4));
}

/* ─────────────────────────── 15. XP, NIVEAUX, POUVOIRS ─────────────────────────── */
function addGold(u, n) {
  u.gold = Math.max(0, u.gold + Math.floor(n));
  if (n > 0) u.st.goldEarned += Math.floor(n);
}
function learnSkill(u, id) {
  if (u.skills[id]) return false;
  u.skills[id] = { uses: 0 };
  const sk = SKILLS[id];
  if (sk.type !== "passive" && u.slots.length < maxSlots(u)) u.slots.push(id);
  if (id === "extraction") u.flags.shadow = true;
  return true;
}
function autoLearn(u) {
  const msgs = [];
  for (const sk of Object.values(SKILLS)) {
    if (sk.src === "level" && sk.cls && sk.cls.includes(u.cls) && u.level >= sk.lvl && !u.skills[sk.id]) {
      learnSkill(u, sk.id);
      msgs.push(`✨ Nouveau pouvoir : ${sk.emoji} ${sk.name} !`);
    }
  }
  return msgs;
}
function skillLevel(u, id) {
  const s = u.skills[id];
  return s ? Math.min(5, 1 + Math.floor(s.uses / 25)) : 1;
}
function skillMult(u, sk) {
  return sk.mult * (1 + 0.12 * (skillLevel(u, sk.id) - 1));
}
/* Gagne de l'XP, gère les montées de niveau. Retourne des lignes de texte. */
function gainXp(u, amount) {
  const msgs = [];
  amount = Math.max(0, Math.floor(amount));
  u.xp += amount;
  let ups = 0;
  while (u.level < MAX_LEVEL && u.xp >= xpNeed(u.level)) {
    u.xp -= xpNeed(u.level);
    u.level++;
    ups++;
    u.points += 5;
    for (const k of CLASSES[u.cls].grow) u.stats[k] += 1;
    const sl = autoLearn(u);
    msgs.push(...sl);
  }
  if (u.level >= MAX_LEVEL) u.xp = 0;
  if (ups > 0) {
    const P = derive(u);
    u.hp = Math.min(P.maxHp, u.hp + Math.ceil(P.maxHp * 0.5));
    u.mp = Math.min(P.maxMp, u.mp + Math.ceil(P.maxMp * 0.5));
    const r = rankOf(u.level);
    msgs.unshift(`🎉 ${bold("NIVEAU SUPÉRIEUR")} ! Niv. ${u.level} (Rang ${r.e}${r.id}) — +${ups * 5} points de stats`);
  }
  return msgs;
}
function checkTitles(u) {
  const msgs = [];
  for (const [id, t] of Object.entries(TITLES)) {
    if (!u.titles.includes(id) && t.cond && t.cond(u)) {
      u.titles.push(id);
      msgs.push(`🏷️ Nouveau titre : ${t.name} !`);
    }
  }
  return msgs;
}
function pushShadow(u, enemy) {
  const cap = shadowCap(u);
  const sh = { name: `Ombre de ${enemy.name}`, emoji: enemy.emoji, lvl: enemy.lvl, pow: Math.round(enemy.atk * (enemy.boss ? 0.6 : 0.45)) };
  if (u.shadows.length < cap) {
    u.shadows.push(sh);
    return { ok: true, sh };
  }
  let wi = 0;
  u.shadows.forEach((s, i) => { if (s.pow < u.shadows[wi].pow) wi = i; });
  if (u.shadows[wi].pow < sh.pow) {
    u.shadows[wi] = sh;
    return { ok: true, sh, replaced: true };
  }
  return { ok: false, sh };
}

/* ─────────────────────────── 16. MISSIONS : LOGIQUE ─────────────────────────── */
function questProgress(u, q) {
  const o = q.obj;
  if (o.type === "collect") return Math.min(invCount(u, o.target), o.n);
  if (o.type === "shadow") return Math.min(u.shadows.length, o.n);
  return Math.min(u.quests.qp[q.id] || 0, o.n);
}
const questDone = (u, q) => questProgress(u, q) >= q.obj.n;
function objectiveText(q) {
  const o = q.obj;
  const mon = o.target && MONSTERS[o.target];
  switch (o.type) {
    case "kill": return o.target === "any" ? `Vaincre ${o.n} monstres` : `Vaincre ${o.n}× ${mon ? mon.name : o.target}`;
    case "bandit": return `Démanteler ${o.n} camp(s) de bandits`;
    case "collect": return `Rapporter ${o.n}× ${itemLabel(o.target)}`;
    case "train": return `${o.n} séance(s) d'entraînement`;
    case "explore": return `${o.n} aventure(s) d'exploration`;
    case "gate": return `Terminer ${o.n} portail(s)`;
    case "boss": return `Vaincre ${mon ? mon.name : o.target}`;
    case "talk": return `Parler à ${NPCS[o.target] ? NPCS[o.target].name : o.target}`;
    case "shadow": return `Posséder ${o.n} ombre(s)`;
    case "rescue": return `Sauver ${o.n} joueur(s)`;
    default: return "???";
  }
}
function emit(u, type, target, n = 1) {
  for (const qid of u.quests.active) {
    const q = QUESTS[qid];
    if (!q || q.obj.type !== type) continue;
    const o = q.obj;
    if ((type === "kill" || type === "boss" || type === "talk") && o.target !== "any" && o.target !== target) continue;
    u.quests.qp[qid] = Math.min(o.n, (u.quests.qp[qid] || 0) + n);
  }
}
/* Missions proposables dans un village (PNJ rencontrés) */
function availableQuests(u, villageId) {
  const out = [];
  for (const npc of NPC_LIST) {
    if (npc.village !== villageId || !u.met.includes(npc.id)) continue;
    for (const qid of npc.quests) {
      if (u.quests.done.includes(qid)) continue;
      if (u.quests.active.includes(qid)) break;
      const q = QUESTS[qid];
      if (u.level < q.lvl || (q.req && !q.req(u))) break;
      out.push({ q, npc });
      break;
    }
  }
  return out;
}
function rewardText(rew) {
  const parts = [];
  if (rew.xp) parts.push(`✨ ${fmt(rew.xp)} XP`);
  if (rew.gold) parts.push(`💰 ${fmt(rew.gold)} or`);
  if (rew.items) for (const [id, n] of Object.entries(rew.items)) parts.push(`${itemLabel(id)} ×${n}`);
  if (rew.skill) parts.push(`🌟 Pouvoir : ${SKILLS[rew.skill].name}`);
  if (rew.title) parts.push(`🏷️ Titre : ${TITLES[rew.title].name}`);
  return parts.join(" • ");
}
function grantReward(u, rew) {
  const msgs = [];
  const P = derive(u);
  if (rew.gold) addGold(u, rew.gold * (1 + P.goldB / 100));
  if (rew.items) for (const [id, n] of Object.entries(rew.items)) addItem(u, id, n);
  if (rew.skill && learnSkill(u, rew.skill)) msgs.push(`🌟 Nouveau pouvoir appris : ${SKILLS[rew.skill].emoji} ${SKILLS[rew.skill].name}`);
  if (rew.flag) u.flags[rew.flag] = true;
  if (rew.title && !u.titles.includes(rew.title)) {
    u.titles.push(rew.title);
    msgs.push(`🏷️ Titre obtenu : ${TITLES[rew.title].name}`);
  }
  if (rew.xp) msgs.push(...gainXp(u, rew.xp * (1 + P.xpB / 100)));
  return msgs;
}
function relLevel(u, npcId) {
  const r = u.rel[npcId] || 0;
  if (r >= 100) return { n: "Allié fidèle", e: "💖", disc: 15 };
  if (r >= 50) return { n: "Ami", e: "💛", disc: 10 };
  if (r >= 20) return { n: "Connaissance", e: "🤝", disc: 5 };
  return { n: "Inconnu", e: "👋", disc: 0 };
}
function bestDiscount(u, villageId) {
  let d = 0;
  for (const n of NPC_LIST) if (n.village === villageId && (n.role === "marchand" || n.role === "forgeron")) d = Math.max(d, relLevel(u, n.id).disc);
  return d;
}

/* Entraînement : exp de stats */
const statNeed = (u, k) => 60 + u.stats[k] * 4;
/* convertit l'exp d'entraînement en points de stats */
function statTrain(u) {
  const out = [];
  for (const k of STAT_KEYS) {
    while (u.sx[k] >= statNeed(u, k)) {
      u.sx[k] -= statNeed(u, k);
      u.stats[k]++;
      out.push(`📊 ${STAT_INFO[k].emoji} ${STAT_INFO[k].name} augmente : ${u.stats[k]} !`);
    }
  }
  return out;
}

module.exports = {
  loadUser,
  saveUser,
  newUser,
  normalizeUser,
  enhMul,
  equipTotals,
  titleBonus,
  derive,
  maxEnergy,
  maxSlots,
  shadowCap,
  regen,
  spendEnergy,
  invCount,
  addItem,
  takeItem,
  TYPE_ORDER,
  invList,
  itemLabel,
  statsText,
  findItem,
  sellPrice,
  addGold,
  learnSkill,
  autoLearn,
  skillLevel,
  skillMult,
  gainXp,
  checkTitles,
  pushShadow,
  questProgress,
  questDone,
  objectiveText,
  emit,
  availableQuests,
  rewardText,
  grantReward,
  relLevel,
  bestDiscount,
  statNeed,
  statTrain,
};
