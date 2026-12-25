"use strict";

/* Quête — module « commands » (voir quete.js) */

const { MAX_LEVEL, rand, rf, chance, pick, clamp, fmt, todayStr, norm, shuffle, weighted, bold, withLock, numE, head, section, sysWin, bar, line } = require("./core");
const { CLASSES, CLASS_KEYS, STAT_INFO, STAT_KEYS, parseStat, rankOf, xpNeed, RARITY, ITEMS, ACC_LIST, SKILLS, MON_LIST, MONSTERS, BANDIT_TYPES, VILLAGES, VILLAGE, NPC_LIST, NPCS, QUESTS, TITLES, RIDDLES } = require("./data");
const { loadUser, saveUser, newUser, normalizeUser, derive, maxEnergy, maxSlots, shadowCap, regen, spendEnergy, invCount, addItem, takeItem, invList, itemLabel, statsText, findItem, sellPrice, addGold, learnSkill, skillLevel, gainXp, checkTitles, questProgress, questDone, objectiveText, emit, availableQuests, rewardText, grantReward, relLevel, bestDiscount, statNeed, statTrain } = require("./player");
const { FIGHTS, makeEnemy, rollGear, startFight } = require("./combat");


/* ─────────────────────────── 21. COMMANDES : GÉNÉRAL ─────────────────────────── */
function helpText() {
  return [
    head("⚔️", "QUÊTE — AVENTURES"),
    sysWin(["Le Système t'a choisi, Joueur.", "Monte en niveau, explore, combats."]),
    "",
    section("Aventure"),
    "🧭 aventure — explorer (événements, combats, trésors)",
    "🐺 chasser — traquer des monstres de la zone",
    "🏴‍☠️ bandits — démanteler un camp de bandits",
    "🌀 portail — franchir un portail (donjon)",
    "👑 boss — affronter le boss de la région",
    section("Village & missions"),
    "🏘️ village — lieux et personnages",
    "💬 parler <n> — rencontrer / discuter avec un PNJ",
    "📜 missions — voir/accepter (`accepter <n>`) / `rendre` / `abandonner <n>`",
    "🗺️ carte — villages • `voyager <n>` pour s'y rendre",
    section("Progression"),
    "🏋️ entrainer [pompes|abdos|squats|course|meditation|tir|combat]",
    "📅 quotidien — quête quotidienne du Système",
    "👤 profil • 📊 `stat <force|agi|vit|int|per> <n>`",
    "✨ pouvoirs • `apprendre <n>` • `slot <pouvoir> <emplacement>`",
    "🏷️ titres • `titre <n>`",
    section("Équipement & économie"),
    "🎒 sac • `utiliser <n>` • `equiper <n>` • `retirer <slot>`",
    "🛒 boutique • `acheter <n> [qté]` • `vendre <n|tout> [qté]`",
    "🔨 forger [arme|armure|bottes] — amélioration +1 à +10",
    "🛏️ repos — auberge (soigne PV/PM)",
    section("Social & ombres"),
    "🦸 sauver [fuite] [@joueur] — sauver un joueur à terre",
    "🌑 ombres — ton armée d'ombres",
    "🏆 classement • ♻️ `reset`",
    "",
    "💡 Dans un combat, réponds au message avec le numéro de l'action.",
  ].join("\n");
}

function classIntro() {
  const lines = [head("🌌", "ÉVEIL DU JOUEUR"), sysWin(["Vous avez été choisi comme Joueur.", "Un monde de monstres, de villages et de portails vous attend.", "Choisissez votre voie :"]), ""];
  CLASS_KEYS.forEach((k, i) => {
    const c = CLASSES[k];
    lines.push(`${numE(i + 1)} ${c.emoji} ${bold(c.name)} — ${c.desc}`);
  });
  lines.push("", "↩️ Réponds à ce message avec le numéro de ta classe.");
  return lines.join("\n");
}
async function createPlayer(env, body) {
  const t = norm(body);
  let key = null;
  if (/^\d+$/.test(t)) key = CLASS_KEYS[parseInt(t, 10) - 1];
  else key = CLASS_KEYS.find((k) => norm(CLASSES[k].name) === t || k === t);
  if (!key) return env.say("❓ Choix invalide. Réponds avec un numéro entre 1 et 4.", { type: "class", author: env.uid });
  const existing = await loadUser(env.usersData, env.uid);
  if (existing) return env.say("Tu es déjà un Joueur ! Tape `quete profil`.");
  let name = "Joueur";
  try { name = (await env.usersData.getName(env.uid)) || "Joueur"; } catch (e) { /* ignore */ }
  const u = newUser(name, key);
  await saveUser(env.usersData, env.uid, u);
  const c = CLASSES[key];
  return env.say([
    head("🎉", "BIENVENUE, JOUEUR"),
    sysWin([`Classe : ${c.emoji} ${c.name}`, "Arme de départ équipée.", "🧪 3 potions de soin offertes."]),
    "",
    "📍 Tu te tiens à l'entrée du village d'Aubépine.",
    "👉 Premiers pas :",
    "1️⃣ `quete village` puis `quete parler 1` (rencontre le Capitaine Roland)",
    "2️⃣ `quete missions` → `quete accepter 1`",
    "3️⃣ `quete chasser` pour livrer ton premier combat",
    "📅 N'oublie pas `quete quotidien` !",
  ].join("\n"));
}

function profileText(u) {
  const P = derive(u);
  const r = rankOf(u.level);
  const need = u.level >= MAX_LEVEL ? 1 : xpNeed(u.level);
  const v = VILLAGE[u.loc];
  const t = TITLES[u.title];
  const out = [
    head("🧑", "PROFIL DU JOUEUR"),
    `${CLASSES[u.cls].emoji} ${bold(u.name)} — ${CLASSES[u.cls].name}`,
    `${r.e} Rang ${r.id} • Niv. ${u.level}${t && u.title !== "novice" ? ` • 🏷️ ${t.name}` : ""}`,
    line("❤️", u.hp, P.maxHp, "hp", 10),
    line("💙", u.mp, P.maxMp, "mp", 8),
    line("✨", u.level >= MAX_LEVEL ? 1 : u.xp, need, "xp", 8),
    line("⚡", u.energy, maxEnergy(u), "en", 8),
    `💰 Or : ${fmt(u.gold)}   📍 ${v.emoji} ${v.name}`,
    section("Statistiques"),
  ];
  for (const k of STAT_KEYS) {
    const bonus = Math.round((P.s[k] - u.stats[k]) * 10) / 10;
    out.push(`${STAT_INFO[k].emoji} ${STAT_INFO[k].name} : ${u.stats[k]}${bonus ? ` (+${bonus})` : ""}`);
  }
  if (u.points > 0) out.push(`🔸 Points libres : ${u.points} → \`quete stat force 3\``);
  out.push(section("Combat"));
  out.push(`⚔️ ATQ ${Math.round(P.atk)} • 🔮 MAG ${Math.round(P.mag)} • 🛡️ DÉF ${Math.round(P.def)}`);
  out.push(`🎯 Crit ${Math.round(P.crit)}% • 💨 Esq ${Math.round(P.dodge)}%`);
  out.push(section("Équipement"));
  const slots = [["weapon", "🗡️ Arme"], ["armor", "🥋 Armure"], ["boots", "👢 Bottes"], ["acc", "💍 Bijou"]];
  for (const [s, lab] of slots) {
    const it = u.eq[s] && ITEMS[u.eq[s]];
    out.push(`${lab} : ${it ? `${it.emoji} ${it.name}${u.enh[s] ? ` +${u.enh[s]}` : ""}` : "—"}`);
  }
  out.push(`👥 Ombres : ${u.shadows.length}/${shadowCap(u)}${u.flags.shadow ? "" : " (verrouillé)"}`);
  out.push(`📈 Combats gagnés : ${u.st.totalKills} • 💀 Défaites : ${u.st.deaths} • 🦸 Sauvetages : ${u.st.rescues}`);
  return out.join("\n");
}

/* Allocation de points */
async function cmdStat(env, u, args) {
  if (!args.length) return env.say(`🔸 Points libres : ${u.points}\nUtilise : \`quete stat <force|agi|vit|int|per> <nombre>\``);
  const k = parseStat(args[0]);
  if (!k) return env.say("❓ Stat inconnue. Choisis : force, agilité, vitalité, intelligence, perception.");
  let n = args[1] === "tout" || args[1] === "max" ? u.points : parseInt(args[1] || "1", 10);
  if (!n || n < 1) n = 1;
  if (u.points < n) return env.say(`🔸 Tu n'as que ${u.points} point(s) libre(s).`);
  u.points -= n;
  u.stats[k] += n;
  await saveUser(env.usersData, env.uid, u);
  return env.say(sysWin([`${STAT_INFO[k].emoji} ${STAT_INFO[k].name} +${n} → ${u.stats[k]}`, `Points restants : ${u.points}`]));
}

