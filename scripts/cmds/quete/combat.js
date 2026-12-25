"use strict";

/* Quête — module « combat » (voir quete.js) */

const { FIGHT_IDLE_MS, RESCUE_WINDOW_MS, rand, rf, chance, pick, clamp, fmt, now, norm, bold, withLock, numE, head, section, sysWin, pct, line, sendThread, timerEnv } = require("./core");
const { CLASSES, CLASS_KEYS, STAT_INFO, STAT_KEYS, ITEMS, SKILLS, STATUS, MOVES, ARCH, VILLAGE } = require("./data");
const { loadUser, saveUser, normalizeUser, derive, regen, spendEnergy, invCount, addItem, takeItem, itemLabel, addGold, skillLevel, skillMult, gainXp, checkTitles, pushShadow, emit, statTrain } = require("./player");


/* ─────────────────────────── 17. MOTEUR DE COMBAT ─────────────────────────── */
const FIGHTS = new Map(); /* uid -> combat en cours */

function makeEnemy(def, opts = {}) {
  const A = ARCH[def.arch || "balanced"];
  const lvl = clamp(opts.lvl || def.lvl, 1, 130);
  let mHp = 1, mAtk = 1, mDef = 1, mXp = 1, mGold = 1, tag = "";
  const boss = !!(opts.boss || def.boss);
  const elite = !boss && !!opts.elite;
  if (boss) { mHp = 3.2; mAtk = 1.3; mDef = 1.2; mXp = 10; mGold = 8; tag = "BOSS"; }
  else if (elite) { mHp = 1.7; mAtk = 1.2; mDef = 1.12; mXp = 2.6; mGold = 2.5; tag = "ÉLITE"; }
  const hp = Math.round((30 + lvl * 26) * A.hp * mHp);
  return {
    id: def.id, name: def.name, emoji: def.emoji, lvl, hp, maxHp: hp,
    atk: (7 + lvl * 4.2) * A.atk * mAtk, def: (1 + lvl * 1.7) * A.def * mDef,
    spd: (10 + lvl * 2) * A.spd, dodge: A.dodge, moves: def.moves.slice(),
    xp: Math.round((14 + lvl * 8) * mXp * A.xp), gold: Math.round((6 + lvl * 4) * mGold * rf(0.8, 1.2)),
    drops: def.drops || [], boss, elite, tag, bandit: !!def.bandit, zone: def.zone || null,
    st: {}, phase2: false,
  };
}
function mitig(def, attLvl) {
  return def / (def + 25 + attLvl * 4);
}
function hitDmg(raw, def, attLvl, pierce = 0) {
  return Math.max(1, Math.round(raw * (1 - mitig(def * (1 - pierce), attLvl))));
}
/* Statuts : { nom: {turns, val} } */
function sGet(st, k) {
  return st[k] && st[k].turns > 0 ? st[k].val : 0;
}
function sSet(st, k, turns, val) {
  st[k] = { turns, val };
}
function statusLine(st) {
  const out = [];
  for (const [k, v] of Object.entries(st)) if (v.turns > 0 && STATUS[k]) out.push(`${STATUS[k].e}${STATUS[k].n}(${v.turns})`);
  return out.join(" ");
}
function tickDown(st) {
  for (const k of Object.keys(st)) {
    st[k].turns--;
    if (st[k].turns <= 0) delete st[k];
  }
}

function createFight(env, u, enemy, ctx) {
  const f = {
    uid: env.uid, threadID: env.threadID, enemy, ctx: ctx || { type: "hunt" }, turn: 1,
    p: {}, cd: {}, state: "active", rescue: null, charging: false, guard: false, timer: null, rescueTimer: null,
    stolen: 0, rageShadows: 1, lastMsg: null,
  };
  FIGHTS.set(env.uid, f);
  armIdle(f, env.usersData);
  return f;
}
function armIdle(f, usersData) {
  if (f.timer) clearTimeout(f.timer);
  f.timer = setTimeout(async () => {
    if (FIGHTS.get(f.uid) !== f || f.state !== "active") return;
    await withLock(f.uid, async () => {
      if (FIGHTS.get(f.uid) !== f) return;
      cleanupFight(f);
      await sendThread(f.threadID, `${sysWin(["⏳ Combat abandonné (inactivité).", "Tu t'es enfui du champ de bataille."])}`);
    });
  }, FIGHT_IDLE_MS);
}
function cleanupFight(f) {
  if (f.timer) clearTimeout(f.timer);
  if (f.rescueTimer) clearTimeout(f.rescueTimer);
  if (FIGHTS.get(f.uid) === f) FIGHTS.delete(f.uid);
  f.state = "over";
}

/* Actions disponibles ce tour */
function fightActions(f, u) {
  const acts = [];
  acts.push({ k: "atk", label: "⚔️ Attaque" });
  acts.push({ k: "guard", label: "🛡️ Garde (dégâts réduits, +PM)" });
  const hpPot = bestPotion(u, "hp", u.hp, derive(u).maxHp);
  if (hpPot) acts.push({ k: "potion_hp", label: `🧪 ${ITEMS[hpPot].name} (x${invCount(u, hpPot)})`, item: hpPot });
  const mpPot = bestPotion(u, "mp", u.mp, derive(u).maxMp);
  if (mpPot) acts.push({ k: "potion_mp", label: `💙 ${ITEMS[mpPot].name} (x${invCount(u, mpPot)})`, item: mpPot });
  for (const id of u.slots) {
    const sk = SKILLS[id];
    if (!sk || sk.type === "passive") continue;
    const cd = f.cd[id] || 0;
    const tag = cd > 0 ? `⏳${cd}t` : `${sk.mp} PM`;
    acts.push({ k: "skill", id, label: `${sk.emoji} ${sk.name} (${tag}) Niv.${skillLevel(u, id)}` });
  }
  const P = derive(u);
  if (u.hp / P.maxHp < 0.4) acts.push({ k: "sos", label: "📢 Appeler à l'aide (SOS)" });
  if (!f.ctx.red) acts.push({ k: "flee", label: "💨 Fuir" });
  return acts;
}
function bestPotion(u, kind, cur, max) {
  const list = Object.keys(u.inv)
    .filter((id) => ITEMS[id] && ITEMS[id].use && (kind === "hp" ? (ITEMS[id].use.hp || ITEMS[id].use.hpPct) : ITEMS[id].use.mp))
    .map((id) => ({ id, val: kind === "hp" ? (ITEMS[id].use.hpPct ? max : ITEMS[id].use.hp) : ITEMS[id].use.mp }))
    .sort((a, b) => a.val - b.val);
  if (!list.length) return null;
  const missing = max - cur;
  return (list.find((x) => x.val >= missing) || list[list.length - 1]).id;
}

