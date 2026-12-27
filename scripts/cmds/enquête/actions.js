"use strict";

/* Enquête — module « actions » (voir enquete.js) */

const { chance, pick, fmt, todayStr, norm, bold, withLock, numE, head, section, sysWin } = require("./core");
const { DIFFS, RANKS, DEATH_TYPES, attrPhrase, MOTIVES, PERSONALITIES, THEMES, THEME_KEYS, ACHIEVEMENTS } = require("./data");
const { caseKey, loadCase, saveCase, loadProfile, saveProfile, rankFor, touch, loc, theme, weaponOf, suspectById, hourOf, gv, applyFacts, spendAp, suspectStatus, portraitText, apBar, suspectsText, locationsText, notebookText, hubText, introText, finalScore } = require("./state");
const { atOf, generateCase, seededCase } = require("./generator");


/* ─────────────────────────── 12. OUTILS D'ACTION ─────────────────────────── */
const noCaseText = () => "📂 Aucune affaire en cours. Tape `enquete nouvelle` pour ouvrir un dossier !";
const isNum = (t) => /^\d+$/.test(t);
function snapshot(c) {
  const m = {};
  for (const s of c.suspects) m[s.id] = suspectStatus(c, s).state;
  return m;
}
/* Retours visuels sur les changements de statut */
function statusChanges(c, before) {
  const out = [];
  for (const s of c.suspects) {
    const st = suspectStatus(c, s);
    if (before[s.id] !== st.state) {
      if (st.state === "cleared") out.push(`✅ ${bold(s.name)} est disculpé(e) : ${st.why}.`);
      else if (st.state === "flagged") out.push(`⚠️ ${bold(s.name)} : ${s.negNote || "alibi contredit !"}`);
    }
  }
  return out;
}
function footer(c) {
  const out = [apBar(c)];
  if (c.ap <= 0) out.push("⏳ Plus de temps d'enquête ! Il est temps d'accuser : `enquete accuser`.");
  else if (c.ap <= 3) out.push("⚠️ Il te reste très peu de temps...");
  return out.join("\n");
}
/* Rebondissements aléatoires pendant l'enquête */
function twist(c) {
  const out = [];
  const r = Math.random();
  const obs = c.suspects.filter((s) => s.obs.length && !c.asked[`${s.id}:obs`]);
  const gos = c.suspects.filter((s) => s.gossip.length && !c.asked[`${s.id}:rumeurs`]);
  const unseen = c.suspects.filter((s) => !c.known.seen[s.id]);
  if (r < 0.3 && obs.length) {
    const s = pick(obs);
    c.asked[`${s.id}:obs`] = true;
    out.push(`🗞️ ${bold("REBONDISSEMENT")} : ${s.name} vient te trouver de lui-même/elle-même !`);
    for (const o of s.obs) { out.push(`${opening(s)}${o.text}`); applyFacts(c, [o.fact]); }
    for (const o of s.obs) if (o.fact.startsWith("trait:")) out.push(`   ➜ Portrait du meurtrier : ${attrPhrase(o.fact.slice(6), c.known.attrs[o.fact.slice(6)])}.`);
  } else if (r < 0.55 && gos.length) {
    const s = pick(gos);
    c.asked[`${s.id}:rumeurs`] = true;
    out.push(`🗞️ ${bold("REBONDISSEMENT")} : ${s.name} te glisse une rumeur à l'oreille.`);
    for (const g of s.gossip) { out.push(`${opening(s)}${g.text}`); applyFacts(c, [g.fact]); }
  } else if (r < 0.75 && unseen.length) {
    const s = pick(unseen);
    c.known.seen[s.id] = true;
    out.push(`🗞️ ${bold("REBONDISSEMENT")} : tu observes ${s.name} à la dérobée : ${attrPhrase("hand", s.attrs.hand)}, ${attrPhrase("smoke", s.attrs.smoke)}.`);
  } else if (c.ap > 6) {
    c.ap -= 1;
    out.push(`🗞️ ${bold("REBONDISSEMENT")} : une dispute éclate dans le groupe et te fait perdre du temps (-1 pt).`);
  }
  return out;
}
async function finish(env, c, lines, replyData, noTwist) {
  const extra = !noTwist && c.ap > 0 && chance(12) ? twist(c) : [];
  if (extra.length) lines = [...lines, "", ...extra];
  await touch(env, c);
  await saveCase(env, c);
  return env.say([...lines, "", footer(c)].join("\n"), replyData);
}
const opening = (s) => pick(PERSONALITIES[s.personality].open);