/* ─────────────────────────── 22. VILLAGE, PNJ, CARTE ─────────────────────────── */
function npcVisible(u, npc) {
  return !npc.minLvl || u.level >= npc.minLvl || u.met.includes(npc.id);
}
function villageNpcs(u, vid) {
  return NPC_LIST.filter((n) => n.village === vid);
}
function cmdVillage(u) {
  const v = VILLAGE[u.loc];
  const out = [head(v.emoji, `Village de ${v.name}`), `📖 ${v.desc}`, `🌍 Zone : ${v.zone} (Niv. ${v.minLvl}+)`, section("Personnages")];
  villageNpcs(u, v.id).forEach((n, i) => {
    if (!npcVisible(u, n)) { out.push(`${numE(i + 1)} 🔒 ??? (niveau ${n.minLvl} requis)`); return; }
    const met = u.met.includes(n.id);
    const rl = relLevel(u, n.id);
    out.push(`${numE(i + 1)} ${met ? `${n.emoji} ${n.name} — ${rl.e} ${rl.n}` : "❓ Inconnu à rencontrer"}`);
  });
  out.push(section("Services"));
  out.push(`🛏️ Auberge : \`quete repos\` (${fmt(innPrice(u))} or)`);
  out.push("🛒 Boutique : `quete boutique`   🔨 Forge : `quete forger`");
  out.push(`👑 Boss : ${MONSTERS[v.boss].emoji} ${MONSTERS[v.boss].name} — zone ${u.zk[v.id] || 0}/10 monstres vaincus`);
  out.push("", "💬 `quete parler <n>` pour discuter.");
  return out.join("\n");
}
async function cmdTalk(env, u, args) {
  const n = parseInt(args[0], 10);
  const list = villageNpcs(u, u.loc);
  if (!n || !list[n - 1]) return env.say("💬 Choisis un numéro : `quete parler <n>` (voir `quete village`).");
  const npc = list[n - 1];
  if (!npcVisible(u, npc)) return env.say(`🔒 Cette personne ne se montre qu'aux Joueurs de niveau ${npc.minLvl}+.`);
  const out = [];
  const first = !u.met.includes(npc.id);
  if (first) {
    u.met.push(npc.id);
    u.rel[npc.id] = 5;
    const xp = 20 + u.level * 3;
    out.push(head(npc.emoji, "NOUVELLE RENCONTRE"));
    out.push(`${bold(npc.name)} — ${{ maitre: "Maître d'armes", aubergiste: "Aubergiste", marchand: "Marchand", forgeron: "Forgeron", garde: "Garde", mystique: "Mystique" }[npc.role]}`);
    out.push("", npc.intro, "");
    out.push(`✨ +${xp} XP de découverte`);
    out.push(...gainXp(u, xp));
  } else {
    const rl = relLevel(u, npc.id);
    out.push(head(npc.emoji, npc.name));
    out.push(`${rl.e} Relation : ${rl.n} (${u.rel[npc.id] || 0})`);
    out.push("", pick(npc.lines));
    if (u.talked[npc.id] !== todayStr()) {
      u.talked[npc.id] = todayStr();
      u.rel[npc.id] = (u.rel[npc.id] || 0) + 3;
      out.push("", "💞 +3 relation (première discussion du jour)");
    }
  }
  emit(u, "talk", npc.id);
  /* livraison : quêtes dont l'objectif est de parler à ce PNJ */
  const avail = availableQuests(u, u.loc).filter((x) => x.npc.id === npc.id);
  if (avail.length) out.push("", `📜 Mission disponible : ${bold(avail[0].q.title)}`, `   ${avail[0].q.text}`, "   👉 `quete missions` puis `quete accepter <n>`");
  else {
    const nextQ = npc.quests.map((id) => QUESTS[id]).find((q) => !u.quests.done.includes(q.id) && !u.quests.active.includes(q.id));
    if (nextQ && u.level < nextQ.lvl) out.push("", `📜 Ce personnage aura une mission pour toi au niveau ${nextQ.lvl}.`);
  }
  if (npc.role === "marchand" || npc.role === "forgeron") out.push("", "🛒 `quete boutique` pour voir les articles.");
  if (npc.teach) out.push("", "✨ Ce maître enseigne des pouvoirs : `quete apprendre`.");
  await saveUser(env.usersData, env.uid, u);
  return env.say(out.join("\n"));
}

/* ─────────────────────────── 23. MISSIONS ─────────────────────────── */
function cmdQuests(u) {
  const out = [head("📜", "MISSIONS")];
  out.push(section(`En cours (${u.quests.active.length}/5)`));
  if (!u.quests.active.length) out.push("— aucune —");
  u.quests.active.forEach((qid, i) => {
    const q = QUESTS[qid];
    const cur = questProgress(u, q);
    const done = cur >= q.obj.n;
    const npc = NPCS[q.npc];
    out.push(`${numE(i + 1)} ${done ? "✅" : "🔸"} ${bold(q.title)} (${VILLAGE[npc.village].name})`);
    out.push(`   ${objectiveText(q)} — ${cur}/${q.obj.n} ${bar(cur, q.obj.n, 6, "xp")}`);
    out.push(`   🎁 ${rewardText(q.rew)}`);
  });
  const av = availableQuests(u, u.loc);
  out.push(section("Disponibles ici"));
  if (!av.length) out.push("— aucune (rencontre les PNJ : `quete village`) —");
  av.forEach(({ q, npc }, i) => {
    out.push(`${numE(i + 1)} ${npc.emoji} ${bold(q.title)} (${npc.name})`);
    out.push(`   ${objectiveText(q)}`);
    out.push(`   🎁 ${rewardText(q.rew)}`);
  });
  out.push("", "👉 `quete accepter <n>` • `quete rendre` • `quete abandonner <n>`");
  return out.join("\n");
}
async function cmdAccept(env, u, args) {
  const av = availableQuests(u, u.loc);
  const n = parseInt(args[0] || "1", 10);
  const it = av[n - 1];
  if (!it) return env.say("❓ Aucune mission avec ce numéro. Tape `quete missions`.");
  if (u.quests.active.length >= 5) return env.say("🎒 Tu as déjà 5 missions en cours. Termine-en une ou abandonne-en une.");
  u.quests.active.push(it.q.id);
  u.quests.qp[it.q.id] = 0;
  await saveUser(env.usersData, env.uid, u);
  return env.say([sysWin([`📜 Mission acceptée : ${it.q.title}`]), `${it.npc.emoji} ${it.npc.name} : ${it.q.text}`, "", `🎯 ${objectiveText(it.q)}`, `🎁 ${rewardText(it.q.rew)}`].join("\n"));
}
async function cmdTurnIn(env, u, args) {
  const idxs = args[0] ? [parseInt(args[0], 10) - 1] : u.quests.active.map((_, i) => i);
  const out = [];
  const finished = [];
  for (const i of idxs) {
    const qid = u.quests.active[i];
    const q = qid && QUESTS[qid];
    if (!q) continue;
    const npc = NPCS[q.npc];
    if (npc.village !== u.loc) { if (args[0]) out.push(`📍 « ${q.title} » doit être rendue à ${VILLAGE[npc.village].name}.`); continue; }
    if (!questDone(u, q)) { if (args[0]) out.push(`⏳ « ${q.title} » n'est pas terminée (${questProgress(u, q)}/${q.obj.n}).`); continue; }
    if (q.obj.type === "collect") takeItem(u, q.obj.target, q.obj.n);
    finished.push(qid);
    out.push(head(npc.emoji, "MISSION ACCOMPLIE"), `${bold(q.title)}`, `${npc.emoji} ${npc.name} : ${q.done}`, `🎁 ${rewardText(q.rew)}`);
    out.push(...grantReward(u, q.rew));
    u.rel[npc.id] = (u.rel[npc.id] || 0) + 10;
    out.push(`💞 +10 relation avec ${npc.name}`);
    u.quests.done.push(qid);
    delete u.quests.qp[qid];
    const nxt = npc.quests[npc.quests.indexOf(qid) + 1];
    if (nxt) out.push(`📜 ${npc.name} a peut-être une autre mission pour toi...`);
  }
  u.quests.active = u.quests.active.filter((id) => !finished.includes(id));
  if (!finished.length && !out.length) return env.say("📜 Aucune mission terminée à rendre ici. (Rends-les dans le village du PNJ concerné.)");
  out.push(...checkTitles(u));
  await saveUser(env.usersData, env.uid, u);
  return env.say(out.join("\n"));
}
async function cmdAbandon(env, u, args) {
  const i = parseInt(args[0], 10) - 1;
  const qid = u.quests.active[i];
  if (!qid) return env.say("❓ Précise le numéro : `quete abandonner <n>`.");
  u.quests.active.splice(i, 1);
  delete u.quests.qp[qid];
  await saveUser(env.usersData, env.uid, u);
  return env.say(`🗑️ Mission « ${QUESTS[qid].title} » abandonnée.`);
}

/* ─────────────────────────── 24. CARTE & VOYAGE ─────────────────────────── */
function cmdMap(u) {
  const out = [head("🗺️", "CARTE DU MONDE")];
  VILLAGES.forEach((v, i) => {
    const here = v.id === u.loc;
    const locked = u.level < v.minLvl;
    const cost = 6 + 3 * Math.abs(v.idx - VILLAGE[u.loc].idx);
    out.push(`${numE(i + 1)} ${v.emoji} ${bold(v.name)} — ${locked ? `🔒 Niv.${v.minLvl}` : `Niv.${v.minLvl}+`}${here ? "  📍 TU ES ICI" : locked ? "" : `  ⚡${cost}`}`);
  });
  out.push("", "👉 `quete voyager <n>` pour t'y rendre.");
  return out.join("\n");
}
async function cmdTravel(env, u, args) {
  const q = norm(args.join(" "));
  let v = /^\d+$/.test(q) ? VILLAGES[parseInt(q, 10) - 1] : VILLAGES.find((x) => norm(x.name).includes(q) && q.length >= 3);
  if (!v) return env.say("❓ Destination inconnue. Tape `quete carte`.");
  if (v.id === u.loc) return env.say("📍 Tu es déjà ici !");
  if (u.level < v.minLvl) return env.say(`🔒 Le Système refuse l'accès : niveau ${v.minLvl} requis pour ${v.name}.`);
  const cost = 6 + 3 * Math.abs(v.idx - VILLAGE[u.loc].idx);
  if (!spendEnergy(u, cost)) return env.say(`⚡ Il te faut ${cost} énergie pour ce voyage (tu en as ${u.energy}).`);
  const from = VILLAGE[u.loc];
  u.loc = v.id;
  const out = [head("🧳", "VOYAGE"), `${from.emoji} ${from.name} ➜ ${v.emoji} ${v.name}  (⚡ -${cost})`, "", `${v.arrive}`, "", `📖 ${v.desc}`, "👉 `quete village` pour découvrir les habitants."];
  if (v.idx > from.idx && !u.met.some((id) => NPCS[id] && NPCS[id].village === v.id)) out.push("🌟 Nouveaux visages à rencontrer dans ce village !");
  emit(u, "travel", v.id);
  if (chance(22)) {
    const pool = MON_LIST.filter((m) => m[3] === v.id);
    const def = MONSTERS[pick(pool)[0]];
    const en = makeEnemy(def, { lvl: Math.max(def.lvl - 1, 1) });
    await saveUser(env.usersData, env.uid, u);
    return startFight(env, u, en, { type: "hunt", zone: v.id }, out.join("\n") + `\n\n⚠️ ${bold("EMBUSCADE")} sur la route ! ${en.emoji} ${en.name} surgit !`);
  }
  await saveUser(env.usersData, env.uid, u);
  return env.say(out.join("\n"));
}