function fightCard(f, u, logs, extra) {
  const e = f.enemy;
  const P = derive(u);
  const tag = e.tag ? ` 〔${e.tag}〕` : "";
  const out = [];
  out.push(head("⚔️", `COMBAT • Tour ${f.turn}`));
  out.push(`${e.emoji} ${bold(e.name)}${tag} — Niv.${e.lvl}`);
  out.push(line("❤️", e.hp, e.maxHp, e.boss ? "boss" : "hp", 10));
  const es = statusLine(e.st);
  if (es) out.push(`   ${es}`);
  out.push("        ⚔️ 𝗩𝗦 ⚔️");
  out.push(`${CLASSES[u.cls].emoji} ${bold(u.name)} — Niv.${u.level}`);
  out.push(line("❤️", u.hp, P.maxHp, "hp", 10));
  out.push(line("💙", u.mp, P.maxMp, "mp", 8));
  const sh = sGet(f.p, "shield");
  if (sh > 0) out.push(`🔰 Bouclier : ${fmt(sh)}`);
  const ps = statusLine(f.p);
  if (ps) out.push(`   ${ps}`);
  if (u.shadows.length) out.push(`👥 Ombres alliées : ${u.shadows.length}`);
  if (logs && logs.length) {
    out.push(section("Actions"));
    out.push(...logs.slice(-9));
  }
  if (f.charging) out.push("⚠️ " + bold("ATTAQUE DÉVASTATRICE IMMINENTE") + " — 🛡️ Garde conseillée !");
  if (u.hp / P.maxHp <= 0.25 && u.hp > 0) out.push("🚨 PV CRITIQUES ! Utilise une potion, fuis, ou lance un SOS.");
  if (extra) out.push(extra);
  return out.join("\n");
}
function actionMenu(acts) {
  return [section("Ton action"), ...acts.map((a, i) => `${numE(i + 1)} ${a.label}`), "↩️ Réponds avec le numéro de l'action"].join("\n");
}

/* Un coup du joueur (attaque de base ou pouvoir offensif) */
function playerStrike(f, u, P, sk, logs) {
  const e = f.enemy;
  const magic = sk.type === "magic";
  const base = magic ? P.mag : P.atk;
  const mult = sk.id ? skillMult(u, sk) : sk.mult;
  const hits = sk.hits || 1;
  let total = 0, crits = 0, miss = 0;
  const atkB = 1 + sGet(f.p, "atkUp") / 100;
  const critB = (sk.critBonus || 0) + sGet(f.p, "critUp");
  for (let i = 0; i < hits; i++) {
    if (chance(e.dodge)) { miss++; continue; }
    let raw = base * mult * rf(0.92, 1.08) * atkB;
    if (sk.exec && (e.hp / e.maxHp) * 100 <= sk.exec) raw *= 1.8;
    if (chance(P.crit + critB)) { raw *= P.critDmg; crits++; }
    total += hitDmg(raw, e.def, e.lvl, sk.pierce || 0);
  }
  if (total <= 0) {
    logs.push(`💨 ${e.name} esquive ${sk.name || "ton attaque"} !`);
    return 0;
  }
  e.hp = Math.max(0, e.hp - total);
  logs.push(`${sk.emoji || "⚔️"} ${sk.name} → ${fmt(total)} dégâts${crits ? " 💥CRITIQUE" + (crits > 1 ? " x" + crits : "") : ""}${miss ? ` (${miss} raté)` : ""}`);
  if (sk.drain) {
    const heal = Math.round(total * sk.drain);
    u.hp = Math.min(P.maxHp, u.hp + heal);
    logs.push(`🩸 Tu absorbes ${fmt(heal)} PV`);
  }
  return total;
}
function applyPlayerFx(f, u, P, sk, logs) {
  const fx = sk.fx;
  if (!fx) return;
  const e = f.enemy;
  if (fx.dot && e.hp > 0) {
    const base = sk.type === "magic" ? P.mag : P.atk;
    sSet(e.st, fx.dot.kind, fx.dot.turns, Math.max(1, Math.round(base * fx.dot.pct)));
    logs.push(`${STATUS[fx.dot.kind].e} ${e.name} subit : ${STATUS[fx.dot.kind].n} (${fx.dot.turns} tours)`);
  }
  if (fx.stun && e.hp > 0 && !e.boss && chance(fx.stun.chance)) {
    sSet(e.st, "stun", fx.stun.turns, 1);
    logs.push(`💫 ${e.name} est étourdi !`);
  } else if (fx.stun && e.hp > 0 && e.boss && chance(fx.stun.chance * 0.4)) {
    sSet(e.st, "stun", 1, 1);
    logs.push(`💫 Même le boss vacille un instant !`);
  }
  if (fx.weaken) { sSet(e.st, "weaken", fx.weaken.turns, fx.weaken.pct); logs.push(`📉 L'attaque de ${e.name} diminue de ${fx.weaken.pct}%`); }
  if (fx.buffAtk) { sSet(f.p, "atkUp", fx.buffAtk.turns + 1, fx.buffAtk.pct); logs.push(`📈 Attaque +${fx.buffAtk.pct}% (${fx.buffAtk.turns} tours)`); }
  if (fx.buffDef) { sSet(f.p, "defUp", fx.buffDef.turns + 1, fx.buffDef.pct); logs.push(`🛡️ Défense +${fx.buffDef.pct}% (${fx.buffDef.turns} tours)`); }
  if (fx.buffDodge) { sSet(f.p, "dodgeUp", fx.buffDodge.turns + 1, fx.buffDodge.pct); logs.push(`💨 Esquive +${fx.buffDodge.pct}% (${fx.buffDodge.turns} tours)`); }
  if (fx.buffCrit) { sSet(f.p, "critUp", fx.buffCrit.turns + 1, fx.buffCrit.pct); logs.push(`🎯 Critique +${fx.buffCrit.pct}% (${fx.buffCrit.turns} tours)`); }
  if (fx.shield) {
    const val = Math.round(P.maxHp * fx.shield.pct / 100);
    sSet(f.p, "shield", 99, (sGet(f.p, "shield") || 0) + val);
    logs.push(`🔰 Bouclier de ${fmt(val)} PV`);
  }
  if (fx.heal) {
    const h = Math.round(P.mag * fx.heal.mag);
    u.hp = Math.min(P.maxHp, u.hp + h);
    logs.push(`💚 Tu récupères ${fmt(h)} PV`);
  }
  if (fx.healPct) {
    const h = Math.round(P.maxHp * fx.healPct / 100);
    u.hp = Math.min(P.maxHp, u.hp + h);
    logs.push(`🌿 Tu récupères ${fmt(h)} PV`);
  }
  if (fx.recoil) {
    const r = Math.round(P.maxHp * fx.recoil / 100);
    u.hp = Math.max(1, u.hp - r);
    logs.push(`💢 Le contrecoup te coûte ${fmt(r)} PV`);
  }
  if (fx.shadowRage) {
    f.rageShadows = fx.shadowRage;
    logs.push(`👥 Tes ombres hurlent : puissance x${fx.shadowRage} !`);
  }
}

