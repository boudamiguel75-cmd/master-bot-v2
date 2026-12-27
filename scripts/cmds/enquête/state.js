"use strict";

/* Enquête — module « state » (voir enquete.js) */

const { now, bold, numE, head, section, bar } = require("./core");
const { SLOTS, DIFFS, RANKS, DEATH_TYPES, ATTRS, ATTR_KEYS, attrPhrase, MOTIVES, THEMES } = require("./data");


/* ─────────────────────────── 7. PERSISTANCE ─────────────────────────── */
/* Affaire : par groupe (coopératif) ou par joueur en privé */
const caseKey = (env) => (env.isGroup ? `T:${env.threadID}` : `U:${env.uid}`);
async function loadCase(env) {
  if (env.isGroup && env.threadsData) {
    const d = (await env.threadsData.get(env.threadID, "data")) || {};
    return d.enquete || null;
  }
  const d = (await env.usersData.get(env.uid, "data")) || {};
  return d.enquete_case || null;
}
async function saveCase(env, c) {
  if (env.isGroup && env.threadsData) {
    const d = (await env.threadsData.get(env.threadID, "data")) || {};
    if (c) d.enquete = c; else delete d.enquete;
    await env.threadsData.set(env.threadID, d, "data");
    return;
  }
  const d = (await env.usersData.get(env.uid, "data")) || {};
  if (c) d.enquete_case = c; else delete d.enquete_case;
  await env.usersData.set(env.uid, d, "data");
}
/* Profil du détective (toujours par joueur) */
async function loadProfile(usersData, uid) {
  const d = (await usersData.get(uid, "data")) || {};
  const p = d.enquete_profile || { name: "Détective", score: 0, solved: 0, failed: 0, streak: 0, best: 0, byDiff: {}, firstTry: 0, created: now() };
  p.byDiff = p.byDiff || {};
  return p;
}
async function saveProfile(usersData, uid, p) {
  const d = (await usersData.get(uid, "data")) || {};
  d.enquete_profile = p;
  await usersData.set(uid, d, "data");
}
function rankFor(points) {
  let r = RANKS[0];
  for (const x of RANKS) if (points >= x.min) r = x;
  return r;
}
async function playerName(env) {
  try { return (await env.usersData.getName(env.uid)) || "Détective"; } catch (e) { return "Détective"; }
}
/* enregistre l'action d'un participant dans l'affaire */
async function touch(env, c) {
  c.players = c.players || {};
  if (!c.players[env.uid]) c.players[env.uid] = { name: await playerName(env), actions: 0 };
  c.players[env.uid].actions++;
}

/* ─────────────────────────── 8. FAITS, STATUTS, PORTRAITS ─────────────────────────── */
const loc = (c, id) => THEMES[c.theme].locs.find((l) => l[0] === id);
const theme = (c) => THEMES[c.theme];
const weaponOf = (c, id) => THEMES[c.theme].weapons.find((w) => w[0] === id);
const suspectById = (c, id) => c.suspects.find((s) => s.id === id);
const hourOf = (c) => SLOTS[c.crime.slot];
const gv = (s, m, f) => (s.gender === "f" ? f : m);

function applyFacts(c, facts) {
  for (const f of facts || []) {
    c.known.facts[f] = true;
    if (f.startsWith("trait:")) {
      const dim = f.slice(6);
      c.known.attrs[dim] = suspectById(c, c.crime.culprit).attrs[dim];
    } else if (f === "weapon") c.known.weapon = true;
    else if (f === "motivehint") c.known.motiveHint = c.crime.motive;
    else if (f.startsWith("motive:") || f.startsWith("decoy:")) c.known.motives[f.split(":")[1]] = true;
  }
}
function spendAp(c, n) {
  if (c.ap < n) return false;
  c.ap -= n;
  return true;
}
/* Statut de chaque suspect selon ce que l'équipe sait */
function suspectStatus(c, s) {
  const kf = c.known.facts;
  let cleared = false;
  let why = "";
  if (s.alibiKind === "mutual") {
    cleared = s.group.every((id) => kf[`alibi:${id}`]);
    why = "alibi confirmé par ses compagnons";
  } else if (s.alibiKind === "record") {
    cleared = !!kf[`record:${s.id}`];
    why = `confirmé par ${theme(c).record}`;
  } else if (s.alibiKind === "liar") {
    cleared = !!kf[`confess:${s.id}`];
    why = "a avoué un petit secret et son alibi tient";
  } else if (s.alibiKind === "partner") {
    cleared = !!kf[`confess:${s.liarId}`] && !!kf[`alibi:${s.id}`];
    why = "sa version est confirmée par son compagnon";
  }
  if (cleared) return { state: "cleared", icon: "✅", why };
  const flagged = !!kf[`neg:${s.id}`];
  const evasive = !!c.known.evasive[s.id];
  if (flagged) return { state: "flagged", icon: evasive ? "🚨" : "⚠️", why: evasive ? "alibi contredit et évasif sous la pression" : "alibi contredit", evasive };
  if (kf[`alibi:${s.id}`]) return { state: "claimed", icon: "❔", why: "alibi non vérifié" };
  return { state: "unknown", icon: "▫️", why: "pas encore interrogé sur l'alibi" };
}
function portraitText(c, s) {
  const parts = [];
  for (const d of ATTR_KEYS) {
    if (ATTRS[d].visible || c.known.seen[s.id]) parts.push(attrPhrase(d, s.attrs[d]));
  }
  return parts.join(", ");
}
function culpritProfileLines(c) {
  const out = [];
  for (const d of ATTR_KEYS) if (c.known.attrs[d] !== undefined) out.push(`${ATTRS[d].icon} ${ATTRS[d].label} : ${attrPhrase(d, c.known.attrs[d])}`);
  return out;
}
/* Suspects compatibles avec le portrait du meurtrier connu */
function matchingSuspects(c) {
  return c.suspects.filter((s) => Object.entries(c.known.attrs).every(([d, v]) => s.attrs[d] === v));
}
function apBar(c) {
  return `⏱️ Temps d'enquête : ${bar(c.ap, c.apMax, 10, "en")} ${c.ap}/${c.apMax}`;
}