/* ─────────────────────────── 25. ENTRAÎNEMENT & QUOTIDIEN ─────────────────────────── */
const TRAININGS = {
  pompes: { name: "Pompes", emoji: "💪", stat: "str", daily: true, alias: ["pompes", "pompe", "pushups"], txt: "Tu enchaînes les pompes, les bras en feu..." },
  abdos: { name: "Abdominaux", emoji: "🧘", stat: "str", daily: true, alias: ["abdos", "abdo", "abdominaux"], txt: "Ton ventre brûle, mais tu ne lâches rien." },
  squats: { name: "Squats", emoji: "🦵", stat: "vit", daily: true, alias: ["squats", "squat"], txt: "Tes jambes tremblent à chaque descente." },
  course: { name: "Course", emoji: "🏃", stat: "agi", daily: true, alias: ["course", "courir", "run"], txt: "Tu cours à perdre haleine sur les sentiers." },
  meditation: { name: "Méditation", emoji: "🧠", stat: "int", daily: false, alias: ["meditation", "mediter", "medit"], txt: "Tu fermes les yeux. Le Système murmure dans ton esprit." },
  tir: { name: "Tir à la cible", emoji: "🎯", stat: "per", daily: false, alias: ["tir", "cible", "viser"], txt: "Tu ajustes ton souffle et vises le cœur de la cible." },
};
function parseTraining(s) {
  const n = norm(s);
  return Object.keys(TRAININGS).find((k) => TRAININGS[k].alias.includes(n)) || null;
}
function ensureDaily(u) {
  const t = todayStr();
  let penalty = null;
  if (u.daily.date !== t) {
    const had = u.daily.date;
    if (had && !u.daily.claimed) {
      const lost = Math.floor(u.energy * 0.4);
      u.energy -= lost;
      penalty = sysWin(["⚠️ QUÊTE QUOTIDIENNE NON ACCOMPLIE", "Zone de pénalité activée...", `⚡ -${lost} énergie`]);
    }
    u.daily = { date: t, done: { pompes: false, abdos: false, squats: false, course: false }, claimed: false };
  }
  return penalty;
}
function dailyText(u) {
  const d = u.daily;
  const out = [head("📅", "QUÊTE QUOTIDIENNE"), sysWin(["« Entraînement du Joueur »", "Complète tous les exercices pour être récompensé."]), ""];
  for (const k of ["pompes", "abdos", "squats", "course"]) {
    out.push(`${d.done[k] ? "✅" : "⬜"} ${TRAININGS[k].emoji} ${TRAININGS[k].name} (\`quete entrainer ${k}\`)`);
  }
  const n = Object.values(d.done).filter(Boolean).length;
  out.push("", `Progression : ${n}/4 ${bar(n, 4, 4, "xp")}`);
  out.push(d.claimed ? "🎁 Récompense déjà récupérée aujourd'hui." : `🎁 Récompense : +3 points de stats, ✨ ${fmt(100 + u.level * 30)} XP, 💰 ${fmt(50 + u.level * 20)} or`);
  out.push("⚠️ Si tu échoues, une pénalité d'énergie s'appliquera demain.");
  return out.join("\n");
}
async function cmdTrain(env, u, args) {
  if (!args.length) return env.say(`🏋️ Choisis un entraînement :\n${Object.keys(TRAININGS).map((k) => `${TRAININGS[k].emoji} ${k} → ${STAT_INFO[TRAININGS[k].stat].name}`).join("\n")}\n⚔️ combat → duel d'entraînement contre le maître d'armes`);
  if (norm(args[0]) === "combat" || norm(args[0]) === "duel") return cmdSpar(env, u);
  const k = parseTraining(args[0]);
  if (!k) return env.say("❓ Entraînement inconnu. Tape `quete entrainer` pour la liste.");
  const T = TRAININGS[k];
  if (!spendEnergy(u, 5)) return env.say(`⚡ Il te faut 5 énergie pour t'entraîner (tu en as ${u.energy}).`);
  const master = NPC_LIST.find((n) => n.village === u.loc && n.role === "maitre" && u.met.includes(n.id));
  const gain = 20 + Math.floor(u.level / 2) + (master ? 10 : 0);
  u.sx[T.stat] += gain;
  const xp = 10 + u.level * 2;
  u.st.trains++;
  emit(u, "train", null);
  const out = [head(T.emoji, `ENTRAÎNEMENT : ${T.name}`), T.txt, "", `${STAT_INFO[T.stat].emoji} ${STAT_INFO[T.stat].name} +${gain} exp${master ? ` (bonus de ${master.name})` : ""}`, `✨ +${xp} XP   ⚡ -5`];
  out.push(...gainXp(u, xp));
  out.push(...statTrain(u));
  out.push(`${STAT_INFO[T.stat].emoji} Prochaine augmentation : ${bar(u.sx[T.stat], statNeed(u, T.stat), 8, "xp")} ${u.sx[T.stat]}/${statNeed(u, T.stat)}`);
  const pen = ensureDaily(u);
  if (pen) out.unshift(pen);
  if (T.daily && !u.daily.done[k]) {
    u.daily.done[k] = true;
    out.push(`📅 Quotidien : ${T.name} accompli !`);
  }
  if (!u.daily.claimed && Object.values(u.daily.done).every(Boolean)) {
    u.daily.claimed = true;
    u.st.dailies++;
    u.points += 3;
    addGold(u, 50 + u.level * 20);
    out.push("", sysWin(["🎉 QUÊTE QUOTIDIENNE ACCOMPLIE !", `+3 points de stats, 💰 ${fmt(50 + u.level * 20)} or`]));
    out.push(...gainXp(u, 100 + u.level * 30));
    out.push(...checkTitles(u));
  }
  await saveUser(env.usersData, env.uid, u);
  return env.say(out.join("\n"));
}
async function cmdSpar(env, u) {
  const master = NPC_LIST.find((n) => n.village === u.loc && n.role === "maitre");
  if (!master || !u.met.includes(master.id)) return env.say("🥋 Rencontre d'abord le maître d'armes du village (`quete village`, `quete parler`).");
  const t = todayStr();
  if (u.sparDay.date !== t) u.sparDay = { date: t, n: 0 };
  if (u.sparDay.n >= 5) return env.say("🥋 Le maître est épuisé : 5 duels par jour maximum.");
  if (!spendEnergy(u, 8)) return env.say("⚡ Il te faut 8 énergie pour un duel d'entraînement.");
  u.sparDay.n++;
  const def = { id: "maitre_" + master.id, name: master.name, emoji: master.emoji, arch: "balanced", moves: ["attaque", "coup_bas", "charge", "rugissement"], drops: [] };
  const en = makeEnemy(def, { lvl: u.level });
  return startFight(env, u, en, { type: "spar" }, sysWin([`🥋 Duel d'entraînement contre ${master.name}`, "Pas de pénalité en cas de défaite."]));
}