/* Dégâts de l'armée des ombres */
function shadowsAttack(f, u, logs) {
  if (!u.shadows.length || f.enemy.hp <= 0) return;
  const e = f.enemy;
  let total = 0;
  for (const sh of u.shadows) {
    if (chance(e.dodge)) continue;
    total += hitDmg(sh.pow * rf(0.85, 1.1) * f.rageShadows, e.def, sh.lvl);
  }
  f.rageShadows = 1;
  if (total > 0) {
    e.hp = Math.max(0, e.hp - total);
    logs.push(`👥 ${bold("ARISE")} — ton armée d'ombres inflige ${fmt(total)} dégâts`);
  }
}

/* Tick des dégâts sur la durée */
function tickDots(st, who, logs, setHp) {
  for (const k of ["burn", "poison", "bleed"]) {
    if (st[k] && st[k].turns > 0) {
      const d = st[k].val;
      setHp(d);
      logs.push(`${STATUS[k].e} ${who} subit ${fmt(d)} dégâts (${STATUS[k].n})`);
    }
  }
}

/* Tour de l'ennemi. Retourne rien : modifie u.hp et logs. */
function enemyTurn(f, u, P, logs) {
  const e = f.enemy;
  if (e.hp <= 0) return;
  tickDots(e.st, e.name, logs, (d) => { e.hp = Math.max(0, e.hp - d); });
  if (e.hp <= 0) return;
  if (sGet(e.st, "stun")) {
    logs.push(`💫 ${e.name} est étourdi et perd son tour !`);
    tickDown(e.st);
    return;
  }
  /* phase 2 des boss */
  if (e.boss && !e.phase2 && e.hp / e.maxHp <= 0.5) {
    e.phase2 = true;
    e.atk *= 1.25;
    logs.push(`🔥 ${bold("PHASE 2")} — ${e.name} entre dans une rage furieuse ! (+25% attaque)`);
  }
  let move;
  let mult;
  if (f.charging) {
    f.charging = false;
    move = { name: "ANÉANTISSEMENT", mult: 2.4 };
  } else if ((e.boss || e.elite) && f.turn % 4 === 3) {
    f.charging = true;
    logs.push(`⚠️ ${e.name} rassemble une énergie terrifiante...`);
    tickDown(e.st);
    return;
  } else {
    move = MOVES[pick(e.moves)];
  }
  if (move.healSelf) {
    const h = Math.round(e.maxHp * move.healSelf);
    e.hp = Math.min(e.maxHp, e.hp + h);
    logs.push(`💚 ${e.name} utilise ${move.name} et récupère ${fmt(h)} PV`);
    tickDown(e.st);
    return;
  }
  if (move.selfAtk) {
    sSet(e.st, "atkUp", move.selfAtk.turns + 1, move.selfAtk.pct);
    logs.push(`📢 ${e.name} utilise ${move.name} : son attaque augmente !`);
    tickDown(e.st);
    return;
  }
  const hits = move.hits || 1;
  const eAtkB = (1 + sGet(e.st, "atkUp") / 100) * (1 - sGet(e.st, "weaken") / 100);
  let totalDmg = 0, dodged = 0, crit = false;
  for (let i = 0; i < hits; i++) {
    if (chance(clamp(P.dodge + sGet(f.p, "dodgeUp"), 0, 80))) { dodged++; continue; }
    let raw = e.atk * move.mult * rf(0.9, 1.1) * eAtkB;
    if (chance(6)) { raw *= 1.5; crit = true; }
    const myDef = P.def * (1 + sGet(f.p, "defUp") / 100);
    let d = hitDmg(raw, myDef, e.lvl);
    if (f.guard) d = Math.round(d * (f.charging ? 0.3 : 0.45));
    if (move.name === "ANÉANTISSEMENT" && f.guard) d = Math.round(d * 0.5);
    totalDmg += d;
  }
  if (move.mult > 0 && totalDmg === 0) {
    logs.push(`💨 Tu esquives ${move.name} de ${e.name} !`);
  } else if (move.mult > 0) {
    let dmg = totalDmg;
    const sh = sGet(f.p, "shield");
    if (sh > 0) {
      const ab = Math.min(sh, dmg);
      f.p.shield.val -= ab;
      dmg -= ab;
      if (f.p.shield.val <= 0) delete f.p.shield;
      logs.push(`🔰 Ton bouclier absorbe ${fmt(ab)} dégâts`);
    }
    u.hp = Math.max(0, u.hp - dmg);
    logs.push(`${e.emoji} ${e.name} → ${move.name} : ${fmt(totalDmg)} dégâts${crit ? " 💥" : ""}${f.guard ? " (gardé)" : ""}${dodged ? ` (${dodged} esquivé)` : ""}`);
    if (move.drain) {
      const h = Math.round(totalDmg * move.drain);
      e.hp = Math.min(e.maxHp, e.hp + h);
      logs.push(`🩸 ${e.name} se soigne de ${fmt(h)} PV`);
    }
    if (move.dot) {
      sSet(f.p, move.dot.kind, move.dot.turns + 1, Math.max(1, Math.round(e.atk * move.dot.pct * 0.5)));
      logs.push(`${STATUS[move.dot.kind].e} Tu subis : ${STATUS[move.dot.kind].n}`);
    }
    if (move.weaken) {
      sSet(f.p, "atkUp", move.weaken.turns + 1, -move.weaken.pct);
      logs.push(`📉 Ton attaque diminue de ${move.weaken.pct}%`);
    }
    if (move.stunP && chance(move.stunP) && !f.guard) {
      sSet(f.p, "stun", 1, 1);
      logs.push(`💫 Tu es étourdi !`);
    }
    if (move.steal && f.ctx.type !== "spar") {
      const s = Math.min(u.gold, Math.max(1, Math.round(u.gold * move.steal)));
      u.gold -= s;
      f.stolen += s;
      logs.push(`🪙 ${e.name} te vole ${fmt(s)} or !`);
    }
  }
  tickDown(e.st);
}
/* Un tour complet : action joueur -> ombres -> ennemi. Retourne "win" | "down" | null */
function processRound(f, u, P, act, logs) {
  f.guard = false;
  /* DoT du joueur */
  tickDots(f.p, "Tu", logs, (d) => { u.hp = Math.max(0, u.hp - d); });
  if (u.hp <= 0) return "down";
  const skip = false;
  if (!skip) {
    switch (act.k) {
      case "atk": {
        const magic = u.cls === "mage";
        playerStrike(f, u, P, { name: magic ? "Trait Arcanique" : "Attaque", emoji: magic ? "✨" : "⚔️", type: magic ? "magic" : "phys", mult: 1.0 }, logs);
        break;
      }
      case "guard":
        f.guard = true;
        u.mp = Math.min(P.maxMp, u.mp + Math.ceil(P.maxMp * 0.1));
        logs.push("🛡️ Tu te mets en garde et récupères du souffle (+PM)");
        break;
      case "potion_hp": case "potion_mp": {
        const it = ITEMS[act.item];
        if (takeItem(u, act.item, 1)) {
          if (it.use.hp || it.use.hpPct) {
            const h = it.use.hpPct ? Math.round(P.maxHp * it.use.hpPct / 100) : it.use.hp;
            const before = u.hp;
            u.hp = Math.min(P.maxHp, u.hp + h);
            logs.push(`🧪 ${it.name} : +${fmt(u.hp - before)} PV`);
          } else if (it.use.mp) {
            const before = u.mp;
            u.mp = Math.min(P.maxMp, u.mp + it.use.mp);
            logs.push(`💙 ${it.name} : +${fmt(u.mp - before)} PM`);
          }
        }
        break;
      }
      case "skill": {
        const sk = SKILLS[act.id];
        u.mp -= sk.mp;
        f.cd[act.id] = sk.cd + 1;
        u.skills[act.id].uses++;
        if (sk.mult > 0) playerStrike(f, u, P, sk, logs);
        else logs.push(`${sk.emoji} Tu utilises ${sk.name} !`);
        applyPlayerFx(f, u, P, sk, logs);
        break;
      }
      case "flee": {
        const e = f.enemy;
        const ch = clamp(50 + (P.spd - e.spd) * 0.3, 15, 90);
        if (chance(ch)) return "fled";
        logs.push("🏃 Tu tentes de fuir mais l'ennemi te bloque le passage !");
        break;
      }
    }
  }
  /* ombres */
  if (f.enemy.hp > 0 && !skip) shadowsAttack(f, u, logs);
  if (f.enemy.hp <= 0) return "win";
  /* ennemi : plusieurs tours s'il t'a étourdi */
  enemyTurn(f, u, P, logs);
  if (f.enemy.hp <= 0) return "win";
  if (u.hp <= 0) return "down";
  let guardLoop = 0;
  while (sGet(f.p, "stun") && guardLoop < 2) {
    logs.push("💫 Tu es étourdi et perds ton tour !");
    delete f.p.stun;
    guardLoop++;
    enemyTurn(f, u, P, logs);
    if (f.enemy.hp <= 0) return "win";
    if (u.hp <= 0) return "down";
  }
  /* fin de tour */
  tickDown(f.p);
  for (const k of Object.keys(f.cd)) if (f.cd[k] > 0) f.cd[k]--;
  u.mp = Math.min(P.maxMp, u.mp + Math.ceil(P.maxMp * 0.03));
  f.turn++;
  return null;
}

