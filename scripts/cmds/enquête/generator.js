"use strict";

/* Enquête — module « generator » (voir enquete.js) */

const { rand, chance, pick, now, shuffle } = require("./core");
const { SLOTS, DIFFS, ATTRS, ATTR_KEYS, traitTrace, LAB_RAW, traitSeen, MOTIVES, PERS_KEYS, SECRETS, RELATIONS, personName, THEMES, THEME_KEYS, genderForJob } = require("./data");
const { loc, theme, suspectById, gv, applyFacts, suspectStatus, matchingSuspects } = require("./state");


/* ─────────────────────────── 11. GÉNÉRATEUR D'AFFAIRES ─────────────────────────── */
function randAttrs() {
  return {
    hair: pick(ATTRS.hair.values), height: pick(ATTRS.height.values), shoes: pick(ATTRS.shoes.values),
    hand: chance(28) ? "gauche" : "droite", smoke: chance(40) ? "fume" : "ne fume pas",
  };
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function combos(arr, k) {
  const out = [];
  const rec = (start, cur) => {
    if (cur.length === k) { out.push(cur.slice()); return; }
    for (let i = start; i < arr.length; i++) { cur.push(arr[i]); rec(i + 1, cur); cur.pop(); }
  };
  rec(0, []);
  return out;
}
/* dimensions qui identifient de façon unique le coupable */
function chooseDims(suspects, culprit, k) {
  const ok = combos(ATTR_KEYS, k).filter((ds) => {
    if (ds.includes("smoke") && culprit.attrs.smoke !== "fume") return false;
    return suspects.every((s) => s === culprit || ds.some((d) => s.attrs[d] !== culprit.attrs[d]));
  });
  return ok.length ? pick(ok) : null;
}
const atOf = (T, id) => T.locs.find((l) => l[0] === id)[3];

function tryGenerate(diffKey, themeKey) {
  const D = DIFFS[diffKey];
  const T = THEMES[themeKey];
  const locIds = T.locs.map((l) => l[0]);
  const crimeLoc = pick(locIds);
  const others = locIds.filter((x) => x !== crimeLoc);
  const slot = rand(1, 3);
  const H = SLOTS[slot];
  const used = new Set();
  const vjob = pick(T.victimJobs);
  const vg = genderForJob(vjob);
  const victim = { name: personName(vg, used), gender: vg, job: vjob, age: rand(40, 74) };
  const weapon = pick(T.weapons);
  const motives = shuffle(Object.keys(MOTIVES)).slice(0, D.n);
  const jobs = shuffle(T.jobs);
  const suspects = [];
  for (let i = 0; i < D.n; i++) {
    const g = genderForJob(jobs[i]);
    suspects.push({
      id: `s${i + 1}`, name: personName(g, used), gender: g, age: rand(24, 70), job: jobs[i], personality: pick(PERS_KEYS), relation: pick(RELATIONS),
      motive: motives[i], attrs: randAttrs(), alibiKind: null, group: [], truthLoc: null, claim: null, alibiFacts: [], obs: [], gossip: [], negNote: null, secret: null, liarId: null, partnerId: null,
    });
  }
  const culprit = pick(suspects);
  culprit.alibiKind = "culprit";
  culprit.truthLoc = crimeLoc;
  const dims = chooseDims(suspects, culprit, D.dims);
  if (!dims) return null;
  /* structure des alibis */
  const inno = shuffle(suspects.filter((s) => s !== culprit));
  const liarPairs = [];
  for (let i = 0; i < D.liars && inno.length >= 2; i++) liarPairs.push([inno.pop(), inno.pop()]);
  const pairs = [];
  while (inno.length >= 2) pairs.push([inno.pop(), inno.pop()]);
  const singles = inno.length ? [inno.pop()] : [];
  const prev = SLOTS[slot - 1];
  const next = SLOTS[slot + 1];
  const withText = (L, names) => `« J'étais ${atOf(T, L)} avec ${names}. Nous ne nous sommes pas quittés de ${prev} à ${next}. »`;
  const aloneText = (L) => `« J'étais ${atOf(T, L)}, seul(e). Je n'ai croisé personne. »`;
  for (const [a, b] of pairs) {
    const L = pick(others);
    for (const [x, y] of [[a, b], [b, a]]) {
      x.alibiKind = "mutual"; x.group = [a.id, b.id]; x.truthLoc = L;
      x.claim = { loc: L, with: [y.id], short: `affirme être ${atOf(T, L)} avec ${y.name}`, text: withText(L, y.name) };
      x.alibiFacts = [`alibi:${x.id}`];
    }
  }
  for (const s of singles) {
    const L = pick(others);
    s.alibiKind = "record"; s.truthLoc = L;
    s.claim = { loc: L, with: [], short: `affirme être resté(e) seul(e) ${atOf(T, L)}`, text: `${aloneText(L)} Le personnel a dû noter mon passage à l'entrée.` };
    s.alibiFacts = [`alibi:${s.id}`];
  }
  for (const [x, w] of liarPairs) {
    const Lt = pick(others);
    const Lf = pick(others.filter((o) => o !== Lt));
    x.alibiKind = "liar"; x.truthLoc = Lt; x.partnerId = w.id;
    x.claim = { loc: Lf, with: [], short: `affirme être resté(e) seul(e) ${atOf(T, Lf)}`, text: aloneText(Lf) };
    x.alibiFacts = [`alibi:${x.id}`];
    x.secret = pick(SECRETS).replace("{w}", w.name);
    w.alibiKind = "partner"; w.truthLoc = Lt; w.liarId = x.id; w.partnerId = x.id;
    w.claim = { loc: Lt, with: [x.id], short: `affirme être ${atOf(T, Lt)} avec ${x.name}`, text: withText(Lt, x.name) };
    w.alibiFacts = [`alibi:${w.id}`, `neg:${x.id}`];
    x.negNote = `${w.name} affirme avoir été ${atOf(T, Lt)} avec ${x.name}, ce qui contredit sa version.`;
  }
  /* alibi du coupable */
  const members = pairs.flat();
  if (members.length && chance(60)) {
    const t = pick(members);
    culprit.claim = { loc: t.truthLoc, with: [t.id], short: `affirme être ${atOf(T, t.truthLoc)} avec ${t.name}`, text: withText(t.truthLoc, t.name) };
    t.alibiFacts.push(`neg:${culprit.id}`);
    t.claim.text += ` « Et non, ${culprit.name} n'était pas avec nous, quoi qu'on vous ait dit. »`;
    culprit.negNote = `${t.name} dément que ${culprit.name} ait été avec ${gv(t, "lui", "elle")} à ${H}.`;
  } else {
    const Lc = pick(others);
    culprit.claim = { loc: Lc, with: [], short: `affirme être resté(e) seul(e) ${atOf(T, Lc)}`, text: aloneText(Lc) };
    const wit = pick(suspects.filter((s) => s !== culprit && s.alibiKind !== "liar"));
    wit.obs.push({ fact: `neg:${culprit.id}`, text: `« Vers ${H}, j'ai cherché ${culprit.name} ${atOf(T, Lc)} : la pièce était vide. »` });
    culprit.negNote = `${wit.name} a cherché ${culprit.name} ${atOf(T, Lc)} vers ${H} : personne.`;
  }
  culprit.alibiFacts = [`alibi:${culprit.id}`];
  /* indices */
  const pool = shuffle(locIds.slice());
  let pi = 0;
  const nextLoc = () => pool[pi++ % pool.length];
  const clues = [];
  let cid = 0;
  const addClue = (o) => clues.push(Object.assign({ id: `c${++cid}`, found: false, analyzed: false, lab: null }, o));
  addClue({ loc: nextLoc(), kind: "weapon", text: weapon[4], facts: ["weapon"] });
  addClue({ loc: nextLoc(), kind: "motive", text: MOTIVES[culprit.motive].clue, facts: ["motivehint"] });
  let labs = D.labs;
  const nonCulprit = suspects.filter((s) => s !== culprit);
  const fromCrime = atOf(T, crimeLoc).replace(/^(dans|sur|à) /, "de ");
  for (const d of dims) {
    const v = culprit.attrs[d];
    if (chance(55)) {
      const lab = labs > 0;
      if (lab) labs--;
      addClue({ loc: nextLoc(), kind: "trait", dim: d, text: lab ? `${cap(pick(LAB_RAW))} (à analyser au laboratoire).` : traitTrace(d, v), lab: lab ? { text: traitTrace(d, v) } : null, facts: [`trait:${d}`] });
    } else {
      const w = pick(nonCulprit);
      w.obs.push({ fact: `trait:${d}`, text: `« Vers ${H}, j'ai croisé quelqu'un qui s'éloignait ${fromCrime}. Je n'ai pas vu son visage, mais ${traitSeen(d, v)}. »` });
    }
  }
  for (const s of singles) addClue({ loc: nextLoc(), kind: "record", text: `${cap(T.record)} indique que ${s.name} s'est trouvé(e) ${atOf(T, s.truthLoc)} vers ${H}.`, facts: [`record:${s.id}`] });
  for (const s of shuffle(nonCulprit).slice(0, D.decoys)) addClue({ loc: nextLoc(), kind: "decoy", text: `Une lettre compromettante : ${s.name} ${MOTIVES[s.motive].rel}.`, facts: [`decoy:${s.id}`] });
  /* rumeurs : chaque mobile est évoqué par quelqu'un */
  for (const t of suspects) {
    const g = pick(suspects.filter((s) => s !== t));
    g.gossip.push({ fact: `motive:${t.id}`, text: `« Entre nous... on dit que ${t.name} ${MOTIVES[t.motive].gossip}. »` });
  }
  return {
    v: 1, id: `${Date.now().toString(36)}${rand(100, 999)}`, createdAt: now(), diff: diffKey, theme: themeKey, apMax: D.ap, ap: D.ap, attempts: 3, hints: 0, wrong: 0, status: "open",
    victim, crime: { loc: crimeLoc, slot, weapon: weapon[0], motive: culprit.motive, culprit: culprit.id }, suspects, clues, dims,
    known: { facts: {}, attrs: {}, slot: false, deathType: false, weapon: false, motiveHint: null, motives: {}, seen: {}, relations: {}, evasive: {} },
    searched: {}, asked: {}, marks: {}, log: [], players: {},
  };
}
/* Vérifie qu'en découvrant tout, le coupable est le seul non disculpé */
function solveCheck(c) {
  const k = JSON.parse(JSON.stringify(c));
  for (const x of k.clues) applyFacts(k, x.facts);
  for (const s of k.suspects) {
    applyFacts(k, s.alibiFacts);
    for (const o of s.obs) applyFacts(k, [o.fact]);
    for (const g of s.gossip) applyFacts(k, [g.fact]);
    if (s.alibiKind === "liar") applyFacts(k, [`confess:${s.id}`]);
  }
  for (const s of k.suspects) {
    const st = suspectStatus(k, s);
    if (s.id === k.crime.culprit) { if (st.state !== "flagged") return false; }
    else if (st.state !== "cleared") return false;
  }
  const culprit = suspectById(k, k.crime.culprit);
  const same = matchingSuspects(k);
  if (same.length !== 1 || same[0].id !== culprit.id) return false;
  return Object.keys(k.known.attrs).length === k.dims.length;
}
function generateCase(diffKey, themeKey) {
  const dk = DIFFS[diffKey] ? diffKey : "normal";
  for (let i = 0; i < 300; i++) {
    const c = tryGenerate(dk, themeKey && THEMES[themeKey] ? themeKey : pick(THEME_KEYS));
    if (c && solveCheck(c)) return c;
  }
  throw new Error("Impossible de générer une affaire valide");
}

/* ─────────────────────────── 11b. DÉFI QUOTIDIEN (affaire identique pour tous) ─────────────────────────── */
function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function seededCase(seedStr, diffKey, themeKey) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) { h ^= seedStr.charCodeAt(i); h = Math.imul(h, 16777619); }
  const orig = Math.random;
  Math.random = mulberry32(h >>> 0);
  try {
    const c = generateCase(diffKey, themeKey);
    c.daily = seedStr.split("|")[1];
    c.id = `daily-${c.daily}`;
    return c;
  } finally {
    Math.random = orig;
  }
}

module.exports = {
  randAttrs,
  cap,
  combos,
  chooseDims,
  atOf,
  tryGenerate,
  solveCheck,
  generateCase,
  mulberry32,
  seededCase,
};