/* ─────────────────────────── 26. CHASSE, BANDITS, PORTAILS, BOSS ─────────────────────────── */
function zoneMonsters(zone) {
  return MON_LIST.filter((m) => m[3] === zone).map((m) => MONSTERS[m[0]]);
}
function pickZoneMonster(u, zone) {
  const pool = zoneMonsters(zone);
  const fit = pool.filter((m) => m.lvl <= u.level + 3);
  const def = pick(fit.length ? fit : [pool[0]]);
  const lvl = clamp(def.lvl + rand(-1, 1), 1, 130);
  const elite = chance(8);
  return makeEnemy(def, { lvl: Math.max(lvl, 1), elite });
}
function inFightMsg() {
  return "⚔️ Tu es déjà en plein combat ! Réponds au dernier message de combat (ou `quete fuir`).";
}
async function cmdHunt(env, u) {
  if (!spendEnergy(u, 8)) return env.say(`⚡ Il te faut 8 énergie pour chasser (tu en as ${u.energy}).`);
  const en = pickZoneMonster(u, u.loc);
  const v = VILLAGE[u.loc];
  const intro = `🐾 Tu t'enfonces dans ${v.zone}...\n${en.elite ? "⚠️ " + bold("UN ÉLITE") + " approche ! " : ""}${en.emoji} ${bold(en.name)} (Niv.${en.lvl}) te barre la route !`;
  return startFight(env, u, en, { type: "hunt", zone: u.loc }, intro);
}
function banditLevel(u) {
  const v = VILLAGE[u.loc];
  return clamp(u.level + rand(-1, 2), v.minLvl, v.minLvl + 12);
}
async function cmdBandits(env, u) {
  if (!spendEnergy(u, 10)) return env.say(`⚡ Il te faut 10 énergie pour attaquer un camp de bandits.`);
  const v = VILLAGE[u.loc];
  const n = rand(2, 3);
  const queue = [];
  const types = ["voleur", "brigand", "arbaletrier"];
  for (let i = 0; i < n; i++) queue.push({ def: BANDIT_TYPES[pick(types)], opts: { lvl: banditLevel(u), elite: chance(10) } });
  queue.push({ def: BANDIT_TYPES.chef_bande, opts: { lvl: banditLevel(u) + 1, boss: false, elite: true } });
  const ctx = { type: "bandit", queue, idx: 0, zone: u.loc, bounty: 100 + v.minLvl * 35 + u.level * 20 };
  const en = makeEnemy(queue[0].def, queue[0].opts);
  en.zone = u.loc;
  const intro = [head("🏴‍☠️", "CAMP DE BANDITS"), `Tu repères un camp de bandits près de ${v.name}.`, `⚔️ ${queue.length} adversaires t'attendent, dont leur chef !`, `💰 Prime : ${fmt(ctx.bounty)} or`, "", `${en.emoji} ${bold(en.name)} (Niv.${en.lvl}) se dresse devant toi !`].join("\n");
  return startFight(env, u, en, ctx, intro);
}
const GATE_THEMES = ["Caverne des Échos", "Crypte Oubliée", "Temple Englouti", "Forteresse Maudite", "Jardin des Ombres", "Labyrinthe de Glace", "Tour du Vide", "Nid des Abominations"];
async function cmdGate(env, u) {
  const v = VILLAGE[u.loc];
  if (u.level < 5) return env.say("🌀 Les portails n'apparaissent qu'aux Joueurs de niveau 5 et plus.");
  const cost = 20;
  if (!spendEnergy(u, cost)) return env.say(`⚡ Il te faut ${cost} énergie pour franchir un portail.`);
  const red = v.idx >= 2 && chance(10);
  const theme = pick(GATE_THEMES);
  const rooms = 3 + (v.idx >= 3 ? 1 : 0);
  const pool = zoneMonsters(u.loc);
  const lvlBase = clamp(u.level + rand(0, 2), v.minLvl, v.minLvl + 14) + (red ? 3 : 0);
  const queue = [];
  for (let i = 0; i < rooms; i++) queue.push({ def: pick(pool), opts: { lvl: lvlBase + i, elite: chance(12) } });
  const bossDef = { id: "gardien_portail", name: `Gardien de la ${theme}`, emoji: "👹", arch: "brute", zone: u.loc, moves: ["ecrasement", "rugissement", "feu", "drain", "frenesie"], drops: [["shadow_essence", 25, 1, 1], ["potion_m", 80, 1, 2], ["mana_m", 60, 1, 2]] };
  queue.push({ def: bossDef, opts: { lvl: lvlBase + rooms + 2, boss: true } });
  const ctx = { type: "gate", queue, idx: 0, zone: u.loc, red, tier: v.idx, xpMul: red ? 2 : 1.2, dropMul: red ? 1.5 : 1.2, bounty: Math.round((200 + v.minLvl * 60) * (red ? 2.5 : 1)), bonusXp: Math.round((100 + u.level * 40) * (red ? 2.5 : 1)) };
  const en = makeEnemy(queue[0].def, queue[0].opts);
  en.zone = u.loc;
  const intro = [
    head(red ? "🔴" : "🌀", red ? "PORTAIL ROUGE" : "PORTAIL DÉTECTÉ"),
    sysWin(red ? ["【ALERTE】 Portail Rouge !", "Impossible de sortir avant la fin du donjon.", "Récompenses x2.5 — danger extrême."] : [`Donjon : ${theme}`, `Salles : ${rooms} + boss`, "Tu peux quitter entre deux salles."]),
    "",
    `🚪 Salle 1/${queue.length} — ${en.emoji} ${bold(en.name)} (Niv.${en.lvl}) !`,
  ].join("\n");
  return startFight(env, u, en, ctx, intro);
}
async function cmdBoss(env, u, args) {
  const v = VILLAGE[u.loc];
  let id = args[0] ? norm(args[0]) : v.boss;
  if (id === "roi_ombres" || id === "roi") {
    const ok = u.level >= 85 && u.shadows.length >= 10 && (u.st.bosses.dragon_ancestral || 0) >= 1 && u.loc === "havre";
    if (!ok) return env.say(sysWin(["🌑 Le Roi des Ombres ne se montre pas.", "Conditions : Havre-Céleste, niveau 85, 10 ombres et avoir vaincu le Dragon Ancestral."]));
    id = "roi_ombres";
  } else id = v.boss;
  const def = MONSTERS[id];
  if (id !== "roi_ombres" && (u.zk[v.id] || 0) < 10) {
    return env.say(`👑 ${def.emoji} ${bold(def.name)} ne sort que si la région est assez agitée.\nMonstres vaincus ici : ${u.zk[v.id] || 0}/10 — continue de chasser !`);
  }
  if (!spendEnergy(u, 15)) return env.say("⚡ Il te faut 15 énergie pour défier un boss.");
  const warn = u.level < def.lvl - 3 ? `\n⚠️ Niveau recommandé : ${def.lvl}. Tu es en danger...` : "";
  const en = makeEnemy(def, {});
  en.zone = v.id;
  const intro = [head("👑", "COMBAT DE BOSS"), `${def.emoji} ${bold(def.name)} — Niv.${def.lvl}`, "La terre tremble sous ses pas...", warn].filter(Boolean).join("\n");
  return startFight(env, u, en, { type: "boss", zone: v.id, xpMul: 1 }, intro);
}
/* Suite d'un camp / portail */
async function contReply(env, Reply, body) {
  return withLock(env.uid, async () => {
    if (FIGHTS.has(env.uid)) return env.say(inFightMsg());
    const t = norm(body);
    const ctx = Reply.ctx;
    const u = normalizeUser(await loadUser(env.usersData, env.uid));
    regen(u, false);
    if (t === "2" || t === "quitter" || t === "non") {
      if (ctx.red) return env.say("🔴 Portail Rouge : impossible de sortir ! Réponds 1 pour continuer.", { type: "cont", author: env.uid, ctx });
      await saveUser(env.usersData, env.uid, u);
      return env.say(sysWin(["🚪 Tu quittes les lieux avec ton butin.", "Pas de bonus de fin de donjon cette fois."]));
    }
    if (t !== "1" && t !== "continuer" && t !== "oui") return env.say("↩️ Réponds 1 pour continuer ou 2 pour quitter.", { type: "cont", author: env.uid, ctx });
    const spec = ctx.queue[ctx.idx];
    const en = makeEnemy(spec.def, spec.opts);
    en.zone = ctx.zone;
    const label = ctx.type === "gate" ? `🚪 Salle ${ctx.idx + 1}/${ctx.queue.length}${en.boss ? " — SALLE DU BOSS" : ""}` : `🏴‍☠️ Adversaire ${ctx.idx + 1}/${ctx.queue.length}`;
    return startFight(env, u, en, ctx, `${label}\n${en.emoji} ${bold(en.name)} (Niv.${en.lvl}) !`);
  });
}

/* ─────────────────────────── 27. AVENTURE : ÉVÉNEMENTS ─────────────────────────── */
const CH = {}; /* gestionnaires de choix */
async function askChoice(env, u, text, options, handler, data) {
  const lines = [text, "", ...options.map((o, i) => `${numE(i + 1)} ${o}`), "↩️ Réponds avec le numéro de ton choix."];
  await saveUser(env.usersData, env.uid, u);
  return env.say(lines.join("\n"), { type: "choice", author: env.uid, handler, data: data || {} });
}
async function choiceReply(env, Reply, body) {
  return withLock(env.uid, async () => {
    if (FIGHTS.has(env.uid)) return env.say(inFightMsg());
    const n = parseInt(norm(body), 10);
    if (!n || n < 1 || n > 4) return env.say("❓ Réponds avec le numéro de ton choix.", { type: "choice", author: env.uid, handler: Reply.handler, data: Reply.data });
    const u = normalizeUser(await loadUser(env.usersData, env.uid));
    const P = regen(u, false);
    const h = CH[Reply.handler];
    if (!h) return;
    return h(env, u, P, n, Reply.data || {});
  });
}
async function finishEvent(env, u, lines) {
  lines.push(...checkTitles(u));
  await saveUser(env.usersData, env.uid, u);
  return env.say(lines.join("\n"));
}
function zoneLvl(u) {
  const v = VILLAGE[u.loc];
  return clamp(u.level + rand(-1, 2), v.minLvl, v.minLvl + 14);
}