/* ─────────────────────────── 18. DÉROULEMENT DES COMBATS ─────────────────────────── */
function zoneTier(zoneId) {
  const v = VILLAGE[zoneId];
  return clamp(v ? v.idx : 0, 0, 6);
}
function rollGear(u, tier) {
  tier = clamp(tier, 0, 6);
  const r = Math.random();
  if (r < 0.4) {
    const cls = chance(85) ? u.cls : pick(CLASS_KEYS);
    return `w_${cls}_${tier + 1}`;
  }
  return r < 0.72 ? `a_${tier + 1}` : `b_${tier + 1}`;
}
function rollDrops(u, e, P, mult = 1) {
  const got = {};
  const luck = 1 + (P.s.per || 0) / 250;
  for (const [id, ch, mn, mx] of e.drops) {
    if (!ITEMS[id]) continue;
    if (chance(Math.min(100, ch * luck * mult))) got[id] = (got[id] || 0) + rand(mn, mx);
  }
  const tier = zoneTier(e.zone || u.loc);
  if (e.boss && chance(70)) { const g = rollGear(u, tier); got[g] = (got[g] || 0) + 1; }
  else if (e.elite && chance(35)) { const g = rollGear(u, tier); got[g] = (got[g] || 0) + 1; }
  else if (!e.boss && !e.elite && !e.bandit && chance(2.5)) { const g = rollGear(u, tier); got[g] = (got[g] || 0) + 1; }
  return got;
}
function dropText(got) {
  return Object.entries(got).map(([id, n]) => `${itemLabel(id)} ×${n}`).join(", ");
}