/* ─────────────────────────── 13. NOUVELLE AFFAIRE ─────────────────────────── */
function diffMenu() {
  return [head("🕵️", "NOUVELLE AFFAIRE"), "Choisis la difficulté :", "", `1️⃣ ${DIFFS.facile.emoji} Facile — ${DIFFS.facile.n} suspects, ${DIFFS.facile.ap} pts de temps`, `2️⃣ ${DIFFS.normal.emoji} Normal — ${DIFFS.normal.n} suspects, ${DIFFS.normal.ap} pts, un menteur de plus`, `3️⃣ ${DIFFS.difficile.emoji} Difficile — ${DIFFS.difficile.n} suspects, ${DIFFS.difficile.ap} pts, pistes brouillées`, "", "↩️ Réponds avec 1, 2 ou 3."].join("\n");
}
async function cmdNew(env, args) {
  const existing = await loadCase(env);
  if (existing) return env.say("📂 Une affaire est déjà en cours ! Tape `enquete` pour la reprendre ou `enquete abandonner` pour la clore.");
  const dk = norm(args[0] || "");
  const key = { facile: "facile", f: "facile", "1": "facile", normal: "normal", n: "normal", "2": "normal", difficile: "difficile", d: "difficile", "3": "difficile" }[dk];
  if (!key) return env.say(diffMenu(), { type: "diff" });
  const tq = norm(args[1] || "");
  const tk = tq ? THEME_KEYS.find((k) => k === tq || norm(THEMES[k].name).includes(tq)) : null;
  const c = generateCase(key, tk);
  await touch(env, c);
  await saveCase(env, c);
  return env.say(introText(c) + "\n\n" + hubText(c), { type: "hub" });
}
async function diffReply(env, body) {
  return withLock(caseKey(env), async () => cmdNew(env, [norm(body)]));
}


/* ─────────────────────────── 13b. DÉFI QUOTIDIEN ─────────────────────────── */
async function cmdDaily(env) {
  const today = todayStr();
  const p = await loadProfile(env.usersData, env.uid);
  const all = await env.usersData.getAll();
  const board = all.filter((x) => x.data && x.data.enquete_profile && x.data.enquete_profile.dailyDone && x.data.enquete_profile.dailyDone.date === today).map((x) => x.data.enquete_profile).sort((x, y) => y.dailyDone.score - x.dailyDone.score).slice(0, 5);
  const out = [head("📅", "DÉFI DU JOUR"), `Date : ${today} — la même affaire pour tous les détectives !`];
  if (p.dailyDone && p.dailyDone.date === today) out.push(`✅ Tu as déjà résolu le défi : ${p.dailyDone.score} points.`);
  else {
    const existing = await loadCase(env);
    if (existing) out.push("📂 Termine d'abord ton affaire en cours (`enquete abandonner` pour la clore).");
    else {
      const c = seededCase(`daily|${today}`, "normal");
      await touch(env, c);
      await saveCase(env, c);
      out.push("🎲 Difficulté normale • score x1.5 • une seule tentative par jour de score.", "", introText(c), "", hubText(c));
      return env.say(out.join("\n") + (board.length ? "\n\n" + boardText(board) : ""), { type: "hub" });
    }
  }
  if (board.length) out.push("", boardText(board));
  return env.say(out.join("\n"));
}
function boardText(board) {
  return [section("Classement du jour"), ...board.map((r, i) => `${["🥇", "🥈", "🥉"][i] || `${i + 1}.`} ${r.name} — ${r.dailyDone.score} pts`)].join("\n");
}

/* ─────────────────────────── 14. QG & LISTES ─────────────────────────── */
async function cmdHub(env, c) {
  return env.say(hubText(c), { type: "hub" });
}
async function hubReply(env, c, n) {
  switch (n) {
    case 1: return env.say(locationsText(c, true), { type: "loc" });
    case 2: return env.say(suspectsText(c, true), { type: "sus" });
    case 3: return cmdAutopsy(env, c);
    case 4: return labList(env, c);
    case 5: return env.say(notebookText(c) + "\n\n" + footer(c));
    case 6: return confrontList(env, c);
    case 7: return accuseList(env, c);
    case 8: return cmdHint(env, c);
    case 9: return env.say(sysWin(["🏳️ Abandonner l'enquête ?", "La solution sera révélée et l'affaire classée."]) + "\n↩️ Réponds `confirmer` pour valider.", { type: "giveup" });
    default: return env.say("❓ Réponds avec un numéro entre 1 et 9.\n\n" + hubText(c), { type: "hub" });
  }
}