/* trésor */
CH.treasure = async (env, u, P, n) => {
  if (n === 2) return finishEvent(env, u, ["🚶 Tu laisses le coffre derrière toi. La prudence, parfois, est une vertu."]);
  const r = Math.random();
  const v = VILLAGE[u.loc];
  if (r < 0.2) {
    const dmg = Math.max(1, Math.min(u.hp - 1, Math.round(P.maxHp * 0.12)));
    u.hp -= dmg;
    addGold(u, 10 + u.level * 6);
    return finishEvent(env, u, [`💥 Piège ! Des fléchettes jaillissent du coffre : -${fmt(dmg)} PV.`, "…mais il y avait quand même un peu d'or.", `💰 +${fmt(10 + u.level * 6)}`]);
  }
  if (r < 0.32) {
    const def = { id: "mimique", name: "Mimique", emoji: "📦", arch: "brute", zone: u.loc, moves: ["morsure", "ecrasement", "frenesie"], drops: [["potion_m", 50, 1, 2]] };
    const en = makeEnemy(def, { lvl: zoneLvl(u), elite: true });
    return startFight(env, u, en, { type: "hunt", zone: u.loc }, `📦 Le coffre se dévoile : c'était une ${bold("MIMIQUE")} !`);
  }
  const gold = Math.round((40 + u.level * 14) * rf(0.8, 1.4));
  addGold(u, gold);
  const lines = [`📦 Le coffre s'ouvre... 💰 +${fmt(gold)} or !`];
  if (chance(45)) { const g = rollGear(u, v.idx); addItem(u, g, 1); lines.push(`🎁 ${itemLabel(g)} !`); }
  else if (chance(60)) { addItem(u, "potion_m", 1); lines.push(`🎁 ${itemLabel("potion_m")} !`); }
  return finishEvent(env, u, lines);
};
/* marchand ambulant */
CH.merchant = async (env, u, P, n, data) => {
  const o = data.offers[n - 1];
  if (!o) return finishEvent(env, u, ["🛒 Le marchand hausse les épaules et repart avec sa charrette."]);
  if (u.gold < o.price) return finishEvent(env, u, [`💸 Il te manque ${fmt(o.price - u.gold)} or pour acheter ${itemLabel(o.id)}.`]);
  u.gold -= o.price;
  addItem(u, o.id, 1);
  return finishEvent(env, u, [`🛒 Marché conclu : ${itemLabel(o.id)} pour ${fmt(o.price)} or (remise de 25%).`]);
};
/* voyageur à aider */
CH.traveler = async (env, u, P, n, data) => {
  if (n === 2) return finishEvent(env, u, ["🚶 Tu passes ton chemin. Le voyageur te regarde partir, déçu."]);
  const cost = 20 + u.level * 5;
  if (u.gold < cost) return finishEvent(env, u, [`💸 Tu voudrais l'aider mais tu n'as pas les ${fmt(cost)} or nécessaires.`]);
  u.gold -= cost;
  const xp = 60 + u.level * 18;
  const lines = [`🤝 Tu offres ${fmt(cost)} or au voyageur. Il te remercie chaleureusement.`, `« Prends ceci, Joueur. Et sache que ${pick(["l'Inconnu Masqué cache un grand pouvoir à Brumeval", "un Roi des Ombres sommeille tout au bout du monde", "les portails rouges sont des pièges mortels, mais ils sont généreux", "les maîtres d'armes enseignent leurs pouvoirs à ceux qu'ils apprécient"])}. »`, `✨ +${fmt(xp)} XP`];
  lines.push(...gainXp(u, xp));
  if (chance(40)) { addItem(u, "energy_s", 1); lines.push(`🎁 ${itemLabel("energy_s")}`); }
  const npc = NPC_LIST.filter((x) => x.village === u.loc && u.met.includes(x.id));
  if (npc.length) { const t = pick(npc); u.rel[t.id] = (u.rel[t.id] || 0) + 2; }
  return finishEvent(env, u, lines);
};
/* sanctuaire */
CH.shrine = async (env, u, P, n) => {
  if (n === 2) return finishEvent(env, u, ["🙏 Tu inclines la tête et t'éloignes en silence."]);
  const cost = 30 + u.level * 8;
  if (u.gold < cost) return finishEvent(env, u, [`💸 Il te faut ${fmt(cost)} or d'offrande.`]);
  u.gold -= cost;
  const r = Math.random();
  if (r < 0.7) {
    u.hp = P.maxHp; u.mp = P.maxMp;
    u.energy = Math.min(maxEnergy(u), u.energy + 15);
    return finishEvent(env, u, [`✨ Une lumière douce t'enveloppe : PV et PM restaurés, ⚡ +15 énergie.`]);
  }
  if (r < 0.9) {
    u.points += 1;
    return finishEvent(env, u, ["🌟 Le Système vibre : +1 point de stat offert par le sanctuaire !"]);
  }
  const dmg = Math.min(u.hp - 1, Math.round(P.maxHp * 0.2));
  u.hp -= dmg;
  return finishEvent(env, u, [`🌑 Le sanctuaire était maudit ! -${fmt(dmg)} PV.`]);
};
/* énigme */
CH.riddle = async (env, u, P, n, data) => {
  const good = data.good + 1;
  if (n === good) {
    const xp = 80 + u.level * 22;
    const lines = ["🧩 Bonne réponse ! Une porte secrète s'ouvre dans la ruine.", `✨ +${fmt(xp)} XP`];
    lines.push(...gainXp(u, xp));
    const gold = 60 + u.level * 18;
    addGold(u, gold);
    lines.push(`💰 +${fmt(gold)} or`);
    if (chance(30)) { addItem(u, "fruit_systeme", 1); lines.push(`🍎 ${itemLabel("fruit_systeme")} ! (+1 point de stat à l'usage)`); }
    return finishEvent(env, u, lines);
  }
  return finishEvent(env, u, ["❌ Mauvaise réponse... un grondement retentit, la ruine s'effondre. Tu t'enfuis sans rien."]);
};
/* camp de bandits repéré */
CH.camp = async (env, u, P, n) => {
  if (n === 3) return finishEvent(env, u, ["🚶 Tu contournes le camp discrètement."]);
  if (n === 2) {
    if (chance(35 + P.s.agi * 0.6)) {
      const g = Math.round((60 + u.level * 20) * rf(0.8, 1.4));
      addGold(u, g);
      return finishEvent(env, u, [`🥷 Tu te faufiles et dérobes la caisse du camp : 💰 +${fmt(g)} or !`]);
    }
    const en = makeEnemy(BANDIT_TYPES.voleur, { lvl: banditLevel(u) });
    en.zone = u.loc;
    return startFight(env, u, en, { type: "hunt", zone: u.loc }, "🚨 Une sentinelle t'a repéré !");
  }
  if (u.energy < 6) return finishEvent(env, u, ["⚡ Tu es trop épuisé pour attaquer le camp."]);
  spendEnergy(u, 6);
  await saveUser(env.usersData, env.uid, u);
  return cmdBanditsFree(env, u);
};
async function cmdBanditsFree(env, u) {
  const v = VILLAGE[u.loc];
  const queue = [{ def: BANDIT_TYPES[pick(["voleur", "brigand", "arbaletrier"])], opts: { lvl: banditLevel(u) } }, { def: BANDIT_TYPES.chef_bande, opts: { lvl: banditLevel(u) + 1, elite: true } }];
  const ctx = { type: "bandit", queue, idx: 0, zone: u.loc, bounty: 80 + v.minLvl * 30 + u.level * 15 };
  const en = makeEnemy(queue[0].def, queue[0].opts);
  en.zone = u.loc;
  return startFight(env, u, en, ctx, `🏴‍☠️ Tu fonces sur le camp !\n${en.emoji} ${bold(en.name)} (Niv.${en.lvl}) !`);
}
/* portail découvert */
CH.gate = async (env, u, P, n) => {
  if (n === 2) return finishEvent(env, u, ["🌀 Tu laisses le portail se refermer lentement."]);
  return cmdGate(env, u);
};
/* pile ou face */
CH.coin = async (env, u, P, n, data) => {
  const bet = data.bet;
  if (u.gold < bet) return finishEvent(env, u, ["💸 Tu n'as plus assez d'or pour miser."]);
  const flip = rand(1, 2);
  if (flip === n) {
    addGold(u, bet);
    return finishEvent(env, u, [`🪙 ${flip === 1 ? "Pile" : "Face"} ! Tu gagnes ${fmt(bet)} or !`]);
  }
  u.gold -= bet;
  return finishEvent(env, u, [`🪙 ${flip === 1 ? "Pile" : "Face"}... Tu perds ${fmt(bet)} or.`]);
};