async function startFight(env, u, enemy, ctx, intro) {
  const f = createFight(env, u, enemy, ctx);
  f.usersData = env.usersData;
  regen(u, true);
  await saveUser(env.usersData, env.uid, u);
  f.acts = fightActions(f, u);
  const text = (intro ? intro + "\n\n" : "") + fightCard(f, u, []) + "\n" + actionMenu(f.acts);
  await env.say(text, { type: "fight", author: env.uid });
}
async function sendFightState(env, f, u, logs, extra) {
  f.acts = fightActions(f, u);
  armIdle(f, env.usersData);
  await env.say(fightCard(f, u, logs, extra) + "\n" + actionMenu(f.acts), { type: "fight", author: env.uid });
}
const ACT_ALIAS = { a: "atk", atk: "atk", attaque: "atk", attaquer: "atk", g: "guard", garde: "guard", def: "guard", fuir: "flee", f: "flee", fuite: "flee", potion: "potion_hp", pot: "potion_hp", soin: "potion_hp", mana: "potion_mp", sos: "sos", aide: "sos" };

async function fightReply(env, body) {
  return withLock(env.uid, async () => {
    const f = FIGHTS.get(env.uid);
    if (!f || f.state === "over") return env.say("⚔️ Aucun combat en cours. Lance une aventure avec `quete aventure`.");
    if (f.state === "down") return env.say("💀 Tu es à terre ! Il faut que quelqu'un vienne te sauver...");
    const u = normalizeUser(await loadUser(env.usersData, env.uid));
    const P = regen(u, true);
    f.acts = fightActions(f, u);
    const txt = norm(body);
    let act = null;
    if (/^\d+$/.test(txt)) act = f.acts[parseInt(txt, 10) - 1];
    else if (ACT_ALIAS[txt]) act = f.acts.find((a) => a.k === ACT_ALIAS[txt]);
    else act = f.acts.find((a) => a.k === "skill" && norm(SKILLS[a.id].name).includes(txt) && txt.length >= 3);
    if (!act) return env.say("❓ Choix invalide. Réponds avec le numéro de l'action.\n" + actionMenu(f.acts));
    if (act.k === "skill") {
      const sk = SKILLS[act.id];
      if ((f.cd[act.id] || 0) > 0) return env.say(`⏳ ${sk.name} est en recharge (${f.cd[act.id]} tour(s)).`);
      if (u.mp < sk.mp) return env.say(`💙 Pas assez de PM pour ${sk.name} (${sk.mp} requis, tu as ${u.mp}).`);
    }
    if (act.k === "sos") return goDown(env, f, u, [], "sos");
    const logs = [];
    const res = processRound(f, u, P, act, logs);
    if (res === "win") return winFight(env, f, u, P, logs);
    if (res === "fled") return endFlee(env, f, u);
    if (res === "down") {
      if (invCount(u, "phenix") > 0 && f.ctx.type !== "spar") {
        takeItem(u, "phenix", 1);
        u.hp = Math.round(P.maxHp * 0.5);
        logs.push("🪶 La Plume de Phénix s'embrase ! Tu renais avec 50% de tes PV !");
        f.turn++;
        await saveUser(env.usersData, env.uid, u);
        return sendFightState(env, f, u, logs);
      }
      return goDown(env, f, u, logs, "ko");
    }
    await saveUser(env.usersData, env.uid, u);
    return sendFightState(env, f, u, logs);
  });
}

async function endFlee(env, f, u) {
  cleanupFight(f);
  await saveUser(env.usersData, env.uid, u);
  const tail = f.ctx.type === "gate" ? "Le portail se referme derrière toi." : "Tu reprends ton souffle à l'abri.";
  return env.say(sysWin(["💨 Fuite réussie !", tail, `❤️ PV : ${fmt(u.hp)}`]));
}