/* ─────────────────────────── 9. TEXTES : AFFAIRE, CARNET, SUSPECTS ─────────────────────────── */
function suspectsText(c, withMenu) {
  const out = [head("👥", "LES SUSPECTS")];
  c.suspects.forEach((s, i) => {
    const st = suspectStatus(c, s);
    const mk = c.marks[s.id] === "exclu" ? " 🚫exclu" : c.marks[s.id] === "suspect" ? " 🎯suspect" : "";
    out.push(`${numE(i + 1)} ${st.icon} ${bold(s.name)} — ${s.job}, ${s.age} ans${mk}`);
    out.push(`    🧍 ${portraitText(c, s)}`);
    if (c.known.facts[`alibi:${s.id}`]) out.push(`    🕘 ${s.claim.short}`);
    if (c.known.relations[s.id]) out.push(`    🤝 ${s.relation}`);
    if (c.known.motives[s.id]) out.push(`    💭 Mobile possible : ${MOTIVES[s.motive].emoji} ${MOTIVES[s.motive].name}`);
  });
  if (withMenu) out.push("", "↩️ Réponds avec le numéro du suspect à interroger.");
  return out.join("\n");
}
function locationsText(c, withMenu) {
  const T = theme(c);
  const out = [head(T.emoji, "LES LIEUX")];
  T.locs.forEach((l, i) => {
    const done = c.searched[l[0]];
    out.push(`${numE(i + 1)} ${l[1]} ${l[2]}${l[0] === c.crime.loc ? " 🩸" : ""}${done ? " ✅ fouillé" : ""}`);
  });
  if (withMenu) out.push("", "↩️ Réponds avec le numéro du lieu à fouiller (1 pt de temps).");
  return out.join("\n");
}
function notebookText(c) {
  const T = theme(c);
  const out = [head("📓", "CARNET D'ENQUÊTE"), `${T.emoji} ${bold(T.name)} — ${DIFFS[c.diff].emoji} ${DIFFS[c.diff].label}`, apBar(c), `🎯 Accusations restantes : ${c.attempts}`];
  out.push(section("La victime"));
  out.push(`🪦 ${bold(c.victim.name)} — ${c.victim.job}, ${c.victim.age} ans`);
  out.push(`📍 ${gv(c.victim, "Retrouvé", "Retrouvée")} ${loc(c, c.crime.loc)[3]}`);
  out.push(`🕘 Heure du décès : ${c.known.slot ? `vers ${hourOf(c)}` : "inconnue (autopsie nécessaire)"}`);
  out.push(`🩺 Cause : ${c.known.deathType ? DEATH_TYPES[weaponOf(c, c.crime.weapon)[3]] : "inconnue"}`);
  const w = c.known.weapon ? weaponOf(c, c.crime.weapon) : null;
  out.push(`🔪 Arme : ${w ? `${w[1]} ${w[2]}` : "non identifiée"}`);
  out.push(`💭 Mobile : ${c.known.motiveHint ? `${MOTIVES[c.known.motiveHint].emoji} ${MOTIVES[c.known.motiveHint].name}` : "inconnu"}`);
  const prof = culpritProfileLines(c);
  out.push(section("Portrait du meurtrier"));
  out.push(prof.length ? prof.join("\n") : "— aucun indice physique pour l'instant —");
  const m = matchingSuspects(c);
  if (prof.length && m.length < c.suspects.length) out.push(`🎯 Correspondent : ${m.map((s) => s.name).join(", ")}`);
  out.push(section("Suspects"));
  c.suspects.forEach((s, i) => {
    const st = suspectStatus(c, s);
    out.push(`${i + 1}. ${st.icon} ${s.name} (${s.job}) — ${st.why}`);
    if (st.state === "flagged" && s.negNote) out.push(`    ⚡ ${s.negNote}`);
    if (c.known.facts[`alibi:${s.id}`]) out.push(`    🕘 ${s.claim.short}`);
  });
  out.push("", "Légende : ✅ disculpé • ⚠️ alibi contredit • 🚨 contredit + évasif • ❔ alibi non vérifié • ▫️ inconnu");
  const found = c.clues.filter((x) => x.found);
  out.push(section(`Indices (${found.length})`));
  if (!found.length) out.push("— aucun —");
  for (const x of found) out.push(`${x.kind === "weapon" ? "🔪" : x.kind === "trait" ? "👣" : x.kind === "record" ? "📄" : x.kind === "motive" ? "💭" : "🗒️"} ${x.lab && !x.analyzed ? `${x.text} 🔬(à analyser)` : x.analyzed && x.lab ? x.lab.text : x.text}`);
  return out.join("\n");
}
/* Menu principal */
function hubText(c) {
  const T = theme(c);
  const out = [head("🕵️", "QG DE L'ENQUÊTE"), `${T.emoji} ${bold(T.name)} — victime : ${bold(c.victim.name)}`, apBar(c), `🎯 Accusations restantes : ${c.attempts} • 💡 Indices utilisés : ${c.hints}`, ""];
  out.push(`1️⃣ 🔍 Fouiller un lieu`);
  out.push(`2️⃣ 🗣️ Interroger un suspect`);
  out.push(`3️⃣ 🩺 Autopsie ${c.known.slot ? "(faite ✅)" : "(2 pts) — conseillé en premier !"}`);
  out.push(`4️⃣ 🔬 Laboratoire (2 pts)`);
  out.push(`5️⃣ 📓 Carnet d'enquête`);
  out.push(`6️⃣ ⚖️ Confronter un suspect (1 pt)`);
  out.push(`7️⃣ 🎯 Accuser`);
  out.push(`8️⃣ 💡 Demander un indice (-20 points de score)`);
  out.push(`9️⃣ 🏳️ Abandonner (voir la solution)`);
  out.push("", "↩️ Réponds avec un numéro. Les autres joueurs du groupe peuvent enquêter avec toi !");
  return out.join("\n");
}
function introText(c) {
  const T = theme(c);
  const l = loc(c, c.crime.loc);
  const out = [head(T.emoji, T.name.toUpperCase()), T.setting, "", `🪦 ${bold(c.victim.name)}, ${c.victim.job} (${c.victim.age} ans), est ${gv(c.victim, "retrouvé mort", "retrouvée morte")} ${l[3]}, vers minuit.`, `📖 ${l[4]}`, "", `🕵️ Il y a ${c.suspects.length} suspects. L'un d'eux est le meurtrier.`, `⏱️ Tu disposes de ${c.apMax} points de temps. Chaque action en coûte.`, ""];
  out.push(section("Les suspects"));
  c.suspects.forEach((s, i) => out.push(`${numE(i + 1)} ${bold(s.name)} — ${s.job}, ${s.age} ans`));
  out.push("", "👉 Conseil : commence par `enquete autopsie` pour connaître l'heure du crime.", "👉 `enquete` ouvre le QG de l'enquête.");
  return out.join("\n");
}

/* ─────────────────────────── 10. SCORE ─────────────────────────── */
function finalScore(c, weaponOk, motiveOk) {
  let s = DIFFS[c.diff].base + c.ap * 6 - c.hints * 20 - c.wrong * 40;
  if (weaponOk) s += 40;
  if (motiveOk) s += 40;
  return Math.max(20, Math.round(s));
}

module.exports = {
  caseKey,
  loadCase,
  saveCase,
  loadProfile,
  saveProfile,
  rankFor,
  playerName,
  touch,
  loc,
  theme,
  weaponOf,
  suspectById,
  hourOf,
  gv,
  applyFacts,
  spendAp,
  suspectStatus,
  portraitText,
  culpritProfileLines,
  matchingSuspects,
  apBar,
  suspectsText,
  locationsText,
  notebookText,
  hubText,
  introText,
  finalScore,
};