const ADV_EVENTS = [
  { w: 38, id: "monster" }, { w: 7, id: "ambush" }, { w: 9, id: "treasure" }, { w: 5, id: "merchant" },
  { w: 7, id: "traveler" }, { w: 5, id: "shrine" }, { w: 9, id: "gather" }, { w: 4, id: "trap" },
  { w: 5, id: "riddle" }, { w: 4, id: "camp" }, { w: 3, id: "gate" }, { w: 4, id: "villager" },
  { w: 2, id: "system" }, { w: 3, id: "coin" },
];
async function cmdAdventure(env, u, P) {
  if (!spendEnergy(u, 6)) return env.say(`⚡ Il te faut 6 énergie pour explorer (tu en as ${u.energy}). Repose-toi ou entraîne-toi !`);
  const v = VILLAGE[u.loc];
  u.st.adventures++;
  emit(u, "explore", null);
  const ev = weighted(ADV_EVENTS).id;
  const head1 = `🧭 ${bold("AVENTURE")} — ${v.zone}\n`;
  switch (ev) {
    case "monster": {
      const en = pickZoneMonster(u, u.loc);
      return startFight(env, u, en, { type: "hunt", zone: u.loc }, `${head1}${pick(["Un bruissement dans les fourrés...", "Le sol vibre sous tes pas...", "Une ombre se détache des arbres..."])}\n${en.elite ? "⚠️ " + bold("ÉLITE") + " ! " : ""}${en.emoji} ${bold(en.name)} (Niv.${en.lvl}) attaque !`);
    }
    case "ambush": {
      const en = makeEnemy(BANDIT_TYPES[pick(["voleur", "brigand", "arbaletrier"])], { lvl: banditLevel(u) });
      en.zone = u.loc;
      return startFight(env, u, en, { type: "hunt", zone: u.loc }, `${head1}🏴‍☠️ ${bold("EMBUSCADE !")} Un bandit jaillit du buisson : « Ta bourse ou ta vie ! »\n${en.emoji} ${bold(en.name)} (Niv.${en.lvl})`);
    }
    case "treasure":
      return askChoice(env, u, `${head1}📦 Tu découvres un vieux coffre à moitié enterré. Piégé ? Peut-être...`, ["🔓 L'ouvrir", "🚶 Ignorer"], "treasure");
    case "merchant": {
      const t = v.idx;
      const pool = [`w_${u.cls}_${Math.min(t, 6) + 1}`, `a_${Math.min(t, 6) + 1}`, "potion_l", "mana_l", "energy_s"].filter((id) => ITEMS[id]);
      const offers = shuffle(pool).slice(0, 3).map((id) => ({ id, price: Math.max(5, Math.round(ITEMS[id].price * 0.75)) }));
      return askChoice(env, u, `${head1}🛒 Un marchand ambulant déballe sa marchandise : « Prix cassés rien que pour toi ! »\n💰 Tu as ${fmt(u.gold)} or.`, [...offers.map((o) => `${itemLabel(o.id)} — ${fmt(o.price)} or`), "🚶 Rien, merci"], "merchant", { offers });
    }
    case "traveler":
      return askChoice(env, u, `${head1}🧓 Un voyageur épuisé te supplie : « Pitié, quelques pièces pour de la nourriture... » (${fmt(20 + u.level * 5)} or)`, ["🤝 L'aider", "🚶 Passer"], "traveler");
    case "shrine":
      return askChoice(env, u, `${head1}⛩️ Un sanctuaire ancien luit faiblement. Une offrande de ${fmt(30 + u.level * 8)} or pourrait attirer sa bénédiction... ou sa colère.`, ["🙏 Faire une offrande", "🚶 Ne pas déranger"], "shrine");
    case "gather": {
      const pool = zoneMonsters(u.loc).flatMap((m) => m.drops.map((d) => d[0])).filter((id) => ITEMS[id] && ITEMS[id].type === "mat");
      const lines = [`${head1}🌿 Tu fouilles les environs et récoltes des ressources :`];
      const k = rand(1, 3);
      for (let i = 0; i < k; i++) { const id = pick(pool.length ? pool : ["slime_gel"]); const q = rand(1, 2); addItem(u, id, q); lines.push(`• ${itemLabel(id)} ×${q}`); }
      if (chance(25)) { addItem(u, "potion_s", 1); lines.push(`• ${itemLabel("potion_s")} ×1 (herbes médicinales)`); }
      return finishEvent(env, u, lines);
    }
    case "trap": {
      const dmg = Math.max(1, Math.min(u.hp - 1, Math.round(P.maxHp * rf(0.05, 0.12))));
      u.hp -= dmg;
      return finishEvent(env, u, [`${head1}🪤 Tu déclenches un piège de chasseur ! -${fmt(dmg)} PV. Tu t'en sors de justesse.`]);
    }
    case "riddle": {
      const r = pick(RIDDLES);
      const order = shuffle(r[1].map((t, i) => ({ t, ok: i === r[2] })));
      return askChoice(env, u, `${head1}🏛️ Une ruine scintille. Une voix murmure :\n« ${r[0]} »`, order.map((o) => o.t), "riddle", { good: order.findIndex((o) => o.ok) });
    }
    case "camp":
      return askChoice(env, u, `${head1}🏕️ Tu aperçois un camp de bandits. Ils n'ont pas encore remarqué ta présence...`, ["⚔️ Attaquer le camp (⚡-6)", "🥷 Se faufiler pour voler la caisse", "🚶 Contourner"], "camp");
    case "gate":
      return askChoice(env, u, `${head1}🌀 Un portail tourbillonnant s'ouvre devant toi ! Le Système t'invite à y entrer. (⚡-20)`, ["🚪 Entrer dans le portail", "🚶 Ignorer"], "gate");
    case "villager": {
      const en = pickZoneMonster(u, u.loc);
      return startFight(env, u, en, { type: "hunt", zone: u.loc, xpMul: 1.3, dropMul: 1.3 }, `${head1}🆘 Des cris ! Un villageois est attaqué par ${en.emoji} ${bold(en.name)} (Niv.${en.lvl}) ! Tu interviens !`);
    }
    case "system": {
      const r = Math.random();
      const lines = [`${head1}${sysWin(["【RÉCOMPENSE CACHÉE】", "Le Système reconnaît ta persévérance."])}`];
      if (r < 0.5) { u.points += 1; lines.push("🔸 +1 point de stat"); }
      else if (r < 0.8) { addItem(u, "energy_l", 1); lines.push(`🎁 ${itemLabel("energy_l")}`); }
      else { const xp = 150 + u.level * 40; lines.push(`✨ +${fmt(xp)} XP`); lines.push(...gainXp(u, xp)); }
      return finishEvent(env, u, lines);
    }
    case "coin": {
      const bet = Math.max(10, Math.min(u.gold, Math.round(u.gold * 0.1)));
      if (u.gold < 10) return finishEvent(env, u, [`${head1}🪙 Un joueur de rue te propose un pile ou face, mais tu es fauché.`]);
      return askChoice(env, u, `${head1}🪙 Un joueur de rue te défie : pile ou face pour ${fmt(bet)} or ?`, ["Pile", "Face"], "coin", { bet });
    }
  }
}

/* ─────────────────────────── 28. BOUTIQUE ─────────────────────────── */
const SHOP_HP = [["potion_s"], ["potion_s", "potion_m"], ["potion_m", "potion_l"], ["potion_l", "potion_xl"], ["potion_xl", "potion_xxl"], ["potion_xxl"], ["potion_xxl", "elixir_vie"], ["potion_xxl", "elixir_vie"]];
const SHOP_MP = [["mana_s"], ["mana_s", "mana_m"], ["mana_m", "mana_l"], ["mana_l", "mana_xl"], ["mana_xl", "mana_xxl"], ["mana_xxl"], ["mana_xxl"], ["mana_xxl"]];
function shopFor(u, vid) {
  const v = VILLAGE[vid];
  const t = Math.min(v.idx, 6);
  const list = [`w_${u.cls}_${t + 1}`, `a_${t + 1}`, `b_${t + 1}`];
  const accs = ACC_LIST.filter((a) => !a[0].startsWith("u_") && a[4] <= v.minLvl + 8).sort((a, b) => b[4] - a[4]).slice(0, 2).map((a) => a[0]);
  list.push(...accs, ...SHOP_HP[v.idx], ...SHOP_MP[v.idx]);
  if (v.idx >= 1) list.push("energy_s");
  if (v.idx >= 3) list.push("energy_l");
  if (v.idx >= 2) list.push("rune_oubli");
  if (v.idx >= 4) list.push("phenix");
  return [...new Set(list)].filter((id) => ITEMS[id]);
}
function shopText(u) {
  const v = VILLAGE[u.loc];
  const disc = bestDiscount(u, v.id);
  const items = shopFor(u, v.id);
  const out = [head("🛒", `BOUTIQUE — ${v.name}`), `💰 Ton or : ${fmt(u.gold)}${disc ? `   🏷️ Remise amis : -${disc}%` : ""}`, ""];
  items.forEach((id, i) => {
    const it = ITEMS[id];
    const price = Math.round(it.price * (1 - disc / 100));
    const info = it.st ? statsText(it.st) : it.use ? useText(it.use) : "";
    const rar = RARITY[it.rar] ? RARITY[it.rar].e : "";
    out.push(`${numE(i + 1)} ${rar}${it.emoji} ${it.name}${it.lvl ? ` (Niv.${it.lvl})` : ""} — 💰 ${fmt(price)}`);
    if (info) out.push(`    ${info}`);
  });
  out.push("", "↩️ Réponds avec `numéro [quantité]` pour acheter (ex : 2 3).", "ou `quete acheter <n> [qté]`");
  return out.join("\n");
}
function useText(use) {
  const p = [];
  if (use.hp) p.push(`❤️ +${fmt(use.hp)} PV`);
  if (use.hpPct) p.push(`❤️ ${use.hpPct}% PV`);
  if (use.mp) p.push(`💙 +${fmt(use.mp)} PM`);
  if (use.energy) p.push(`⚡ +${use.energy} énergie`);
  if (use.revive) p.push("🪶 Renaissance automatique au combat");
  if (use.xpLv) p.push("✨ XP selon ton niveau");
  if (use.points) p.push("🔸 +1 point de stat");
  if (use.resetStats) p.push("🌀 Réinitialise tes stats");
  return p.join(" ");
}
async function cmdBuy(env, u, args, shopFromReply) {
  const items = shopFor(u, u.loc);
  const n = parseInt(args[0], 10);
  const qty = Math.max(1, Math.min(99, parseInt(args[1] || "1", 10) || 1));
  const id = items[n - 1];
  if (!id) return env.say("❓ Numéro invalide. Tape `quete boutique`.");
  const it = ITEMS[id];
  const disc = bestDiscount(u, u.loc);
  const price = Math.round(it.price * (1 - disc / 100));
  const q = it.st ? 1 : qty;
  if (it.lvl && u.level < it.lvl) return env.say(`🔒 Niveau ${it.lvl} requis pour ${it.name}.`);
  if (u.gold < price * q) return env.say(`💸 Il te manque ${fmt(price * q - u.gold)} or.`);
  u.gold -= price * q;
  addItem(u, id, q);
  await saveUser(env.usersData, env.uid, u);
  return env.say(`✅ Achat : ${itemLabel(id)} ×${q} pour ${fmt(price * q)} or. (💰 ${fmt(u.gold)})${it.type === "weapon" || it.type === "armor" || it.type === "boots" || it.type === "acc" ? "\n👉 `quete sac` puis `quete equiper <n>`" : ""}`);
}
async function cmdSell(env, u, args) {
  if (!args.length) return env.say("💰 Usage : `quete vendre <n|nom> [quantité|tout]` — ou `quete vendre materiaux` pour vendre tous les matériaux.");
  if (norm(args[0]).startsWith("mat")) {
    let total = 0;
    for (const [id, n] of Object.entries(u.inv)) if (ITEMS[id] && ITEMS[id].type === "mat") { total += sellPrice(ITEMS[id]) * n; delete u.inv[id]; }
    if (!total) return env.say("🎒 Tu n'as aucun matériau à vendre.");
    addGold(u, total);
    await saveUser(env.usersData, env.uid, u);
    return env.say(`💰 Tous tes matériaux sont vendus : +${fmt(total)} or.`);
  }
  const id = findItem(u, args[0]);
  if (!id) return env.say("❓ Objet introuvable. Vérifie `quete sac`.");
  const it = ITEMS[id];
  if (Object.values(u.eq).includes(id) && invCount(u, id) <= 1) return env.say("🛡️ Retire d'abord cet objet de ton équipement.");
  let qty = args[1] === "tout" ? invCount(u, id) : Math.max(1, parseInt(args[1] || "1", 10) || 1);
  qty = Math.min(qty, invCount(u, id) - (Object.values(u.eq).includes(id) ? 1 : 0));
  if (qty < 1) return env.say("❓ Quantité invalide.");
  takeItem(u, id, qty);
  const gain = sellPrice(it) * qty;
  addGold(u, gain);
  await saveUser(env.usersData, env.uid, u);
  return env.say(`💰 Vendu : ${itemLabel(id)} ×${qty} → +${fmt(gain)} or.`);
}