/* ─────────────────────────── 19. VICTOIRE ─────────────────────────── */
async function winFight(env, f, u, P, logs) {
  const e = f.enemy;
  const ctx = f.ctx;
  cleanupFight(f);
  const out = [];
  out.push(fightCard(f, u, logs));
  out.push("");
  out.push(sysWin([`🏆 ${bold("VICTOIRE")} !`, `${e.emoji} ${e.name} est vaincu.`]));
  if (ctx.type === "spar") {
    const xp = Math.round(e.xp * 0.35);
    u.st.spar++;
    const mine = u.slots.filter((s) => u.skills[s]);
    for (const s of mine) u.skills[s].uses += 1;
    const sx = pick(STAT_KEYS);
    u.sx[sx] += 12;
    out.push(`🥋 Entraînement terminé : +${fmt(xp)} XP, +12 exp ${STAT_INFO[sx].emoji}${STAT_INFO[sx].name}`);
    out.push(...gainXp(u, xp));
    u.hp = Math.max(1, u.hp);
    out.push(...statTrain(u));
    await saveUser(env.usersData, env.uid, u);
    return env.say(out.join("\n"));
  }
  const xpMul = ctx.xpMul || 1;
  const xp = Math.round(e.xp * xpMul * (1 + P.xpB / 100));
  const gold = Math.round(e.gold * xpMul * (1 + P.goldB / 100));
  addGold(u, gold);
  if (f.stolen > 0) {
    u.gold += f.stolen;
    out.push(`🪙 Tu récupères ${fmt(f.stolen)} or volé !`);
  }
  out.push(`✨ +${fmt(xp)} XP   💰 +${fmt(gold)} or`);
  const drops = rollDrops(u, e, P, ctx.dropMul || 1);
  for (const [id, n] of Object.entries(drops)) addItem(u, id, n);
  if (Object.keys(drops).length) out.push(`🎁 Butin : ${dropText(drops)}`);
  out.push(...gainXp(u, xp));
  /* progression */
  u.st.kills[e.id] = (u.st.kills[e.id] || 0) + 1;
  u.st.totalKills++;
  const zone = e.zone || ctx.zone || u.loc;
  if (e.boss) {
    u.st.bosses[e.id] = (u.st.bosses[e.id] || 0) + 1;
    u.zk[zone] = Math.max(0, (u.zk[zone] || 0) - 10);
    emit(u, "boss", e.id);
    if (e.id === "roi_ombres") {
      if (!u.titles.includes("monarque")) u.titles.push("monarque");
    }
  } else if (!e.bandit) {
    u.zk[zone] = (u.zk[zone] || 0) + 1;
    emit(u, "kill", e.id);
  }
  /* extraction d'ombre */
  if (u.flags.shadow) {
    const ch = e.boss ? 45 + P.s.int * 0.3 : e.elite ? 20 + P.s.int * 0.2 : 4 + P.s.int * 0.05;
    if (chance(clamp(ch, 0, 80))) {
      const r = pushShadow(u, e);
      if (r.ok) {
        out.push(`\n🌑 ${bold("EXTRACTION D'OMBRE")}`);
        out.push(`« ${bold("ARISE")} ! » — ${r.sh.emoji} ${r.sh.name} rejoint ton armée (puissance ${fmt(r.sh.pow)})${r.replaced ? " en remplaçant une ombre plus faible" : ""}.`);
      }
    } else if (e.boss || e.elite) out.push("🌑 L'extraction d'ombre a échoué... l'âme s'est dissipée.");
  }
  /* file d'ennemis (camp de bandits, portail) */
  if (ctx.queue && ctx.idx + 1 < ctx.queue.length) {
    ctx.idx++;
    out.push(...checkTitles(u));
    await saveUser(env.usersData, env.uid, u);
    const cont = [`\n${section("Suite")}`, `Prochain : ${ctx.type === "gate" ? `salle ${ctx.idx + 1}/${ctx.queue.length}` : `adversaire ${ctx.idx + 1}/${ctx.queue.length}`}`, `1️⃣ ⚔️ Continuer`];
    if (!ctx.red) cont.push("2️⃣ 🚪 Quitter (tu gardes ton butin)");
    else cont.push("🔴 PORTAIL ROUGE : impossible de sortir !");
    cont.push(`❤️ PV ${fmt(u.hp)}/${fmt(P.maxHp)} — pense à te soigner (quete utiliser)`);
    out.push(cont.join("\n"));
    return env.say(out.join("\n"), { type: "cont", author: env.uid, ctx });
  }
  out.push(...(await finishRun(u, ctx, P)));
  out.push(...checkTitles(u));
  await saveUser(env.usersData, env.uid, u);
  return env.say(out.join("\n"));
}
/* Fin d'un camp de bandits / d'un portail */
async function finishRun(u, ctx, P) {
  const out = [];
  if (ctx.type === "bandit") {
    u.st.bandits++;
    emit(u, "bandit", null);
    const bounty = Math.round(ctx.bounty * (1 + P.goldB / 100));
    addGold(u, bounty);
    out.push(`\n🏴‍☠️ ${bold("CAMP DÉMANTELÉ")} — Prime de ${fmt(bounty)} or !`);
  } else if (ctx.type === "gate") {
    u.st.gates++;
    emit(u, "gate", null);
    const g = Math.round(ctx.bounty * (1 + P.goldB / 100));
    addGold(u, g);
    const bonusXp = Math.round(ctx.bonusXp * (1 + P.xpB / 100));
    out.push(`\n🌀 ${bold("PORTAIL CLAIR")} ${ctx.red ? "(ROUGE) " : ""}— Bonus : 💰 ${fmt(g)} or, ✨ ${fmt(bonusXp)} XP`);
    out.push(...gainXp(u, bonusXp));
    if (chance(ctx.red ? 80 : 35)) {
      const id = rollGear(u, ctx.tier + (ctx.red ? 1 : 0));
      addItem(u, id, 1);
      out.push(`🎁 Coffre du portail : ${itemLabel(id)}`);
    }
    if (ctx.red && chance(50)) {
      addItem(u, "shadow_essence", 1);
      out.push(`🎁 ${itemLabel("shadow_essence")} ×1`);
    }
  }
  return out;
}