/* ─────────────────────────── 15. FOUILLER UN LIEU ─────────────────────────── */
async function cmdSearch(env, c, idx) {
  const T = theme(c);
  const l = T.locs[idx];
  if (!l) return env.say("❓ Lieu inconnu. Tape `enquete lieux`.");
  const here = c.clues.filter((x) => x.loc === l[0]);
  if (c.searched[l[0]]) {
    const out = [`${l[1]} ${l[2]} — déjà fouillé(e).`, ...here.map((x) => `🗒️ ${x.lab && x.analyzed ? x.lab.text : x.text}`)];
    return env.say(out.join("\n") + "\n\n" + footer(c));
  }
  if (!spendAp(c, 1)) return env.say("⏳ Plus assez de temps d'enquête. Accuse !\n" + footer(c));
  c.searched[l[0]] = true;
  const before = snapshot(c);
  const out = [head(l[1], l[2].toUpperCase()), l[4], ""];
  if (l[0] === c.crime.loc) out.push(`🩸 C'est ici que ${bold(c.victim.name)} a été retrouvé(e).`, "");
  if (!here.length) out.push("🔍 Tu fouilles minutieusement... rien d'utile ici.");
  for (const x of here) {
    x.found = true;
    if (!x.lab) applyFacts(c, x.facts);
    out.push(`🔍 ${bold("INDICE")} : ${x.text}`);
    if (x.lab) out.push("   🔬 Il faudra l'analyser au laboratoire (menu 4, 2 pts).");
    if (x.kind === "weapon") out.push(`   ➜ Arme du crime identifiée : ${weaponOf(c, c.crime.weapon)[1]} ${weaponOf(c, c.crime.weapon)[2]}.`);
    if (x.kind === "trait" && !x.lab) out.push(`   ➜ Portrait du meurtrier : ${attrPhrase(x.dim, c.known.attrs[x.dim])}.`);
    if (x.kind === "motive") out.push(`   ➜ Mobile probable : ${MOTIVES[c.crime.motive].emoji} ${MOTIVES[c.crime.motive].name}.`);
  }
  out.push(...statusChanges(c, before));
  return finish(env, c, out);
}

/* ─────────────────────────── 16. INTERROGATOIRES ─────────────────────────── */
const TOPICS = [
  { k: "alibi", label: "🕘 Son alibi au moment du crime" },
  { k: "relation", label: "🤝 Sa relation avec la victime" },
  { k: "obs", label: "👁️ Ce qu'il/elle a vu ou entendu" },
  { k: "rumeurs", label: "🗨️ Ce qu'il/elle sait sur les autres" },
];
function topicMenu(c, s) {
  const out = [head("🗣️", `INTERROGATOIRE : ${s.name.toUpperCase()}`), `${s.job}, ${s.age} ans — tempérament ${PERSONALITIES[s.personality].name}`, `🧍 ${portraitText(c, s)}`, ""];
  TOPICS.forEach((t, i) => out.push(`${numE(i + 1)} ${t.label}${c.asked[`${s.id}:${t.k}`] ? " ✅" : ""}`));
  out.push("", "↩️ Réponds avec le numéro du sujet (1 pt de temps, gratuit si déjà posé).");
  return out.join("\n");
}
function topicAnswer(c, s, key) {
  const out = [];
  if (key === "alibi") {
    out.push(`${opening(s)}${s.claim.text}`);
  } else if (key === "relation") {
    out.push(`${opening(s)}« ${c.victim.name} ? Je suis ${s.relation} de ${gv(c.victim, "lui", "elle")}. Nous nous connaissions depuis longtemps. Sa mort me bouleverse... »`);
    out.push(`🔎 Tu remarques que ${s.name} est ${attrPhrase("hand", s.attrs.hand)} et ${attrPhrase("smoke", s.attrs.smoke)}.`);
  } else if (key === "obs") {
    if (s.obs.length) for (const o of s.obs) out.push(`${opening(s)}${o.text}`);
    else out.push(`${opening(s)}« Franchement, je n'ai rien remarqué d'utile. »`);
  } else if (key === "rumeurs") {
    if (s.gossip.length) for (const g of s.gossip) out.push(`${opening(s)}${g.text}`);
    else out.push(`${opening(s)}« Je ne me mêle pas des affaires des autres. »`);
  }
  return out;
}
async function cmdInterrogate(env, c, sIdx, tIdx) {
  const s = c.suspects[sIdx];
  if (!s) return env.say("❓ Suspect inconnu. Tape `enquete suspects`.");
  if (tIdx === undefined || tIdx === null) return env.say(topicMenu(c, s), { type: "topic", sid: s.id });
  const t = TOPICS[tIdx];
  if (!t) return env.say(topicMenu(c, s), { type: "topic", sid: s.id });
  if (t.k === "alibi" && !c.known.slot) return env.say(sysWin(["🩺 À quelle heure le crime a-t-il eu lieu ?", "Fais d'abord établir l'heure du décès (autopsie)."]) + "\n" + footer(c));
  const key = `${s.id}:${t.k}`;
  const again = !!c.asked[key];
  if (!again) {
    if (!spendAp(c, 1)) return env.say("⏳ Plus assez de temps d'enquête. Accuse !\n" + footer(c));
    c.asked[key] = true;
  }
  const before = snapshot(c);
  const out = [head("🗣️", s.name.toUpperCase()), ...topicAnswer(c, s, t.k)];
  if (!again) {
    if (t.k === "alibi") applyFacts(c, s.alibiFacts);
    if (t.k === "relation") { c.known.seen[s.id] = true; c.known.relations[s.id] = true; }
    if (t.k === "obs") {
      for (const o of s.obs) applyFacts(c, [o.fact]);
      for (const o of s.obs) if (o.fact.startsWith("trait:")) out.push(`   ➜ Portrait du meurtrier : ${attrPhrase(o.fact.slice(6), c.known.attrs[o.fact.slice(6)])}.`);
    }
    if (t.k === "rumeurs") {
      for (const g of s.gossip) applyFacts(c, [g.fact]);
      for (const g of s.gossip) { const o = suspectById(c, g.fact.split(":")[1]); out.push(`   ➜ ${o.name} aurait comme mobile : ${MOTIVES[o.motive].emoji} ${MOTIVES[o.motive].name}.`); }
    }
    out.push(...statusChanges(c, before));
  } else out.push("", "(Tu relis tes notes : rien de nouveau.)");
  return finish(env, c, out, { type: "topic", sid: s.id });
}