/* ─────────────────────────── 29. SAC, OBJETS, ÉQUIPEMENT ─────────────────────────── */
function cmdBag(u) {
  const list = invList(u);
  const out = [head("🎒", "INVENTAIRE"), `💰 ${fmt(u.gold)} or`];
  if (!list.length) out.push("", "— vide —");
  let lastType = null;
  const labels = { weapon: "Armes", armor: "Armures", boots: "Bottes", acc: "Bijoux", use: "Consommables", scroll: "Parchemins", mat: "Matériaux" };
  list.forEach(([id, n], i) => {
    const it = ITEMS[id];
    if (it.type !== lastType) { out.push(section(labels[it.type])); lastType = it.type; }
    const eqd = Object.values(u.eq).includes(id) ? " 〔équipé〕" : "";
    out.push(`${i + 1}. ${RARITY[it.rar] ? RARITY[it.rar].e : ""}${it.emoji} ${it.name} ×${n}${eqd}${it.st ? " — " + statsText(it.st) : ""}`);
  });
  out.push("", "👉 `utiliser <n>` • `equiper <n>` • `vendre <n>`");
  return out.join("\n");
}
async function cmdUse(env, u, P, args) {
  const id = findItem(u, args[0]);
  if (!id) return env.say("❓ Objet introuvable. Vérifie `quete sac`.");
  const it = ITEMS[id];
  const inF = FIGHTS.has(env.uid);
  if (it.type === "scroll") {
    const sk = SKILLS[it.skill];
    if (sk.cls && !sk.cls.includes(u.cls)) return env.say(`📜 Ce parchemin n'est pas adapté à ta classe (${sk.cls.map((c) => CLASSES[c].name).join(", ")}).`);
    if (u.level < sk.lvl) return env.say(`🔒 Niveau ${sk.lvl} requis pour ce pouvoir.`);
    if (u.skills[sk.id]) return env.say("📜 Tu connais déjà ce pouvoir.");
    takeItem(u, id, 1);
    learnSkill(u, sk.id);
    await saveUser(env.usersData, env.uid, u);
    return env.say(sysWin([`🌟 Pouvoir appris : ${sk.emoji} ${sk.name}`, sk.desc]));
  }
  if (it.type !== "use") return env.say("🙅 Cet objet ne se consomme pas. Essaie `quete equiper`.");
  if (inF) return env.say("⚔️ En combat, utilise les actions du menu de combat.");
  const use = it.use;
  if (use.revive) return env.say("🪶 La Plume de Phénix s'active automatiquement quand tu tombes au combat.");
  const msgs = [];
  if (use.hp || use.hpPct) {
    if (u.hp >= P.maxHp) return env.say("❤️ Tes PV sont déjà au maximum.");
    const h = use.hpPct ? Math.round(P.maxHp * use.hpPct / 100) : use.hp;
    const b = u.hp; u.hp = Math.min(P.maxHp, u.hp + h);
    msgs.push(`❤️ +${fmt(u.hp - b)} PV`);
  }
  if (use.mp) {
    if (u.mp >= P.maxMp) return env.say("💙 Tes PM sont déjà au maximum.");
    const b = u.mp; u.mp = Math.min(P.maxMp, u.mp + use.mp);
    msgs.push(`💙 +${fmt(u.mp - b)} PM`);
  }
  if (use.energy) {
    if (u.energy >= maxEnergy(u)) return env.say("⚡ Ton énergie est déjà pleine.");
    const b = u.energy; u.energy = Math.min(maxEnergy(u), u.energy + use.energy);
    msgs.push(`⚡ +${u.energy - b} énergie`);
  }
  if (use.xpLv) msgs.push(...gainXp(u, use.xpLv * u.level));
  if (use.points) { u.points += use.points; msgs.push(`🔸 +${use.points} point de stat`); }
  if (use.resetStats) {
    const c = CLASSES[u.cls];
    let spent = 0;
    for (const k of STAT_KEYS) {
      const base = c.base[k] + (c.grow.includes(k) ? u.level - 1 : 0);
      spent += Math.max(0, u.stats[k] - base);
      u.stats[k] = Math.max(c.base[k], base);
    }
    u.points += spent;
    msgs.push(`🌀 Stats réinitialisées : ${spent} points récupérés.`);
  }
  takeItem(u, id, 1);
  await saveUser(env.usersData, env.uid, u);
  return env.say(`${it.emoji} ${it.name} utilisé.\n${msgs.join("\n")}`);
}
async function cmdEquip(env, u, args) {
  const id = findItem(u, args[0]);
  if (!id) return env.say("❓ Objet introuvable. Vérifie `quete sac`.");
  const it = ITEMS[id];
  if (!["weapon", "armor", "boots", "acc"].includes(it.type)) return env.say("🙅 Cet objet ne s'équipe pas.");
  if (u.level < it.lvl) return env.say(`🔒 Niveau ${it.lvl} requis pour ${it.name}.`);
  const slot = it.type;
  const old = u.eq[slot];
  u.eq[slot] = id;
  if (old !== id) u.enh[slot] = 0;
  const P = derive(u);
  u.hp = Math.min(u.hp, P.maxHp);
  let warn = "";
  if (slot === "weapon" && it.cls && !it.cls.includes(u.cls)) warn = "\n⚠️ Cette arme n'est pas de ta classe : puissance réduite de 40%.";
  await saveUser(env.usersData, env.uid, u);
  return env.say(`✅ ${itemLabel(id)} équipé !${old && old !== id ? ` (${itemLabel(old)} remis dans le sac)` : ""}${warn}\n${statsText(it.st)}`);
}
async function cmdUnequip(env, u, args) {
  const map = { arme: "weapon", weapon: "weapon", armure: "armor", armor: "armor", bottes: "boots", boots: "boots", bijou: "acc", acc: "acc" };
  const slot = map[norm(args[0])];
  if (!slot || !u.eq[slot]) return env.say("❓ Précise un emplacement équipé : arme, armure, bottes, bijou.");
  const id = u.eq[slot];
  u.eq[slot] = null;
  u.enh[slot] = 0;
  const P = derive(u);
  u.hp = Math.min(u.hp, P.maxHp);
  await saveUser(env.usersData, env.uid, u);
  return env.say(`🎒 ${itemLabel(id)} retiré.`);
}