/* ─────────────────────────── 20. À TERRE : ALERTE & SAUVETAGE ─────────────────────────── */
async function goDown(env, f, u, logs, kind) {
  const e = f.enemy;
  const P = derive(u);
  if (f.ctx.type === "spar") {
    cleanupFight(f);
    u.hp = 1;
    await saveUser(env.usersData, env.uid, u);
    return env.say(`${fightCard(f, u, logs)}\n\n${sysWin(["🥋 Le maître d'armes arrête le combat.", "Tu t'entraîneras mieux la prochaine fois."])}`);
  }
  if (f.timer) clearTimeout(f.timer);
  f.state = "down";
  f.rescue = { until: now() + RESCUE_WINDOW_MS, kind };
  await saveUser(env.usersData, env.uid, u);
  const ko = kind === "ko";
  const secs = Math.round(RESCUE_WINDOW_MS / 1000);
  const alert = [
    "🚨🚨🚨 " + bold("ALERTE SAUVETAGE") + " 🚨🚨🚨",
    ko ? `💀 ${bold(u.name)} est tombé au combat !` : `📢 ${bold(u.name)} appelle à l'aide !`,
    `${e.emoji} ${e.name} (Niv.${e.lvl}${e.tag ? " " + e.tag : ""}) — ❤️ ${pct(e.hp, e.maxHp)}% restant`,
    `${line("❤️", u.hp, P.maxHp, "hp", 8)}`,
    `⏳ Il reste ${secs} secondes ${ko ? "avant la défaite" : "avant que le combat reprenne seul"}...`,
    "",
    "👥 Un autre joueur du groupe peut intervenir :",
    "↩️ RÉPONDS à ce message avec :",
    "1️⃣ ⚔️ Combattre l'ennemi",
    "2️⃣ 🏃 Emporter le blessé à l'abri (fuite)",
    "ou tape : `quete sauver` / `quete sauver fuite`",
  ].join("\n");
  const head1 = fightCard(f, u, logs);
  await env.say(head1);
  await env.post(alert, { type: "rescue", target: env.uid });
  f.rescueTimer = setTimeout(() => rescueExpire(f), RESCUE_WINDOW_MS + 500);
}
async function rescueExpire(f) {
  await withLock(f.uid, async () => {
    if (FIGHTS.get(f.uid) !== f || f.state !== "down") return;
    const env = timerEnv(f.threadID, f.usersData, f.uid);
    const u = normalizeUser(await loadUser(f.usersData, f.uid));
    if (f.rescue.kind === "sos") {
      f.state = "active";
      f.rescue = null;
      const P = regen(u, true);
      const logs = ["📢 Personne n'est venu... le combat reprend !"];
      enemyTurn(f, u, P, logs);
      if (u.hp <= 0) return goDown(env, f, u, logs, "ko");
      await saveUser(f.usersData, f.uid, u);
      return sendFightState(env, f, u, logs);
    }
    return resolveDefeat(env, f, u);
  });
}
async function resolveDefeat(env, f, u) {
  const ctx = f.ctx;
  const e = f.enemy;
  cleanupFight(f);
  const lostGold = Math.floor(u.gold * (e.bandit ? 0.25 : 0.15));
  const lostXp = Math.floor(u.xp * 0.1);
  u.gold -= lostGold;
  u.xp -= lostXp;
  u.hp = 1;
  u.energy = Math.max(0, u.energy - 15);
  u.st.deaths++;
  const msgs = checkTitles(u);
  await saveUser(env.usersData, env.uid, u);
  return env.say([
    head("💀", "DÉFAITE"),
    `${e.emoji} ${e.name} t'a vaincu${ctx.type === "gate" ? " dans le portail" : ""}...`,
    "",
    sysWin(["Tu as perdu connaissance. Des passants t'ont ramené en lieu sûr.", `💰 -${fmt(lostGold)} or   ✨ -${fmt(lostXp)} XP   ⚡ -15 énergie`, "❤️ PV : 1 — repose-toi (quete repos) avant de repartir !", "« Le Système t'accorde une seconde chance, Joueur. »"]),
    ...msgs,
  ].join("\n"));
}

/* Simulation d'un duel pour le sauveteur */
function simulateDuel(ru, Pr, enemy) {
  let hp = ru.hp, mp = ru.mp, eh = enemy.hp, dealt = 0;
  const startHp = hp;
  for (let r = 1; r <= 14; r++) {
    let best = null;
    if (r % 2 === 1) {
      for (const id of ru.slots) {
        const sk = SKILLS[id];
        if (!sk || sk.mult <= 0 || sk.mp > mp) continue;
        const val = sk.mult * (sk.hits || 1);
        if (!best || val > best.mult * (best.hits || 1)) best = sk;
      }
    }
    const sk = best || { mult: 1, type: ru.cls === "mage" ? "magic" : "phys" };
    if (best) mp -= best.mp;
    const base = sk.type === "magic" ? Pr.mag : Pr.atk;
    const hits = sk.hits || 1;
    let d = 0;
    for (let i = 0; i < hits; i++) {
      let raw = base * (sk.id ? skillMult(ru, sk) : 1) * rf(0.92, 1.08) * 1.15;
      if (chance(Pr.crit)) raw *= Pr.critDmg;
      d += hitDmg(raw, enemy.def, enemy.lvl, sk.pierce || 0);
    }
    for (const s of ru.shadows) d += hitDmg(s.pow * rf(0.85, 1.1), enemy.def, s.lvl);
    eh -= d;
    dealt += d;
    if (eh <= 0) return { win: true, dealt: enemy.hp, lost: startHp - hp, hp };
    if (!chance(Pr.dodge)) {
      let raw = enemy.atk * 1.1 * rf(0.9, 1.1);
      hp -= hitDmg(raw, Pr.def, enemy.lvl);
    }
    if (hp <= Pr.maxHp * 0.15) return { win: false, dealt, lost: startHp - hp, hp: Math.max(1, hp) };
  }
  return { win: false, dealt, lost: startHp - hp, hp: Math.max(1, hp) };
}