/* ─────────────────────────── 17. AUTOPSIE, LABO, CONFRONTATION ─────────────────────────── */
async function cmdAutopsy(env, c) {
  if (c.known.slot) {
    return env.say(`🩺 Autopsie déjà réalisée : ${bold(c.victim.name)} est ${gv(c.victim, "mort", "morte")} de ${DEATH_TYPES[weaponOf(c, c.crime.weapon)[3]]}, vers ${hourOf(c)}.\n\n${footer(c)}`);
  }
  if (!spendAp(c, 2)) return env.say("⏳ Plus assez de temps d'enquête. Accuse !\n" + footer(c));
  c.known.slot = true;
  c.known.deathType = true;
  const type = weaponOf(c, c.crime.weapon)[3];
  const out = [head("🩺", "AUTOPSIE"), `Le médecin légiste se penche sur ${bold(c.victim.name)}...`, "", `🧪 Cause du décès : ${DEATH_TYPES[type]}.`, `🕘 Heure du décès : vers ${bold(hourOf(c))} (à une demi-heure près).`, "", "💡 Tu peux maintenant interroger les suspects sur leur alibi à cette heure précise."];
  return finish(env, c, out, undefined, true);
}
function labClues(c) {
  return c.clues.filter((x) => x.found && x.lab && !x.analyzed);
}
async function labList(env, c) {
  const list = labClues(c);
  if (!list.length) return env.say("🔬 Aucun indice en attente d'analyse. (Fouille les lieux pour en trouver.)\n" + footer(c));
  const out = [head("🔬", "LABORATOIRE"), ...list.map((x, i) => `${numE(i + 1)} ${x.text}`), "", "↩️ Réponds avec le numéro de l'indice à analyser (2 pts)."];
  return env.say(out.join("\n"), { type: "lab" });
}
async function cmdAnalyze(env, c, idx) {
  const list = labClues(c);
  const x = list[idx];
  if (!x) return env.say("❓ Indice inconnu. Ouvre le laboratoire : `enquete labo`.");
  if (!spendAp(c, 2)) return env.say("⏳ Plus assez de temps d'enquête. Accuse !\n" + footer(c));
  x.analyzed = true;
  applyFacts(c, x.facts);
  const out = [head("🔬", "RÉSULTAT D'ANALYSE"), "Les techniciens examinent l'échantillon...", "", `🧪 ${x.lab.text}`];
  if (x.dim) out.push(`   ➜ Portrait du meurtrier : ${attrPhrase(x.dim, c.known.attrs[x.dim])}.`);
  return finish(env, c, out);
}
function confrontable(c) {
  return c.suspects.filter((s) => suspectStatus(c, s).state === "flagged");
}
async function confrontList(env, c) {
  const list = confrontable(c);
  if (!list.length) return env.say("⚖️ Aucun suspect n'a d'alibi contredit pour l'instant. Interroge-les sur leur alibi (menu 2) et recoupe les témoignages !\n" + footer(c));
  const out = [head("⚖️", "CONFRONTATION"), "Suspects dont l'alibi est contredit :", ...list.map((s, i) => `${numE(i + 1)} ${suspectStatus(c, s).icon} ${bold(s.name)} — ${s.negNote}`), "", "↩️ Réponds avec le numéro du suspect à confronter (1 pt)."];
  return env.say(out.join("\n"), { type: "conf" });
}
async function cmdConfront(env, c, idx) {
  const list = confrontable(c);
  const s = list[idx];
  if (!s) return env.say("❓ Aucun suspect à confronter avec ce numéro. Ouvre `enquete confronter`.");
  if (s.alibiKind !== "liar" && c.known.evasive[s.id]) return env.say(`🚨 ${s.name} campe sur ses positions et refuse de répondre. Rien de plus à en tirer.\n${footer(c)}`);
  if (!spendAp(c, 1)) return env.say("⏳ Plus assez de temps d'enquête. Accuse !\n" + footer(c));
  const before = snapshot(c);
  const out = [head("⚖️", `FACE À FACE : ${s.name.toUpperCase()}`), `Tu exposes la contradiction à ${s.name} : « ${s.negNote} »`, ""];
  if (s.alibiKind === "liar") {
    const w = suspectById(c, s.partnerId);
    applyFacts(c, [`confess:${s.id}`]);
    out.push(`${opening(s)}« D'accord, d'accord ! J'ai menti... J'étais en réalité ${atOf(theme(c), s.truthLoc)}, pour ${s.secret}. Ça n'a rien à voir avec le meurtre ! ${w.name} peut le confirmer. »`);
    out.push("💬 Son explication est cohérente et son trouble sincère.");
  } else {
    c.known.evasive[s.id] = true;
    const evas = ["« Je... Je ne sais pas ce que vous racontez ! On a dû se tromper ! »", "« C'est une erreur ! Je n'ai pas à me justifier ! »", "« Vous n'avez aucune preuve ! Laissez-moi tranquille ! »"];
    out.push(`${opening(s)}${pick(evas)}`);
    out.push(`💬 Aucune explication crédible : ${s.name} change de version et se braque... Quelque chose cloche vraiment.`);
  }
  out.push(...statusChanges(c, before));
  return finish(env, c, out);
}