/* ─────────────────────────── 30. POUVOIRS ─────────────────────────── */
function knownSkills(u) {
  return Object.keys(u.skills).filter((id) => SKILLS[id]);
}
function cmdSkills(u) {
  const out = [head("✨", "POUVOIRS")];
  out.push(section(`Équipés (${u.slots.length}/${maxSlots(u)})`));
  u.slots.forEach((id, i) => {
    const sk = SKILLS[id];
    out.push(`${numE(i + 1)} ${sk.emoji} ${bold(sk.name)} — ${sk.mp} PM • CD ${sk.cd} • maîtrise Niv.${skillLevel(u, id)}/5`);
    out.push(`    ${sk.desc}`);
  });
  const known = knownSkills(u);
  out.push(section("Appris"));
  known.forEach((id, i) => {
    const sk = SKILLS[id];
    out.push(`${i + 1}. ${sk.emoji} ${sk.name}${u.slots.includes(id) ? " ✔️" : ""}${sk.type === "passive" ? " (passif)" : ""} — usage ${u.skills[id].uses}`);
  });
  const teach = teachables(u);
  out.push(section("Enseignés dans ce village"));
  if (!teach.length) out.push("— rien à apprendre ici pour l'instant —");
  teach.forEach((t, i) => out.push(`${numE(i + 1)} ${t.sk.emoji} ${t.sk.name} (Niv.${t.sk.lvl}) — 💰 ${fmt(t.price)} — par ${t.npc.name}`));
  out.push("", "👉 `quete apprendre <n>` • `quete slot <appris#> <emplacement#>`");
  out.push("💡 Plus tu utilises un pouvoir, plus sa maîtrise augmente (+12% de puissance par niveau).");
  return out.join("\n");
}
function teachables(u) {
  const out = [];
  for (const npc of NPC_LIST) {
    if (npc.village !== u.loc || !npc.teach || !u.met.includes(npc.id)) continue;
    for (const id of npc.teach) {
      const sk = SKILLS[id];
      if (!sk || u.skills[id] || (sk.cls && !sk.cls.includes(u.cls))) continue;
      const price = Math.round(sk.cost * (1 - relLevel(u, npc.id).disc / 100));
      out.push({ sk, npc, price });
    }
  }
  return out;
}
async function cmdLearn(env, u, args) {
  const list = teachables(u);
  const t = list[parseInt(args[0], 10) - 1];
  if (!t) return env.say("❓ Choisis un numéro dans la liste `quete pouvoirs`.");
  if (u.level < t.sk.lvl) return env.say(`🔒 Niveau ${t.sk.lvl} requis pour apprendre ${t.sk.name}.`);
  if (u.gold < t.price) return env.say(`💸 Il te manque ${fmt(t.price - u.gold)} or.`);
  u.gold -= t.price;
  learnSkill(u, t.sk.id);
  await saveUser(env.usersData, env.uid, u);
  return env.say(sysWin([`🌟 ${t.npc.name} t'enseigne : ${t.sk.emoji} ${t.sk.name}`, t.sk.desc, u.slots.includes(t.sk.id) ? "Équipé automatiquement." : "Slots pleins : utilise `quete slot`."]));
}
async function cmdSlot(env, u, args) {
  const known = knownSkills(u);
  const id = known[parseInt(args[0], 10) - 1];
  const pos = parseInt(args[1], 10);
  if (!id || !pos || pos < 1 || pos > maxSlots(u)) return env.say("❓ Usage : `quete slot <n° appris> <emplacement>` (voir `quete pouvoirs`).");
  const sk = SKILLS[id];
  if (sk.type === "passive") return env.say("🌑 Ce pouvoir est passif : il agit tout seul.");
  u.slots = u.slots.filter((s) => s !== id);
  u.slots.splice(Math.min(pos - 1, u.slots.length), 0, id);
  u.slots = u.slots.slice(0, maxSlots(u));
  await saveUser(env.usersData, env.uid, u);
  return env.say(`✅ ${sk.emoji} ${sk.name} équipé en emplacement ${Math.min(pos, u.slots.length)}.`);
}

/* ─────────────────────────── 31. REPOS, FORGE, TITRES, OMBRES, CLASSEMENT ─────────────────────────── */
const innPrice = (u) => 20 + u.level * 8;
async function cmdRest(env, u, P) {
  const price = innPrice(u);
  if (u.hp >= P.maxHp && u.mp >= P.maxMp) return env.say("🛏️ Tu es déjà en pleine forme !");
  if (u.gold < price) return env.say(`💸 La nuit coûte ${fmt(price)} or. Tu peux aussi attendre : tes PV se régénèrent lentement.`);
  u.gold -= price;
  u.hp = P.maxHp;
  u.mp = P.maxMp;
  u.energy = Math.min(maxEnergy(u), u.energy + 15);
  await saveUser(env.usersData, env.uid, u);
  return env.say(sysWin([`🛏️ Nuit à l'auberge de ${VILLAGE[u.loc].name} (-${fmt(price)} or)`, "❤️ PV et 💙 PM restaurés", "⚡ +15 énergie"]));
}
const FORGE_RATE = [100, 95, 90, 80, 70, 60, 50, 40, 30, 20];
async function cmdForge(env, u, args) {
  const map = { arme: "weapon", weapon: "weapon", armure: "armor", armor: "armor", bottes: "boots", boots: "boots" };
  const slot = map[norm(args[0] || "arme")];
  if (!slot) return env.say("🔨 Usage : `quete forger [arme|armure|bottes]`");
  const id = u.eq[slot];
  if (!id) return env.say("🔨 Rien d'équipé à cet emplacement.");
  const it = ITEMS[id];
  const n = u.enh[slot] || 0;
  if (n >= 10) return env.say("🔨 Cet équipement est déjà au maximum (+10) !");
  const cost = Math.round(Math.max(it.price, 150) * 0.25 * (n + 1));
  if (!args[1] || norm(args[1]) !== "oui") {
    return env.say([head("🔨", "FORGE"), `${itemLabel(id)} +${n} ➜ +${n + 1}`, `💰 Coût : ${fmt(cost)} or`, `🎲 Réussite : ${FORGE_RATE[n]}%${n >= 5 ? " (échec : -1 niveau)" : ""}`, `📈 Chaque niveau : +8% de stats de base`, "", `Confirmer : \`quete forger ${norm(args[0] || "arme")} oui\``].join("\n"));
  }
  if (u.gold < cost) return env.say(`💸 Il te manque ${fmt(cost - u.gold)} or.`);
  u.gold -= cost;
  if (chance(FORGE_RATE[n])) {
    u.enh[slot] = n + 1;
    await saveUser(env.usersData, env.uid, u);
    return env.say(sysWin([`🔨✨ Succès ! ${it.name} +${n + 1}`, "Le métal brille d'un éclat nouveau."]));
  }
  if (n >= 5) u.enh[slot] = n - 1;
  await saveUser(env.usersData, env.uid, u);
  return env.say(sysWin([`🔨💥 Échec... ${n >= 5 ? `l'équipement perd un niveau (+${n - 1})` : "rien ne change"}.`, `💰 -${fmt(cost)} or`]));
}
async function cmdTitles(env, u, args) {
  if (args.length) {
    const id = u.titles[parseInt(args[0], 10) - 1];
    if (!id) return env.say("❓ Numéro de titre invalide.");
    u.title = id;
    await saveUser(env.usersData, env.uid, u);
    return env.say(`🏷️ Titre équipé : ${TITLES[id].name}${statsText(TITLES[id].bonus) ? `\n${Object.entries(TITLES[id].bonus).map(([k, v]) => `${k} +${v}%`).join(" ")}` : ""}`);
  }
  const out = [head("🏷️", "TITRES")];
  u.titles.forEach((id, i) => {
    const t = TITLES[id];
    const b = Object.entries(t.bonus).map(([k, v]) => `${{ atk: "ATQ", def: "DÉF", hp: "PV", crit: "Crit", xp: "XP", gold: "Or" }[k]} +${v}%`).join(" ");
    out.push(`${i + 1}. ${t.name}${u.title === id ? " ✔️" : ""}${b ? ` — ${b}` : ""}`);
  });
  out.push("", "👉 `quete titre <n>` pour équiper.");
  return out.join("\n");
}
function cmdShadows(u) {
  const out = [head("🌑", "ARMÉE DES OMBRES")];
  if (!u.flags.shadow) return out.concat(["🔒 Pouvoir verrouillé.", "Cherche l'Inconnu Masqué à Brumeval (niveau 18+) et accomplis ses épreuves."]).join("\n");
  out.push(`👥 ${u.shadows.length}/${shadowCap(u)} soldats (capacité selon ton Intelligence)`);
  if (!u.shadows.length) out.push("— aucune ombre... Bats des élites et des boss pour les extraire ! —");
  u.shadows.forEach((s, i) => out.push(`${i + 1}. ${s.emoji} ${s.name} — Niv.${s.lvl} • puissance ${fmt(s.pow)}`));
  const total = u.shadows.reduce((a, s) => a + s.pow, 0);
  if (total) out.push("", `⚔️ Puissance totale : ${fmt(total)} par tour`);
  return out.join("\n");
}
async function cmdRanking(env) {
  const all = await env.usersData.getAll();
  const rows = all.filter((x) => x.data && x.data.quest).map((x) => ({ name: x.data.quest.name || x.name, lvl: x.data.quest.level, xp: x.data.quest.xp, cls: x.data.quest.cls, shadows: (x.data.quest.shadows || []).length }));
  rows.sort((a, b) => b.lvl - a.lvl || b.xp - a.xp);
  const out = [head("🏆", "CLASSEMENT DES JOUEURS")];
  rows.slice(0, 10).forEach((r, i) => out.push(`${["🥇", "🥈", "🥉"][i] || `${i + 1}.`} ${CLASSES[r.cls].emoji} ${r.name} — Niv.${r.lvl} (${rankOf(r.lvl).e}${rankOf(r.lvl).id})${r.shadows ? ` 👥${r.shadows}` : ""}`));
  if (!rows.length) out.push("Aucun Joueur pour le moment.");
  return env.say(out.join("\n"));
}


module.exports = {
  helpText,
  classIntro,
  createPlayer,
  profileText,
  cmdStat,
  npcVisible,
  villageNpcs,
  cmdVillage,
  cmdTalk,
  cmdQuests,
  cmdAccept,
  cmdTurnIn,
  cmdAbandon,
  cmdMap,
  cmdTravel,
  TRAININGS,
  parseTraining,
  ensureDaily,
  dailyText,
  cmdTrain,
  cmdSpar,
  zoneMonsters,
  pickZoneMonster,
  inFightMsg,
  cmdHunt,
  banditLevel,
  cmdBandits,
  GATE_THEMES,
  cmdGate,
  cmdBoss,
  contReply,
  CH,
  askChoice,
  choiceReply,
  finishEvent,
  zoneLvl,
  cmdBanditsFree,
  ADV_EVENTS,
  cmdAdventure,
  SHOP_HP,
  SHOP_MP,
  shopFor,
  shopText,
  useText,
  cmdBuy,
  cmdSell,
  cmdBag,
  cmdUse,
  cmdEquip,
  cmdUnequip,
  knownSkills,
  cmdSkills,
  teachables,
  cmdLearn,
  cmdSlot,
  innPrice,
  cmdRest,
  FORGE_RATE,
  cmdForge,
  cmdTitles,
  cmdShadows,
  cmdRanking,
};