/* Point d'entrée d'un sauvetage */
async function rescueFlow(env, mode, targetUid) {
  let f = null;
  if (targetUid) f = FIGHTS.get(String(targetUid));
  else {
    const cands = [...FIGHTS.values()].filter((x) => x.state === "down" && x.threadID === env.threadID && x.uid !== env.uid);
    f = cands[0] || null;
  }
  if (!f || f.state !== "down") return env.say("🤷 Personne n'a besoin d'être sauvé ici pour le moment.");
  if (f.uid === env.uid) return env.say("🙃 Tu ne peux pas te sauver toi-même ! Attends qu'un autre joueur arrive.");
  if (FIGHTS.has(env.uid)) return env.say("⚔️ Tu es déjà en plein combat !");
  return withLock([env.uid, f.uid], async () => {
    if (FIGHTS.get(f.uid) !== f || f.state !== "down") return env.say("⌛ Trop tard... le combat est terminé.");
    let ru = await loadUser(env.usersData, env.uid);
    if (!ru) return env.say("📜 Tu n'es pas encore un Joueur ! Tape `quete` pour commencer.");
    ru = normalizeUser(ru);
    const Pr = regen(ru, false);
    const tu = normalizeUser(await loadUser(env.usersData, f.uid));
    const Pt = derive(tu);
    const e = f.enemy;
    if (ru.hp < Pr.maxHp * 0.3) return env.say(`🩹 Tu es trop blessé pour intervenir (PV ${fmt(ru.hp)}/${fmt(Pr.maxHp)}). Soigne-toi d'abord !`);
    if (!spendEnergy(ru, 8)) return env.say("⚡ Il te faut 8 énergie pour intervenir !");
    const ko = f.rescue.kind === "ko";
    let result;
    if (mode === "fuite") {
      const ch = clamp(55 + (Pr.spd - e.spd) * 0.35, 20, 90);
      if (chance(ch)) {
        result = { ok: true, mode: "fuite" };
      } else {
        const dmg = hitDmg(e.atk * 1.2, Pr.def, e.lvl);
        ru.hp = Math.max(1, ru.hp - dmg);
        await saveUser(env.usersData, env.uid, ru);
        return env.say(`${sysWin(["🏃 Tentative de fuite ratée !", `${e.emoji} ${e.name} te frappe : -${fmt(dmg)} PV`, `⏳ ${tu.name} est toujours à terre — quelqu'un d'autre peut essayer !`])}`);
      }
    } else {
      const sim = simulateDuel(ru, Pr, e);
      ru.hp = sim.hp;
      if (sim.win) result = { ok: true, mode: "combat", sim };
      else {
        e.hp = Math.max(1, e.hp - sim.dealt);
        await saveUser(env.usersData, env.uid, ru);
        return env.say(sysWin([`⚔️ ${bold(ru.name)} se jette dans la mêlée mais ne fait pas le poids...`, `💥 Il inflige ${fmt(sim.dealt)} dégâts à ${e.name} puis doit battre en retraite.`, `❤️ ${e.name} : ${pct(e.hp, e.maxHp)}% restant`, `⏳ ${tu.name} est toujours à terre — un autre renfort ?`]));
      }
    }
    /* succès */
    cleanupFight(f);
    const lines = [head("🦸", "SAUVETAGE RÉUSSI")];
    tu.st.rescued++;
    ru.st.rescues++;
    emit(ru, "rescue", null);
    if (result.mode === "combat") {
      const xpR = Math.round(e.xp * 0.7 * (1 + Pr.xpB / 100));
      const gold = Math.round(e.gold * 0.5);
      const xpT = Math.round(e.xp * 0.4);
      addGold(ru, gold);
      addGold(tu, Math.round(e.gold * 0.4));
      tu.hp = Math.max(tu.hp, Math.round(Pt.maxHp * (ko ? 0.3 : 0.2)));
      lines.push(`⚔️ ${bold(ru.name)} intervient et terrasse ${e.emoji} ${e.name} !`);
      lines.push(`💚 ${bold(tu.name)} est sauvé (PV ${fmt(tu.hp)}/${fmt(Pt.maxHp)}).`);
      const drops = rollDrops(ru, e, Pr, 0.8);
      for (const [id, n] of Object.entries(drops)) addItem(ru, id, n);
      lines.push(`\n🦸 Sauveteur : ✨ +${fmt(xpR)} XP, 💰 +${fmt(gold)} or${Object.keys(drops).length ? ", 🎁 " + dropText(drops) : ""}`);
      lines.push(`🙏 Sauvé : ✨ +${fmt(xpT)} XP`);
      lines.push(...gainXp(ru, xpR).map((m) => `[${ru.name}] ${m}`));
      lines.push(...gainXp(tu, xpT).map((m) => `[${tu.name}] ${m}`));
      ru.st.kills[e.id] = (ru.st.kills[e.id] || 0) + 1;
      ru.st.totalKills++;
    } else {
      tu.hp = Math.max(tu.hp, Math.round(Pt.maxHp * 0.15));
      addGold(ru, Math.round(e.gold * 0.2));
      const xpR = Math.round(e.xp * 0.25);
      lines.push(`🏃 ${bold(ru.name)} charge ${bold(tu.name)} sur son dos et s'enfuit sous les attaques !`);
      lines.push(`💚 ${tu.name} survit (PV ${fmt(tu.hp)}/${fmt(Pt.maxHp)}).`);
      lines.push(`🦸 Sauveteur : ✨ +${fmt(xpR)} XP`);
      lines.push(...gainXp(ru, xpR));
    }
    lines.push("🌟 +1 point de Réputation Héroïque pour " + ru.name + " !");
    lines.push(...checkTitles(ru), ...checkTitles(tu));
    await saveUser(env.usersData, env.uid, ru);
    await saveUser(env.usersData, f.uid, tu);
    return env.say(lines.join("\n"));
  });
}

module.exports = {
  FIGHTS,
  makeEnemy,
  mitig,
  hitDmg,
  sGet,
  sSet,
  statusLine,
  tickDown,
  createFight,
  armIdle,
  cleanupFight,
  fightActions,
  bestPotion,
  fightCard,
  actionMenu,
  playerStrike,
  applyPlayerFx,
  shadowsAttack,
  tickDots,
  enemyTurn,
  processRound,
  zoneTier,
  rollGear,
  rollDrops,
  dropText,
  startFight,
  sendFightState,
  ACT_ALIAS,
  fightReply,
  endFlee,
  winFight,
  finishRun,
  goDown,
  rescueExpire,
  resolveDefeat,
  simulateDuel,
  rescueFlow,
};