/* ─────────────────────────── 18. INDICES (AIDE) ─────────────────────────── */
async function cmdHint(env, c) {
  let msg;
  const flagged = confrontable(c).filter((s) => !c.known.evasive[s.id] && s.alibiKind === "liar");
  const noAlibi = c.suspects.filter((s) => !c.asked[`${s.id}:alibi`]);
  const unfound = c.clues.filter((x) => !x.found && !c.searched[x.loc]);
  const labs = labClues(c);
  if (!c.known.slot) msg = "🩺 Fais d'abord établir l'heure du décès : menu 3 (autopsie).";
  else if (noAlibi.length > c.suspects.length - 2) msg = `🗣️ Interroge ${bold(pick(noAlibi).name)} sur son alibi : comparer les versions est la clé.`;
  else if (labs.length) msg = "🔬 Un indice trouvé attend d'être analysé au laboratoire : une pièce du puzzle s'y cache.";
  else if (flagged.length) msg = `⚖️ L'alibi de ${bold(flagged[0].name)} est contredit : une confrontation s'impose.`;
  else if (unfound.length) { const x = pick(unfound); const l = loc(c, x.loc); msg = `🔍 Quelque chose t'attend ${l[3]}. ${l[4]}`; }
  else if (noAlibi.length) msg = `🗣️ Tu n'as pas encore interrogé ${bold(pick(noAlibi).name)} sur son alibi.`;
  else {
    const hid = c.suspects.filter((s) => s.obs.length && !c.asked[`${s.id}:obs`]);
    if (hid.length) msg = `👁️ ${bold(hid[0].name)} a peut-être vu ou entendu quelque chose d'utile.`;
    else msg = "🧠 Tu as presque tout. Compare le portrait du meurtrier, les alibis contredits et les mobiles dans ton carnet, puis accuse !";
  }
  c.hints++;
  return finish(env, c, [head("💡", "INDICE"), msg, "", "(-20 points de score)"], undefined, true);
}

/* ─────────────────────────── 19. ACCUSATION ─────────────────────────── */
async function accuseList(env, c) {
  if (c.attempts <= 0) return env.say("🎯 Plus aucune accusation possible.");
  const out = [head("🎯", "ACCUSATION"), `Accusations restantes : ${c.attempts}`, "Qui est le meurtrier ?", ""];
  c.suspects.forEach((s, i) => out.push(`${numE(i + 1)} ${suspectStatus(c, s).icon} ${bold(s.name)} — ${s.job}`));
  out.push("", "↩️ Réponds avec le numéro du coupable présumé.");
  return env.say(out.join("\n"), { type: "acc1" });
}
function weaponMenu(c, s) {
  const out = [head("🔪", "L'ARME DU CRIME"), `Accusé : ${bold(s.name)}`, "Avec quelle arme ? (bonus de score si tu as raison)", ""];
  theme(c).weapons.forEach((w, i) => out.push(`${numE(i + 1)} ${w[1]} ${w[2]}`));
  out.push("0️⃣ Je ne sais pas (pas de bonus)", "", "↩️ Réponds avec un numéro.");
  return out.join("\n");
}
function motiveMenu(c, s) {
  const out = [head("💭", "LE MOBILE"), `Accusé : ${bold(s.name)}`, "Pourquoi a-t-il/elle tué ? (bonus de score si tu as raison)", ""];
  Object.keys(MOTIVES).forEach((k, i) => out.push(`${numE(i + 1)} ${MOTIVES[k].emoji} ${MOTIVES[k].name}`));
  out.push("0️⃣ Je ne sais pas (pas de bonus)", "", "↩️ Réponds avec un numéro.");
  return out.join("\n");
}
async function accuseReply(env, c, Reply, body) {
  const t = norm(body);
  if (!isNum(t)) return env.say("❓ Réponds avec un numéro.");
  const n = parseInt(t, 10);
  if (Reply.type === "acc1") {
    const s = c.suspects[n - 1];
    if (!s) return env.say("❓ Numéro invalide.");
    return env.say(weaponMenu(c, s), { type: "acc2", sid: s.id });
  }
  const s = suspectById(c, Reply.sid);
  if (Reply.type === "acc2") {
    const w = n === 0 ? null : theme(c).weapons[n - 1];
    if (n !== 0 && !w) return env.say("❓ Numéro invalide.", { type: "acc2", sid: s.id });
    return env.say(motiveMenu(c, s), { type: "acc3", sid: s.id, weapon: w ? w[0] : null });
  }
  const keys = Object.keys(MOTIVES);
  const m = n === 0 ? null : keys[n - 1];
  if (n !== 0 && !m) return env.say("❓ Numéro invalide.", { type: "acc3", sid: s.id, weapon: Reply.weapon });
  return resolveAccusation(env, c, s, Reply.weapon, m);
}
function solutionText(c) {
  const cu = suspectById(c, c.crime.culprit);
  const w = weaponOf(c, c.crime.weapon);
  const l = loc(c, c.crime.loc);
  const out = [section("LA VÉRITÉ"), `🎭 Meurtrier : ${bold(cu.name)} (${cu.job})`, `🔪 Arme : ${w[1]} ${w[2]}`, `📍 Lieu : ${l[1]} ${l[2]}`, `🕘 Heure : vers ${hourOf(c)}`, `💭 Mobile : ${MOTIVES[c.crime.motive].emoji} ${MOTIVES[c.crime.motive].name}`, "", `🗝️ ${cu.name} ${cu.claim.short} — c'était faux. ${cu.negNote}`, `📜 « ${MOTIVES[c.crime.motive].story} »`];
  for (const s of c.suspects.filter((x) => x.alibiKind === "liar")) out.push(`🤫 ${s.name} avait menti pour cacher : ${s.secret}.`);
  return out.join("\n");
}
async function resolveAccusation(env, c, s, weaponId, motiveId) {
  const correct = s.id === c.crime.culprit;
  if (!correct) {
    c.attempts--;
    c.wrong++;
    c.ap = Math.max(0, c.ap - 2);
    c.marks[s.id] = "exclu";
    const out = [head("❌", "FAUSSE ACCUSATION"), `Tu accuses ${bold(s.name)}... mais ${gv(s, "il", "elle")} s'explique : ${s.claim.text}`, `🔎 Vérification faite : ${s.name} se trouvait réellement ${atOf(theme(c), s.truthLoc)}. ${gv(s, "Innocent", "Innocente")} !`, "⏱️ -2 points de temps • -40 points de score"];
    if (c.attempts <= 0) {
      c.status = "failed";
      out.push("", head("💀", "AFFAIRE CLASSÉE"), "Plus aucune accusation possible : le meurtrier t'a échappé...", solutionText(c));
      await finalizeProfiles(env, c, false, 0);
      await saveCase(env, null);
      return env.say(out.join("\n"));
    }
    out.push(`🎯 Accusations restantes : ${c.attempts}`);
    await touch(env, c);
    await saveCase(env, c);
    return env.say(out.join("\n") + "\n\n" + footer(c));
  }
  const weaponOk = weaponId === c.crime.weapon;
  const motiveOk = motiveId === c.crime.motive;
  let score = finalScore(c, weaponOk, motiveOk);
  if (c.daily) score = Math.round(score * 1.5);
  c.status = "solved";
  await touch(env, c);
  const out = [head("🎉", "AFFAIRE RÉSOLUE !"), `${bold(s.name)} baisse la tête : « C'est moi... »`, "", `📜 « ${MOTIVES[c.crime.motive].story} »`, "", `🔪 Arme : ${weaponId ? (weaponOk ? "✅ bien vu ! +40" : "❌ ce n'était pas la bonne") : "non précisée"}`, `💭 Mobile : ${motiveId ? (motiveOk ? "✅ bien vu ! +40" : "❌ ce n'était pas le bon") : "non précisé"}`, "", solutionText(c), ""];
  const res = await finalizeProfiles(env, c, true, score);
  out.push(sysWin([`🏆 Score de l'affaire : ${score} points`, ...res]));
  await saveCase(env, null);
  return env.say(out.join("\n"));
}
/* Mise à jour des profils des participants */
async function finalizeProfiles(env, c, won, score) {
  const lines = [];
  const players = Object.entries(c.players || {});
  if (!players.length) players.push([env.uid, { name: "Détective", actions: 1 }]);
  const solo = players.length === 1;
  for (const [uid, info] of players) {
    const p = await loadProfile(env.usersData, uid);
    p.name = info.name || p.name;
    const before = rankFor(p.score).name;
    if (won) {
      const pts = uid === env.uid || solo ? score : Math.round(score * 0.75);
      p.score += pts;
      p.solved++;
      p.streak++;
      p.best = Math.max(p.best, p.streak);
      p.byDiff[c.diff] = (p.byDiff[c.diff] || 0) + 1;
      if (c.wrong === 0) p.firstTry++;
      if (c.daily && (!p.dailyDone || p.dailyDone.date !== c.daily)) { p.dailyDone = { date: c.daily, score: pts }; p.dailyCount = (p.dailyCount || 0) + 1; }
      lines.push(`${info.name} : +${pts} pts`);
    } else {
      p.failed++;
      p.streak = 0;
    }
    p.ach = p.ach || [];
    for (const ac of ACHIEVEMENTS) if (!p.ach.includes(ac.id) && ac.test(p)) { p.ach.push(ac.id); lines.push(`${ac.emoji} Succès débloqué pour ${info.name} : ${ac.name} !`); }
    const after = rankFor(p.score).name;
    if (after !== before) lines.push(`🏅 ${info.name} devient ${rankFor(p.score).e} ${after} !`);
    await saveProfile(env.usersData, uid, p);
  }
  return lines;
}
async function giveUp(env, c) {
  c.status = "gaveup";
  await finalizeProfiles(env, c, false, 0);
  await saveCase(env, null);
  return env.say([head("🏳️", "ENQUÊTE ABANDONNÉE"), "Le dossier est classé sans suite.", "", solutionText(c)].join("\n"));
}

/* ─────────────────────────── 20. PROFIL, CLASSEMENT, MARQUES ─────────────────────────── */
async function cmdProfile(env) {
  const p = await loadProfile(env.usersData, env.uid);
  const r = rankFor(p.score);
  const nxt = RANKS.find((x) => x.min > p.score);
  const out = [head("🕵️", "DOSSIER DU DÉTECTIVE"), `${r.e} ${bold(p.name)} — ${r.name}`, `⭐ Score : ${fmt(p.score)}${nxt ? ` (prochain rang à ${fmt(nxt.min)})` : ""}`, `✅ Affaires résolues : ${p.solved} • ❌ Échecs : ${p.failed}`, `🔥 Série en cours : ${p.streak} • Record : ${p.best}`, `🎯 Résolues sans erreur : ${p.firstTry}`, `📊 Facile ${p.byDiff.facile || 0} • Normal ${p.byDiff.normal || 0} • Difficile ${p.byDiff.difficile || 0}`, `📅 Défis du jour réussis : ${p.dailyCount || 0}`, `🏅 Succès : ${(p.ach || []).length}/${ACHIEVEMENTS.length} (\`enquete succes\`)`];
  return env.say(out.join("\n"));
}
async function cmdRanking(env) {
  const all = await env.usersData.getAll();
  const rows = all.filter((x) => x.data && x.data.enquete_profile).map((x) => x.data.enquete_profile);
  rows.sort((a, b) => b.score - a.score);
  const out = [head("🏆", "CLASSEMENT DES DÉTECTIVES")];
  rows.slice(0, 10).forEach((r, i) => out.push(`${["🥇", "🥈", "🥉"][i] || `${i + 1}.`} ${rankFor(r.score).e} ${r.name} — ${fmt(r.score)} pts (${r.solved} résolues)`));
  if (!rows.length) out.push("Aucun détective pour le moment.");
  return env.say(out.join("\n"));
}
async function cmdMark(env, c, kind, idx) {
  const s = c.suspects[idx];
  if (!s) return env.say("❓ Numéro de suspect invalide.");
  if (kind === "clear") delete c.marks[s.id]; else c.marks[s.id] = kind;
  await saveCase(env, c);
  return env.say(`📝 ${s.name} : ${kind === "exclu" ? "🚫 marqué(e) comme exclu(e)" : kind === "suspect" ? "🎯 marqué(e) comme suspect(e)" : "marque retirée"}.`);
}
function helpText() {
  return [
    head("🕵️", "ENQUÊTE — AIDE"),
    sysWin(["Un meurtre, des suspects, des indices.", "Trouve le coupable avant la fin du temps !"]),
    "",
    section("Démarrer"),
    "🆕 nouvelle [facile|normal|difficile] [thème]",
    "🕵️ (sans argument) — QG de l'enquête avec menu",
    section("Enquêter"),
    "🔍 fouiller <n°|lieu> • lieux",
    "🗣️ interroger <n° suspect> [1-4] • suspects",
    "🩺 autopsie • 🔬 labo • ⚖️ confronter",
    "📓 carnet • 💡 indice",
    "🚫 exclure <n°> • 🎯 suspecter <n°> • demarquer <n°>",
    section("Conclure"),
    "🎯 accuser [n° suspect] — puis arme et mobile",
    "🏳️ abandonner • 📊 profil • 🏆 classement • 🏅 succes",
    section("Défi"),
    "📅 defi — l'affaire du jour, identique pour tous (score x1.5)",
    "",
    "👥 En groupe, toute la discussion enquête ensemble sur la même affaire !",
    section("Sauvegarde"),
    "💾 sauvegarde — ton code de secours personnel",
    "♻️ restaurer <code> — retrouver ta progression après un redéploiement",
    "💡 Tu peux aussi répondre aux menus avec des numéros.",
  ].join("\n");
}

async function cmdAchievements(env) {
  const p = await loadProfile(env.usersData, env.uid);
  const have = p.ach || [];
  const out = [head("🏅", "SUCCÈS"), ...ACHIEVEMENTS.map((x) => `${have.includes(x.id) ? "✅" : "🔒"} ${x.emoji} ${x.name}`)];
  return env.say(out.join("\n"));
}

module.exports = {
  noCaseText,
  isNum,
  snapshot,
  statusChanges,
  footer,
  twist,
  finish,
  opening,
  diffMenu,
  cmdNew,
  diffReply,
  cmdDaily,
  boardText,
  cmdHub,
  hubReply,
  cmdSearch,
  TOPICS,
  topicMenu,
  topicAnswer,
  cmdInterrogate,
  cmdAutopsy,
  labClues,
  labList,
  cmdAnalyze,
  confrontable,
  confrontList,
  cmdConfront,
  cmdHint,
  accuseList,
  weaponMenu,
  motiveMenu,
  accuseReply,
  solutionText,
  resolveAccusation,
  finalizeProfiles,
  giveUp,
  cmdProfile,
  cmdRanking,
  cmdMark,
  helpText,
  cmdAchievements,
};
