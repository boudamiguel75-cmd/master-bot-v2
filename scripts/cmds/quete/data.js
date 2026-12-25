"use strict";

/* Quête — module « data » (voir quete.js) */

const { chance, norm, pct } = require("./core");


/* ─────────────────────────── 4. DONNÉES : CLASSES & STATS ─────────────────────────── */
const CLASSES = {
  guerrier: {
    name: "Guerrier", emoji: "🛡️", skill: "frappe", weapon: "w_guerrier_1",
    desc: "Rempart vivant. Beaucoup de vie, des coups lourds.",
    base: { str: 8, agi: 4, vit: 8, int: 3, per: 4 }, grow: ["str", "vit"],
  },
  assassin: {
    name: "Assassin", emoji: "🗡️", skill: "lame_furtive", weapon: "w_assassin_1",
    desc: "Rapide et mortel. Critiques, poisons, esquives.",
    base: { str: 5, agi: 9, vit: 4, int: 3, per: 6 }, grow: ["agi", "per"],
  },
  mage: {
    name: "Mage", emoji: "🔮", skill: "boule_feu", weapon: "w_mage_1",
    desc: "Puissance arcanique. Sorts dévastateurs, soins, boucliers.",
    base: { str: 2, agi: 4, vit: 4, int: 10, per: 5 }, grow: ["int", "vit"],
  },
  archer: {
    name: "Archer", emoji: "🏹", skill: "tir_per", weapon: "w_archer_1",
    desc: "Précision à distance. Perce les armures, vise les points faibles.",
    base: { str: 4, agi: 7, vit: 5, int: 3, per: 8 }, grow: ["per", "agi"],
  },
};
const CLASS_KEYS = Object.keys(CLASSES);

const STAT_INFO = {
  str: { name: "Force", emoji: "💪", alias: ["force", "for", "str", "f"] },
  agi: { name: "Agilité", emoji: "💨", alias: ["agilite", "agi", "a"] },
  vit: { name: "Vitalité", emoji: "❤️", alias: ["vitalite", "vit", "v"] },
  int: { name: "Intelligence", emoji: "🧠", alias: ["intelligence", "int", "i"] },
  per: { name: "Perception", emoji: "👁️", alias: ["perception", "per", "p"] },
};
const STAT_KEYS = Object.keys(STAT_INFO);
function parseStat(s) {
  const n = norm(s);
  return STAT_KEYS.find((k) => STAT_INFO[k].alias.includes(n)) || null;
}

const RANKS = [
  { id: "E", min: 1, e: "⚪" }, { id: "D", min: 10, e: "🟢" }, { id: "C", min: 20, e: "🔵" },
  { id: "B", min: 35, e: "🟣" }, { id: "A", min: 50, e: "🟠" }, { id: "S", min: 70, e: "🔴" },
];
function rankOf(level) {
  let r = RANKS[0];
  for (const x of RANKS) if (level >= x.min) r = x;
  return r;
}
const xpNeed = (lvl) => Math.floor(28 * Math.pow(lvl, 1.4));

/* ─────────────────────────── 5. DONNÉES : OBJETS ─────────────────────────── */
const RARITY = {
  common: { e: "⚪", n: "Commun" }, uncommon: { e: "🟢", n: "Peu commun" }, rare: { e: "🔵", n: "Rare" },
  epic: { e: "🟣", n: "Épique" }, legendary: { e: "🟠", n: "Légendaire" }, mythic: { e: "🔴", n: "Mythique" },
};
const TIERS = [
  { lvl: 1, rar: "common", price: 60, atk: 9, def: 4, hp: 12 },
  { lvl: 8, rar: "uncommon", price: 320, atk: 24, def: 11, hp: 35 },
  { lvl: 18, rar: "uncommon", price: 1100, atk: 50, def: 24, hp: 80 },
  { lvl: 32, rar: "rare", price: 3800, atk: 95, def: 46, hp: 160 },
  { lvl: 48, rar: "epic", price: 11000, atk: 165, def: 80, hp: 300 },
  { lvl: 65, rar: "epic", price: 30000, atk: 270, def: 130, hp: 520 },
  { lvl: 80, rar: "legendary", price: 80000, atk: 420, def: 205, hp: 850 },
];
const W_DEF = {
  guerrier: {
    emoji: "🗡️", mul: 1.05, bonus: () => ({}),
    names: ["Épée Rouillée", "Épée de Fer", "Lame d'Acier", "Lame Runique", "Épée du Chevalier", "Lame Draconique", "Lame du Monarque"],
  },
  assassin: {
    emoji: "🔪", mul: 0.9, bonus: (T, i) => ({ crit: 2 + i * 1.5 }),
    names: ["Couteau de Chasse", "Dague de Fer", "Dague Venimeuse", "Dague Spectrale", "Lames Jumelles", "Croc de Vampire", "Dagues du Roi Fantôme"],
  },
  mage: {
    emoji: "🪄", mul: 0.85, bonus: (T) => ({ int: Math.round(T.atk / 5) }),
    names: ["Bâton de Chêne", "Bâton d'Apprenti", "Bâton de Givre", "Sceptre Runique", "Bâton du Sage", "Sceptre Draconique", "Sceptre Cosmique"],
  },
  archer: {
    emoji: "🏹", mul: 0.95, bonus: (T) => ({ per: Math.round(T.atk / 7) }),
    names: ["Arc Court", "Arc de Chasseur", "Arc Long en If", "Arc Elfique", "Arc Tempête", "Arc Draconique", "Arc du Vent Céleste"],
  },
};
const ARMOR_NAMES = ["Tunique de Toile", "Cuir Renforcé", "Cotte de Mailles", "Armure d'Acier", "Plastron Runique", "Armure Draconique", "Armure du Monarque"];
const BOOT_NAMES = ["Sandales Usées", "Bottes de Cuir", "Bottes Ferrées", "Bottes de Vent", "Jambières Runiques", "Bottes Draconiques", "Bottes du Monarque"];

const ITEMS = {};
for (const [cls, w] of Object.entries(W_DEF)) {
  w.names.forEach((name, i) => {
    const T = TIERS[i];
    ITEMS[`w_${cls}_${i + 1}`] = {
      id: `w_${cls}_${i + 1}`, name, emoji: w.emoji, type: "weapon", cls: [cls], rar: T.rar, lvl: T.lvl, tier: i,
      price: T.price, st: Object.assign({ atk: Math.round(T.atk * w.mul) }, w.bonus(T, i)),
    };
  });
}
ARMOR_NAMES.forEach((name, i) => {
  const T = TIERS[i];
  ITEMS[`a_${i + 1}`] = { id: `a_${i + 1}`, name, emoji: "🥋", type: "armor", rar: T.rar, lvl: T.lvl, tier: i, price: Math.round(T.price * 0.9), st: { def: T.def, hp: T.hp } };
});
BOOT_NAMES.forEach((name, i) => {
  const T = TIERS[i];
  ITEMS[`b_${i + 1}`] = { id: `b_${i + 1}`, name, emoji: "👢", type: "boots", rar: T.rar, lvl: T.lvl, tier: i, price: Math.round(T.price * 0.5), st: { def: Math.round(T.def * 0.45), dodge: +(1 + i * 0.8).toFixed(1), hp: Math.round(T.hp * 0.3) } };
});

/* [id, nom, emoji, rareté, niveau, prix, stats] */
const ACC_LIST = [
  ["acc_cuivre", "Anneau de Cuivre", "💍", "common", 1, 150, { str: 2, vit: 1 }],
  ["acc_vigueur", "Amulette de Vigueur", "📿", "uncommon", 8, 600, { vit: 6, hp: 40 }],
  ["acc_sage", "Pendentif du Sage", "🔮", "uncommon", 12, 800, { int: 6, mp: 50 }],
  ["acc_chance", "Anneau de la Fortune", "🍀", "rare", 16, 1800, { gold: 10, per: 5 }],
  ["acc_predateur", "Bague du Prédateur", "💎", "rare", 22, 2600, { crit: 6, agi: 6 }],
  ["acc_brave", "Talisman du Brave", "🧿", "rare", 30, 4200, { def: 30, hp: 120 }],
  ["acc_joueur", "Anneau du Joueur", "🔆", "epic", 40, 9000, { xp: 8, str: 10, agi: 10 }],
  ["acc_titan", "Collier du Titan", "⛓️", "epic", 52, 16000, { str: 18, vit: 18, hp: 300 }],
  ["acc_archimage", "Orbe de l'Archimage", "🔮", "epic", 60, 22000, { int: 25, mp: 300, crit: 4 }],
  ["acc_ombre", "Cape de l'Ombre", "🧣", "legendary", 70, 45000, { agi: 30, dodge: 6, crit: 8 }],
  /* butins uniques de boss */
  ["u_couronne_gobelin", "Couronne du Roi Gobelin", "👑", "uncommon", 5, 900, { hp: 60, str: 4, gold: 8 }],
  ["u_griffes_reine", "Griffes de la Reine", "🕷️", "rare", 12, 2400, { agi: 8, crit: 5, per: 5 }],
  ["u_amulette_hydre", "Amulette de l'Hydre", "🐍", "rare", 22, 4800, { vit: 14, hp: 220, def: 14 }],
  ["u_ceinture_troll", "Ceinture du Roi Troll", "🪢", "epic", 34, 9500, { str: 20, hp: 320, def: 22 }],
  ["u_pendentif_kraken", "Pendentif du Kraken", "🦑", "epic", 46, 16000, { int: 22, mp: 300, dodge: 4 }],
  ["u_anneau_pharaon", "Anneau du Pharaon", "🏺", "epic", 58, 28000, { xp: 10, gold: 15, crit: 6 }],
  ["u_cape_demon", "Cape du Duc Démon", "🦇", "legendary", 72, 52000, { str: 30, agi: 30, crit: 8, hp: 600 }],
  ["u_coeur_dragon", "Cœur du Dragon Ancestral", "❤️‍🔥", "legendary", 88, 120000, { str: 35, vit: 35, int: 35, hp: 1200, def: 60 }],
  ["u_couronne_monarque", "Couronne du Monarque des Ombres", "👑", "mythic", 95, 300000, { str: 50, agi: 50, vit: 50, int: 50, per: 50, xp: 15, crit: 10 }],
];
for (const [id, name, emoji, rar, lvl, price, st] of ACC_LIST) {
  ITEMS[id] = { id, name, emoji, type: "acc", rar, lvl, price, st, unique: id.startsWith("u_") };
}

/* [id, nom, emoji, prix, effet] */
const CONS_LIST = [
  ["potion_s", "Potion de Soin", "🧪", 25, { hp: 60 }],
  ["potion_m", "Potion de Soin Majeure", "🧪", 80, { hp: 180 }],
  ["potion_l", "Grande Potion de Soin", "🧪", 240, { hp: 450 }],
  ["potion_xl", "Potion de Soin Suprême", "🧪", 700, { hp: 1000 }],
  ["potion_xxl", "Potion de Soin Divine", "🧪", 2000, { hp: 2400 }],
  ["elixir_vie", "Élixir de Vie", "💖", 4500, { hpPct: 100 }],
  ["mana_s", "Fiole de Mana", "💙", 30, { mp: 40 }],
  ["mana_m", "Fiole de Mana Majeure", "💙", 100, { mp: 120 }],
  ["mana_l", "Grande Fiole de Mana", "💙", 300, { mp: 300 }],
  ["mana_xl", "Fiole de Mana Suprême", "💙", 800, { mp: 700 }],
  ["mana_xxl", "Fiole de Mana Divine", "💙", 1800, { mp: 1600 }],
  ["energy_s", "Boisson Énergisante", "⚡", 60, { energy: 20 }],
  ["energy_l", "Nectar de Vigueur", "🍯", 220, { energy: 60 }],
  ["phenix", "Plume de Phénix", "🪶", 3000, { revive: true }],
  ["cristal_xp", "Cristal d'Expérience", "💠", 800, { xpLv: 40 }],
  ["fruit_systeme", "Fruit du Système", "🍎", 5000, { points: 1 }],
  ["rune_oubli", "Rune d'Oubli", "🌀", 3000, { resetStats: true }],
];
for (const [id, name, emoji, price, use] of CONS_LIST) ITEMS[id] = { id, name, emoji, type: "use", rar: "common", price, use };

/* [id, nom, emoji, prix] */
const MAT_LIST = [
  ["slime_gel", "Gelée de Slime", "🟢", 4], ["rabbit_horn", "Corne de Lapin", "🦴", 6], ["wolf_fang", "Croc de Loup", "🐺", 9],
  ["goblin_ear", "Oreille de Gobelin", "👂", 8], ["crown_shard", "Éclat de Couronne", "👑", 60],
  ["spider_silk", "Soie d'Araignée", "🕸️", 22], ["venom_sac", "Glande Venimeuse", "☠️", 30], ["alpha_pelt", "Peau d'Alpha", "🐺", 28],
  ["goblin_totem", "Totem de Chaman", "🗿", 26], ["heartwood", "Cœur de Chêne", "🌳", 34], ["queen_eye", "Œil de la Reine", "👁️", 120],
  ["toad_gland", "Glande de Crapaud", "🐸", 40], ["ghoul_bone", "Os de Goule", "🦴", 46], ["wisp_dust", "Poussière de Feu Follet", "✨", 52],
  ["hydra_scale", "Écaille d'Hydre", "🐍", 60], ["swamp_herb", "Herbe des Marais", "🌿", 44], ["hydra_heart", "Cœur d'Hydre", "💚", 250],
  ["harpy_feather", "Plume de Harpie", "🪶", 90], ["troll_hide", "Peau de Troll", "🧌", 110], ["yeti_fur", "Fourrure de Yéti", "❄️", 120],
  ["ice_core", "Noyau de Givre", "🧊", 140], ["troll_tooth", "Défense du Roi Troll", "🦷", 450],
  ["crab_shell", "Carapace de Crabe", "🦀", 200], ["black_pearl", "Perle Noire", "⚫", 260], ["ghost_coin", "Pièce Spectrale", "🪙", 240],
  ["eel_fin", "Nageoire de Murène", "🐟", 210], ["kraken_ink", "Encre de Kraken", "🦑", 900],
  ["scorpion_sting", "Dard Royal", "🦂", 480], ["mummy_wrap", "Bandelette Maudite", "🧻", 520], ["djinn_essence", "Essence de Djinn", "🌀", 600],
  ["sphinx_gem", "Gemme du Sphinx", "💎", 650], ["pharaoh_mask", "Masque du Pharaon", "🎭", 1800],
  ["knight_shard", "Éclat d'Armure Déchue", "⚙️", 1100], ["vampire_fang", "Croc de Vampire", "🦇", 1200], ["dark_crystal", "Cristal Sombre", "🔮", 1400],
  ["gargoyle_stone", "Pierre de Gargouille", "🗿", 1300], ["demon_horn", "Corne de Duc Démon", "😈", 4000],
  ["wyvern_scale", "Écaille de Wyverne", "🐲", 3000], ["sky_shard", "Éclat Céleste", "🌤️", 3400], ["seraph_feather", "Plume de Séraphin", "🪽", 3800],
  ["void_core", "Noyau du Vide", "⚫", 3600], ["dragon_scale", "Écaille Draconique", "🐉", 9000],
  ["shadow_essence", "Essence d'Ombre", "🌑", 2500], ["bandit_badge", "Insigne de Bandit", "🏴‍☠️", 50],
];
for (const [id, name, emoji, price] of MAT_LIST) ITEMS[id] = { id, name, emoji, type: "mat", rar: "common", price };

/* ─────────────────────────── 6. DONNÉES : POUVOIRS ─────────────────────────── */
/* src : auto (classe de départ) | level (appris au niveau) | trainer (PNJ) | scroll (parchemin) | quest */
const SKILLS = {
  /* — Guerrier — */
  frappe: { name: "Frappe Puissante", emoji: "⚔️", cls: ["guerrier"], lvl: 1, mp: 6, cd: 0, type: "phys", mult: 1.6, src: "auto", desc: "Un coup lourd et précis." },
  coup_bouclier: { name: "Coup de Bouclier", emoji: "🛡️", cls: ["guerrier"], lvl: 4, mp: 8, cd: 3, type: "phys", mult: 1.0, fx: { stun: { chance: 70, turns: 1 } }, src: "trainer", cost: 150, desc: "Peut étourdir l'ennemi." },
  cri_guerre: { name: "Cri de Guerre", emoji: "📣", cls: ["guerrier"], lvl: 8, mp: 10, cd: 5, type: "support", mult: 0, fx: { buffAtk: { pct: 35, turns: 3 } }, src: "trainer", cost: 400, desc: "+35% d'attaque pendant 3 tours." },
  tourbillon: { name: "Tourbillon", emoji: "🌀", cls: ["guerrier"], lvl: 14, mp: 16, cd: 2, type: "phys", mult: 0.8, hits: 3, src: "level", desc: "3 frappes rotatives." },
  peau_fer: { name: "Peau de Fer", emoji: "🧱", cls: ["guerrier"], lvl: 20, mp: 14, cd: 5, type: "support", mult: 0, fx: { shield: { pct: 30 }, buffDef: { pct: 30, turns: 3 } }, src: "trainer", cost: 1800, desc: "Bouclier + défense accrue." },
  fureur: { name: "Fureur Berserk", emoji: "💢", cls: ["guerrier"], lvl: 28, mp: 25, cd: 4, type: "phys", mult: 3.0, fx: { recoil: 8 }, src: "level", desc: "Dégâts énormes, tu perds 8% PV max." },
  jugement: { name: "Jugement du Roc", emoji: "🪨", cls: ["guerrier"], lvl: 42, mp: 35, cd: 5, type: "phys", mult: 4.2, fx: { stun: { chance: 50, turns: 1 } }, src: "trainer", cost: 14000, desc: "Écrase l'ennemi, peut l'étourdir." },
  lame_titan: { name: "Lame du Titan", emoji: "⚡", cls: ["guerrier"], lvl: 60, mp: 60, cd: 6, type: "phys", mult: 6.5, pierce: 0.3, src: "scroll", desc: "Le coup ultime du Guerrier." },
  /* — Assassin — */
  lame_furtive: { name: "Lame Furtive", emoji: "🗡️", cls: ["assassin"], lvl: 1, mp: 6, cd: 0, type: "phys", mult: 1.5, critBonus: 25, src: "auto", desc: "+25% de chance de critique." },
  poison_vicieux: { name: "Poison Vicieux", emoji: "☠️", cls: ["assassin", "archer"], lvl: 4, mp: 9, cd: 3, type: "phys", mult: 0.8, fx: { dot: { kind: "poison", turns: 4, pct: 0.35 } }, src: "trainer", cost: 150, desc: "Empoisonne pendant 4 tours." },
  pas_ombre: { name: "Pas de l'Ombre", emoji: "💨", cls: ["assassin"], lvl: 8, mp: 10, cd: 4, type: "support", mult: 0, fx: { buffDodge: { pct: 60, turns: 2 } }, src: "trainer", cost: 400, desc: "+60% d'esquive pendant 2 tours." },
  danse_lames: { name: "Danse des Lames", emoji: "🌪️", cls: ["assassin"], lvl: 14, mp: 18, cd: 2, type: "phys", mult: 0.65, hits: 4, src: "level", desc: "4 coups rapides." },
  saignee: { name: "Saignée", emoji: "🩸", cls: ["assassin", "guerrier"], lvl: 20, mp: 14, cd: 3, type: "phys", mult: 1.0, fx: { dot: { kind: "bleed", turns: 4, pct: 0.4 } }, src: "trainer", cost: 1800, desc: "Saignement sur 4 tours." },
  execution: { name: "Exécution", emoji: "⚰️", cls: ["assassin"], lvl: 30, mp: 24, cd: 4, type: "phys", mult: 2.2, exec: 35, src: "level", desc: "Dégâts x1.8 si l'ennemi a moins de 35% PV." },
  mille_coupures: { name: "Mille Coupures", emoji: "✨", cls: ["assassin"], lvl: 44, mp: 40, cd: 5, type: "phys", mult: 0.6, hits: 8, src: "trainer", cost: 15000, desc: "8 entailles foudroyantes." },
  lame_dimension: { name: "Lame Dimensionnelle", emoji: "🌌", cls: ["assassin"], lvl: 60, mp: 55, cd: 6, type: "phys", mult: 6.0, pierce: 0.5, src: "scroll", desc: "Tranche l'espace lui-même." },
  /* — Mage — */
  boule_feu: { name: "Boule de Feu", emoji: "🔥", cls: ["mage"], lvl: 1, mp: 8, cd: 0, type: "magic", mult: 1.7, fx: { dot: { kind: "burn", turns: 2, pct: 0.2 } }, src: "auto", desc: "Brûle l'ennemi." },
  eclair: { name: "Éclair", emoji: "⚡", cls: ["mage"], lvl: 4, mp: 10, cd: 2, type: "magic", mult: 1.5, fx: { stun: { chance: 30, turns: 1 } }, src: "trainer", cost: 150, desc: "30% de chance d'étourdir." },
  lance_glace: { name: "Lance de Glace", emoji: "❄️", cls: ["mage"], lvl: 8, mp: 12, cd: 2, type: "magic", mult: 1.6, fx: { weaken: { pct: 25, turns: 3 } }, src: "trainer", cost: 400, desc: "Réduit l'attaque ennemie de 25%." },
  soin: { name: "Soin Mineur", emoji: "💚", cls: ["mage", "archer", "guerrier", "assassin"], lvl: 12, mp: 15, cd: 3, type: "support", mult: 0, fx: { heal: { mag: 2.2 } }, src: "trainer", cost: 900, desc: "Restaure des PV selon ta magie." },
  barriere: { name: "Barrière Arcanique", emoji: "🔮", cls: ["mage"], lvl: 18, mp: 20, cd: 5, type: "support", mult: 0, fx: { shield: { pct: 35 } }, src: "trainer", cost: 1500, desc: "Bouclier = 35% des PV max." },
  drain_ame: { name: "Drain d'Âme", emoji: "👻", cls: ["mage"], lvl: 28, mp: 24, cd: 3, type: "magic", mult: 2.0, drain: 0.5, src: "level", desc: "Vole 50% des dégâts en PV." },
  meteore: { name: "Météore", emoji: "☄️", cls: ["mage"], lvl: 42, mp: 45, cd: 5, type: "magic", mult: 4.5, fx: { dot: { kind: "burn", turns: 3, pct: 0.25 } }, src: "trainer", cost: 14000, desc: "Pluie de feu céleste." },
  tempete: { name: "Tempête Arcanique", emoji: "🌩️", cls: ["mage"], lvl: 60, mp: 70, cd: 6, type: "magic", mult: 7.0, pierce: 0.3, src: "scroll", desc: "Le sort ultime du Mage." },
  /* — Archer — */
  tir_per: { name: "Tir Perçant", emoji: "🎯", cls: ["archer"], lvl: 1, mp: 6, cd: 0, type: "phys", mult: 1.5, pierce: 0.4, src: "auto", desc: "Ignore 40% de la défense." },
  pluie: { name: "Pluie de Flèches", emoji: "🌧️", cls: ["archer"], lvl: 6, mp: 14, cd: 2, type: "phys", mult: 0.8, hits: 3, src: "trainer", cost: 250, desc: "3 flèches d'un coup." },
  oeil_faucon: { name: "Œil de Faucon", emoji: "🦅", cls: ["archer"], lvl: 14, mp: 12, cd: 5, type: "support", mult: 0, fx: { buffCrit: { pct: 30, turns: 4 } }, src: "trainer", cost: 900, desc: "+30% de critique pendant 4 tours." },
  tir_etourdissant: { name: "Tir Étourdissant", emoji: "💫", cls: ["archer"], lvl: 20, mp: 16, cd: 4, type: "phys", mult: 1.2, fx: { stun: { chance: 55, turns: 1 } }, src: "level", desc: "55% de chance d'étourdir." },
  salve: { name: "Salve Explosive", emoji: "💥", cls: ["archer"], lvl: 30, mp: 28, cd: 3, type: "phys", mult: 1.8, hits: 2, src: "trainer", cost: 6000, desc: "2 flèches explosives." },
  fleche_vent: { name: "Flèche du Vent", emoji: "🌬️", cls: ["archer"], lvl: 44, mp: 40, cd: 5, type: "phys", mult: 4.5, pierce: 0.6, src: "trainer", cost: 15000, desc: "Transperce presque tout." },
  pluie_etoiles: { name: "Pluie d'Étoiles", emoji: "🌠", cls: ["archer"], lvl: 60, mp: 60, cd: 6, type: "phys", mult: 1.2, hits: 6, src: "scroll", desc: "Six flèches célestes." },
  /* — Universels / Solo Leveling — */
  souffle_vie: { name: "Souffle de Vie", emoji: "🌿", cls: null, lvl: 10, mp: 20, cd: 4, type: "support", mult: 0, fx: { healPct: 25 }, src: "quest", desc: "Restaure 25% des PV max." },
  extraction: { name: "Extraction d'Ombres", emoji: "🌑", cls: null, lvl: 20, mp: 0, cd: 0, type: "passive", mult: 0, src: "quest", desc: "Passif : extrait l'ombre des ennemis vaincus." },
  commandement: { name: "Commandement des Ombres", emoji: "👥", cls: null, lvl: 40, mp: 30, cd: 5, type: "support", mult: 0, fx: { shadowRage: 3 }, src: "quest", desc: "Tes ombres frappent avec 3x plus de puissance ce tour." },
  domaine: { name: "Domaine du Monarque", emoji: "👑", cls: null, lvl: 80, mp: 80, cd: 8, type: "magic", mult: 5.0, fx: { buffAtk: { pct: 40, turns: 4 }, buffDef: { pct: 40, turns: 4 } }, src: "quest", desc: "Frappe + augmente attaque et défense." },
};
for (const [id, sk] of Object.entries(SKILLS)) {
  sk.id = id;
  if (sk.src === "scroll") ITEMS[`sc_${id}`] = { id: `sc_${id}`, name: `Parchemin : ${sk.name}`, emoji: "📜", type: "scroll", rar: "epic", price: 8000, skill: id };
}

/* Statuts affichés */
const STATUS = {
  burn: { e: "🔥", n: "Brûlure" }, poison: { e: "☠️", n: "Poison" }, bleed: { e: "🩸", n: "Saignement" },
  stun: { e: "💫", n: "Étourdi" }, atkUp: { e: "📈", n: "Rage" }, defUp: { e: "🛡️", n: "Défense+" },
  dodgeUp: { e: "💨", n: "Esquive+" }, critUp: { e: "🎯", n: "Précision+" }, weaken: { e: "📉", n: "Affaibli" },
};

/* Attaques des ennemis */
const MOVES = {
  attaque: { name: "Attaque", mult: 1.0 },
  morsure: { name: "Morsure", mult: 1.15 },
  griffes: { name: "Griffes", mult: 0.65, hits: 2 },
  charge: { name: "Charge", mult: 1.5 },
  ecrasement: { name: "Écrasement", mult: 1.8, stunP: 25 },
  crachat: { name: "Crachat Toxique", mult: 0.8, dot: { kind: "poison", turns: 3, pct: 0.3 } },
  boule: { name: "Projectile Magique", mult: 1.3 },
  feu: { name: "Souffle de Feu", mult: 1.5, dot: { kind: "burn", turns: 2, pct: 0.25 } },
  givre: { name: "Souffle de Givre", mult: 1.3, weaken: { turns: 2, pct: 20 } },
  drain: { name: "Drain Vital", mult: 1.0, drain: 0.8 },
  rugissement: { name: "Rugissement", mult: 0, selfAtk: { turns: 3, pct: 30 } },
  regen: { name: "Régénération", mult: 0, healSelf: 0.12 },
  coup_bas: { name: "Coup Bas", mult: 1.25 },
  vol: { name: "Vol à la Tire", mult: 0.7, steal: 0.05 },
  maudire: { name: "Malédiction", mult: 0.5, weaken: { turns: 3, pct: 25 } },
  lacerer: { name: "Lacération", mult: 0.9, dot: { kind: "bleed", turns: 3, pct: 0.3 } },
  tempete: { name: "Tempête", mult: 1.9 },
  frenesie: { name: "Frénésie", mult: 0.55, hits: 4 },
};
const ARCH = {
  balanced: { hp: 1.0, atk: 1.0, def: 1.0, spd: 1.0, xp: 1.0, dodge: 3 },
  brute: { hp: 1.2, atk: 1.12, def: 1.0, spd: 0.8, xp: 1.1, dodge: 0 },
  fast: { hp: 0.8, atk: 1.0, def: 0.7, spd: 1.4, xp: 1.0, dodge: 12 },
  tank: { hp: 1.5, atk: 0.8, def: 1.5, spd: 0.6, xp: 1.15, dodge: 0 },
  caster: { hp: 0.8, atk: 1.2, def: 0.6, spd: 1.0, xp: 1.1, dodge: 4 },
};

/* ─────────────────────────── 7. DONNÉES : MONSTRES ─────────────────────────── */
/* [id, nom, emoji, zone, niveau, archétype, attaques, butin[[objet, %, min, max]]] */
const MON_LIST = [
  /* Plaine d'Aubépine */
  ["slime", "Slime Vert", "🟢", "aubepine", 1, "balanced", ["attaque", "charge"], [["slime_gel", 70, 1, 2], ["potion_s", 6, 1, 1]]],
  ["lapin_corne", "Lapin Cornu", "🐇", "aubepine", 2, "fast", ["charge", "attaque"], [["rabbit_horn", 60, 1, 2]]],
  ["loup_gris", "Loup Gris", "🐺", "aubepine", 3, "fast", ["morsure", "griffes"], [["wolf_fang", 60, 1, 2], ["potion_s", 6, 1, 1]]],
  ["gobelin", "Gobelin Éclaireur", "👺", "aubepine", 4, "balanced", ["attaque", "coup_bas"], [["goblin_ear", 65, 1, 2], ["acc_cuivre", 3, 1, 1]]],
  /* Forêt des Murmures (Pierregué) */
  ["araignee", "Araignée Géante", "🕷️", "pierregue", 8, "fast", ["morsure", "crachat"], [["spider_silk", 60, 1, 2], ["venom_sac", 35, 1, 1]]],
  ["loup_alpha", "Loup Alpha", "🐺", "pierregue", 9, "brute", ["morsure", "lacerer", "rugissement"], [["alpha_pelt", 55, 1, 1], ["potion_m", 8, 1, 1]]],
  ["gobelin_chaman", "Gobelin Chaman", "🧙", "pierregue", 10, "caster", ["boule", "maudire"], [["goblin_totem", 55, 1, 2], ["mana_s", 12, 1, 2]]],
  ["ent_corrompu", "Ent Corrompu", "🌳", "pierregue", 11, "tank", ["ecrasement", "attaque", "regen"], [["heartwood", 55, 1, 2]]],
  /* Marais de Brume (Brumeval) */
  ["crapaud", "Crapaud Toxique", "🐸", "brumeval", 16, "balanced", ["crachat", "charge"], [["toad_gland", 60, 1, 2], ["swamp_herb", 30, 1, 2]]],
  ["goule", "Goule", "🧟", "brumeval", 17, "brute", ["lacerer", "morsure", "drain"], [["ghoul_bone", 60, 1, 2]]],
  ["feu_follet", "Feu Follet", "👻", "brumeval", 18, "caster", ["feu", "boule"], [["wisp_dust", 55, 1, 2], ["swamp_herb", 25, 1, 1], ["mana_m", 10, 1, 1]]],
  ["hydre_mineure", "Hydre Mineure", "🐍", "brumeval", 20, "brute", ["morsure", "crachat", "frenesie"], [["hydra_scale", 55, 1, 2], ["potion_l", 8, 1, 1]]],
  /* Falaises de Givre (Hautefalaise) */
  ["harpie", "Harpie", "🦅", "hautefalaise", 26, "fast", ["griffes", "frenesie"], [["harpy_feather", 60, 1, 2]]],
  ["troll_roches", "Troll des Roches", "🧌", "hautefalaise", 28, "brute", ["ecrasement", "attaque", "regen"], [["troll_hide", 55, 1, 2]]],
  ["yeti", "Yéti", "🦍", "hautefalaise", 29, "tank", ["ecrasement", "givre", "rugissement"], [["yeti_fur", 55, 1, 2]]],
  ["golem_givre", "Golem de Givre", "🧊", "hautefalaise", 31, "tank", ["givre", "ecrasement"], [["ice_core", 55, 1, 2], ["potion_l", 8, 1, 1]]],
  /* Côte d'Écume (Port-Écume) */
  ["crabe_geant", "Crabe Géant", "🦀", "portecume", 38, "tank", ["ecrasement", "attaque"], [["crab_shell", 60, 1, 2]]],
  ["sirene_noire", "Sirène Noire", "🧜", "portecume", 40, "caster", ["boule", "maudire", "drain"], [["black_pearl", 45, 1, 1], ["mana_l", 10, 1, 1]]],
  ["pirate_spectral", "Pirate Spectral", "☠️", "portecume", 41, "brute", ["coup_bas", "lacerer", "vol"], [["ghost_coin", 60, 1, 3]]],
  ["murene", "Murène Électrique", "🐟", "portecume", 42, "fast", ["morsure", "frenesie"], [["eel_fin", 60, 1, 2]]],
  /* Désert des Cendres (Sablefeu) */
  ["scorpion", "Scorpion Royal", "🦂", "sablefeu", 50, "fast", ["crachat", "griffes", "charge"], [["scorpion_sting", 55, 1, 2]]],
  ["momie", "Momie Maudite", "🧻", "sablefeu", 52, "brute", ["maudire", "ecrasement", "drain"], [["mummy_wrap", 60, 1, 2]]],
  ["djinn", "Djinn Capricieux", "🧞", "sablefeu", 54, "caster", ["feu", "tempete", "boule"], [["djinn_essence", 55, 1, 1], ["mana_xl", 8, 1, 1]]],
  ["sphinx", "Sphinx Gardien", "🦁", "sablefeu", 56, "tank", ["ecrasement", "griffes", "rugissement"], [["sphinx_gem", 50, 1, 1], ["potion_xl", 8, 1, 1]]],
  /* Forêt d'Ombre (Ombrelune) */
  ["chevalier_dechu", "Chevalier Déchu", "⚔️", "ombrelune", 64, "brute", ["coup_bas", "ecrasement", "maudire"], [["knight_shard", 60, 1, 2]]],
  ["vampire", "Vampire", "🧛", "ombrelune", 66, "fast", ["drain", "griffes", "morsure"], [["vampire_fang", 55, 1, 2]]],
  ["liche_mineure", "Liche Mineure", "💀", "ombrelune", 68, "caster", ["boule", "maudire", "tempete"], [["dark_crystal", 55, 1, 2], ["mana_xl", 10, 1, 1]]],
  ["gargouille", "Gargouille", "🗿", "ombrelune", 70, "tank", ["ecrasement", "griffes"], [["gargoyle_stone", 55, 1, 2]]],
  /* Terres Célestes (Havre-Céleste) */
  ["wyverne", "Wyverne", "🐲", "havre", 80, "fast", ["feu", "frenesie", "morsure"], [["wyvern_scale", 55, 1, 2]]],
  ["golem_celeste", "Golem Céleste", "🛡️", "havre", 82, "tank", ["ecrasement", "tempete"], [["sky_shard", 55, 1, 2]]],
  ["seraphin", "Séraphin Corrompu", "👼", "havre", 85, "caster", ["tempete", "maudire", "drain"], [["seraph_feather", 55, 1, 2], ["mana_xxl", 8, 1, 1]]],
  ["chevalier_vide", "Chevalier du Vide", "🌑", "havre", 88, "brute", ["coup_bas", "ecrasement", "drain"], [["void_core", 55, 1, 2], ["potion_xxl", 8, 1, 1]]],
];
const MONSTERS = {};
for (const [id, name, emoji, zone, lvl, arch, moves, drops] of MON_LIST) {
  MONSTERS[id] = { id, name, emoji, zone, lvl, arch, moves, drops };
}

/* Boss : [id, nom, emoji, zone, niveau, archétype, attaques, butin] */
const BOSS_LIST = [
  ["roi_gobelin", "Roi Gobelin", "👑", "aubepine", 7, "brute", ["ecrasement", "rugissement", "coup_bas"], [["u_couronne_gobelin", 60, 1, 1], ["crown_shard", 100, 1, 2], ["potion_m", 100, 2, 3]]],
  ["reine_araignee", "Reine Arachnide", "🕸️", "pierregue", 14, "fast", ["crachat", "frenesie", "morsure"], [["u_griffes_reine", 55, 1, 1], ["queen_eye", 100, 1, 2], ["potion_l", 100, 1, 2]]],
  ["hydre_marais", "Hydre Ancienne des Marais", "🐉", "brumeval", 24, "brute", ["morsure", "crachat", "frenesie", "rugissement"], [["u_amulette_hydre", 55, 1, 1], ["hydra_heart", 100, 1, 2], ["potion_l", 100, 2, 3]]],
  ["roi_troll", "Roi Troll", "🧌", "hautefalaise", 35, "brute", ["ecrasement", "rugissement", "regen"], [["u_ceinture_troll", 55, 1, 1], ["troll_tooth", 100, 1, 2], ["potion_xl", 100, 2, 3]]],
  ["kraken", "Kraken Juvénile", "🦑", "portecume", 48, "tank", ["ecrasement", "frenesie", "givre"], [["u_pendentif_kraken", 55, 1, 1], ["kraken_ink", 100, 1, 2], ["sc_tempete", 12, 1, 1]]],
  ["pharaon", "Pharaon Maudit", "🏺", "sablefeu", 62, "caster", ["maudire", "tempete", "drain", "rugissement"], [["u_anneau_pharaon", 55, 1, 1], ["pharaoh_mask", 100, 1, 2], ["sc_lame_titan", 12, 1, 1]]],
  ["duc_demon", "Duc Démon", "😈", "ombrelune", 76, "brute", ["feu", "ecrasement", "drain", "rugissement"], [["u_cape_demon", 55, 1, 1], ["demon_horn", 100, 1, 2], ["sc_lame_dimension", 12, 1, 1], ["sc_pluie_etoiles", 12, 1, 1]]],
  ["dragon_ancestral", "Dragon Ancestral", "🐲", "havre", 95, "brute", ["feu", "ecrasement", "frenesie", "rugissement", "tempete"], [["u_coeur_dragon", 55, 1, 1], ["dragon_scale", 100, 2, 3], ["elixir_vie", 60, 1, 2]]],
];
for (const [id, name, emoji, zone, lvl, arch, moves, drops] of BOSS_LIST) {
  MONSTERS[id] = { id, name, emoji, zone, lvl, arch, moves, drops, boss: true };
}
/* Boss final secret */
MONSTERS.roi_ombres = {
  id: "roi_ombres", name: "Roi des Ombres", emoji: "🌑", zone: "havre", lvl: 100, arch: "caster", boss: true, secret: true,
  moves: ["tempete", "drain", "maudire", "ecrasement", "rugissement"],
  drops: [["u_couronne_monarque", 70, 1, 1], ["shadow_essence", 100, 2, 4], ["elixir_vie", 100, 2, 3]],
};

/* Bandits */
const BANDIT_TYPES = {
  voleur: { id: "voleur", name: "Voleur des Chemins", emoji: "🥷", arch: "fast", moves: ["vol", "coup_bas", "attaque"], drops: [["bandit_badge", 70, 1, 2]] },
  brigand: { id: "brigand", name: "Brigand Brutal", emoji: "🪓", arch: "brute", moves: ["charge", "ecrasement", "attaque"], drops: [["bandit_badge", 70, 1, 2]] },
  arbaletrier: { id: "arbaletrier", name: "Arbalétrier Renégat", emoji: "🏹", arch: "caster", moves: ["boule", "vol", "coup_bas"], drops: [["bandit_badge", 70, 1, 2]] },
  chef_bande: { id: "chef_bande", name: "Chef de Bande", emoji: "😠", arch: "brute", moves: ["ecrasement", "vol", "rugissement", "coup_bas"], drops: [["bandit_badge", 100, 3, 5]], boss: true },
};
for (const b of Object.values(BANDIT_TYPES)) b.bandit = true;

/* ─────────────────────────── 8. DONNÉES : VILLAGES ─────────────────────────── */
const VILLAGES = [
  { id: "aubepine", name: "Aubépine", emoji: "🌾", zone: "Plaine d'Aubépine", minLvl: 1, boss: "roi_gobelin",
    desc: "Un paisible village de fermiers, au bord d'une plaine infestée de slimes et de gobelins.",
    arrive: "Les champs dorés ondulent sous le vent. Des enfants courent entre les épouvantails." },
  { id: "pierregue", name: "Pierregué", emoji: "🌲", zone: "Forêt des Murmures", minLvl: 8, boss: "reine_araignee",
    desc: "Village de bûcherons niché sous des arbres immenses. On y entend des murmures la nuit.",
    arrive: "L'odeur de résine te saisit. Au loin, des toiles gigantesques scintillent entre les troncs." },
  { id: "brumeval", name: "Brumeval", emoji: "🌫️", zone: "Marais de Brume", minLvl: 16, boss: "hydre_marais",
    desc: "Des maisons sur pilotis au-dessus d'un marais brumeux. Les habitants y gardent un lourd secret.",
    arrive: "La brume épaisse avale tes pas. Des lanternes vertes dansent au-dessus de l'eau noire." },
  { id: "hautefalaise", name: "Hautefalaise", emoji: "🏔️", zone: "Falaises de Givre", minLvl: 26, boss: "roi_troll",
    desc: "Forteresse de montagne battue par le blizzard. Mineurs et chasseurs y défient le froid.",
    arrive: "Le vent glacé fouette ton visage. Les remparts de pierre grise se dressent dans la neige." },
  { id: "portecume", name: "Port-Écume", emoji: "⚓", zone: "Côte d'Écume", minLvl: 38, boss: "kraken",
    desc: "Grand port de commerce hanté par des navires fantômes et des monstres des profondeurs.",
    arrive: "Les mouettes crient, les cordages grincent. Une cloche sonne au loin, sans aucun navire en vue." },
  { id: "sablefeu", name: "Sablefeu", emoji: "🏜️", zone: "Désert des Cendres", minLvl: 50, boss: "pharaon",
    desc: "Oasis fortifiée au cœur d'un désert de cendres, sous l'ombre d'une pyramide maudite.",
    arrive: "La chaleur écrase l'air. Des dunes rouges s'étendent à l'infini autour des palmiers." },
  { id: "ombrelune", name: "Ombrelune", emoji: "🌙", zone: "Forêt d'Ombre", minLvl: 64, boss: "duc_demon",
    desc: "Cité éternellement nocturne. Ici, les vivants et les morts se croisent sans se saluer.",
    arrive: "Aucune étoile, mais une lune pâle suit tes pas. Les ombres s'étirent comme pour te saluer." },
  { id: "havre", name: "Havre-Céleste", emoji: "☁️", zone: "Terres Célestes", minLvl: 80, boss: "dragon_ancestral",
    desc: "Cité flottante au-dessus des nuages, dernier bastion avant les terres des dragons.",
    arrive: "Tu marches sur les nuages. Sous tes pieds, le monde n'est plus qu'une carte lointaine." },
];
const VILLAGE = {};
VILLAGES.forEach((v, i) => { v.idx = i; VILLAGE[v.id] = v; });

/* ─────────────────────────── 9. DONNÉES : PNJ ─────────────────────────── */
/* role : maitre | aubergiste | marchand | forgeron | garde | mystique */
const NPC_LIST = [
  /* Aubépine */
  { id: "roland", name: "Capitaine Roland", emoji: "🛡️", village: "aubepine", role: "maitre",
    intro: "Un vétéran cicatrisé te toise. « Un nouveau Joueur, hein ? Le Système t'a choisi... Prouve-moi que tu n'es pas un fardeau. »",
    lines: ["« Un bon guerrier connaît ses limites. Un grand guerrier les repousse. »", "« Entraîne-toi chaque jour. Le Système récompense les persévérants. »", "« Si un camarade tombe, on ne l'abandonne jamais. »"],
    quests: ["q_roland_1", "q_roland_2"], teach: ["coup_bouclier", "poison_vicieux", "eclair"] },
  { id: "mara", name: "Mara l'Aubergiste", emoji: "🍲", village: "aubepine", role: "aubergiste",
    intro: "Une femme rondelette t'accueille d'un grand sourire. « Entre, mon grand ! Un lit et un ragoût, ça te remet un héros sur pied ! »",
    lines: ["« Mon ragoût de sanglier guérit tout, même les chagrins. »", "« Les bandits rôdent sur la route... fais attention. »", "« Repose-toi avant de repartir, le monde n'ira pas plus vite. »"],
    quests: ["q_mara_1"] },
  { id: "bram", name: "Bram le Forgeron", emoji: "🔨", village: "aubepine", role: "forgeron",
    intro: "Un colosse en tablier de cuir fait résonner son marteau. « Du fer, du feu, du talent. Tu as les deux premiers ? »",
    lines: ["« Une bonne arme change un combat. Une arme +10 change une vie. »", "« Rapporte-moi des matériaux et je te ferai quelque chose de beau. »"],
    quests: ["q_bram_1"] },
  { id: "lila", name: "Lila la Marchande", emoji: "🧺", village: "aubepine", role: "marchand",
    intro: "Une jeune marchande ajuste son étal. « Potions, bijoux, rumeurs... j'ai de tout ! Surtout des rumeurs. »",
    lines: ["« On dit qu'un Joueur légendaire a vaincu un dieu de l'ombre... »", "« Les prix sont justes. Pour toi, peut-être un peu moins. »"],
    quests: ["q_lila_1"] },
  /* Pierregué */
  { id: "sylve", name: "Maître Sylve", emoji: "🏹", village: "pierregue", role: "maitre",
    intro: "Une silhouette tombe d'un arbre sans un bruit. « Chut. La forêt écoute. Tu veux apprendre à chasser ? Alors tais-toi et observe. »",
    lines: ["« Le silence est la meilleure des armes. »", "« Chaque pouvoir s'apprend, mais la maîtrise se mérite. »"],
    quests: ["q_sylve_1", "q_sylve_2"], teach: ["cri_guerre", "pas_ombre", "lance_glace", "pluie"] },
  { id: "hilda", name: "Hilda la Bûcheronne", emoji: "🪓", village: "pierregue", role: "garde",
    intro: "Une géante rousse plante sa hache dans un tronc. « Les arbres deviennent fous. Ça tombe bien, j'ai besoin de bras. »",
    lines: ["« Les Ents n'étaient pas comme ça avant... quelque chose les corrompt. »", "« Du bois, du muscle, de la patience. Voilà mon secret. »"],
    quests: ["q_hilda_1", "q_hilda_2"] },
  { id: "gorin", name: "Gorin le Colporteur", emoji: "🎒", village: "pierregue", role: "marchand",
    intro: "Un petit homme plié sous un énorme sac s'incline. « Gorin, colporteur et messager ! Je vais partout, je connais tout le monde ! »",
    lines: ["« Les routes sont longues, mais les bourses sont lourdes. »", "« J'ai un colis à livrer... mais mes jambes ne suivent plus. »"],
    quests: ["q_gorin_1"] },
  { id: "ysolde", name: "Ysolde la Voyante", emoji: "🔮", village: "pierregue", role: "mystique",
    intro: "Une vieille femme aux yeux laiteux sourit. « Je t'attendais, Joueur. Les ombres m'ont parlé de toi. »",
    lines: ["« Tu portes une lumière étrange, jeune Joueur. Certains la craindront. »", "« L'avenir est un fleuve, pas une pierre. »"],
    quests: ["q_ysolde_1"] },
  /* Brumeval */
  { id: "maelis", name: "Sœur Maëlis", emoji: "💚", village: "brumeval", role: "maitre",
    intro: "Une prêtresse en robe verte pose une main sur ton épaule. « Que la lumière te garde. Les blessés sont nombreux ici. »",
    lines: ["« Guérir est un art. Survivre en est un autre. »", "« Même dans le marais, la vie trouve son chemin. »"],
    quests: ["q_maelis_1", "q_maelis_2"], teach: ["soin", "oeil_faucon", "barriere", "peau_fer", "saignee"] },
  { id: "orik", name: "Orik le Pêcheur", emoji: "🎣", village: "brumeval", role: "marchand",
    intro: "Un pêcheur édenté lève sa canne. « Chut, tu vas faire fuir les poissons ! ...Ah, un voyageur. Assieds-toi donc. »",
    lines: ["« Le marais avale tout. Même les secrets. »", "« Y'a des choses dans l'eau qui ne devraient pas exister. »"],
    quests: ["q_orik_1"] },
  { id: "venn", name: "Capitaine Venn", emoji: "⚔️", village: "brumeval", role: "garde",
    intro: "Une garde au regard d'acier t'arrête. « Identité ? ...Un Joueur. Bien. J'ai du travail pour quelqu'un comme toi. »",
    lines: ["« Les bandits du marais connaissent chaque passage. Pas nous. »", "« L'Hydre est née de la peur des villageois. Ou l'inverse. »"],
    quests: ["q_venn_1", "q_venn_2"] },
  { id: "masque", name: "L'Inconnu Masqué", emoji: "🎭", village: "brumeval", role: "mystique", minLvl: 18,
    intro: "Une silhouette masquée émerge de la brume. « Tu as la marque du Système... Je peux t'offrir un pouvoir interdit. Si tu le mérites. »",
    lines: ["« Les morts ne sont pas finis. Ils attendent un maître. »", "« Un jour, une armée entière répondra à ton appel. »"],
    quests: ["q_masque_1", "q_masque_2"] },
  /* Hautefalaise */
  { id: "torvald", name: "Ancien Torvald", emoji: "🧓", village: "hautefalaise", role: "maitre",
    intro: "Un vieillard barbu aux mains de pierre te jauge. « Peu survivent ici. Si tu es encore debout, c'est que tu as du cran. »",
    lines: ["« Le froid forge les hommes. Ou les brise. »", "« Apprends à frapper avant que le Roi Troll ne t'apprenne à tomber. »"],
    quests: ["q_torvald_1", "q_torvald_2"], teach: ["salve"] },
  { id: "freya", name: "Freya la Chasseuse", emoji: "🏔️", village: "hautefalaise", role: "garde",
    intro: "Une chasseuse drapée de fourrures éclate de rire. « Un nouveau ? Les yétis vont t'adorer. Surtout pour le dîner. »",
    lines: ["« Les portails se multiplient. Le monde change. »", "« J'ai vu une lueur rouge dans la neige. Évite-la... ou fonce. »"],
    quests: ["q_freya_1", "q_freya_2"] },
  { id: "hakon", name: "Håkon le Mineur", emoji: "⛏️", village: "hautefalaise", role: "marchand",
    intro: "Un nain couvert de suie sort d'un tunnel. « Des cristaux ! Des tonnes de cristaux ! Mais les golems les gardent. »",
    lines: ["« La mine est riche, mais elle est hantée par le givre. »", "« Un bon mineur n'a pas peur du noir. »"],
    quests: ["q_hakon_1"] },
  { id: "brunhild", name: "Brunhild l'Armurière", emoji: "🛠️", village: "hautefalaise", role: "forgeron",
    intro: "Une armurière au bras de fer te toise. « Tes équipements sont pitoyables. Rapporte-moi de quoi les améliorer. »",
    lines: ["« La peau de troll fait une armure incroyable. »", "« Une armure bien forgée vaut mieux qu'un sermon. »"],
    quests: ["q_brun_1"] },
  /* Port-Écume */
  { id: "maree", name: "Capitaine Marée", emoji: "⚓", village: "portecume", role: "maitre",
    intro: "Un capitaine borgne te salue en rotant. « Un Joueur ! Les mers sont pleines de monstres, et mes caisses de rhum sont vides. »",
    lines: ["« La mer ne pardonne pas. Mais elle récompense les audacieux. »", "« J'ai vu le Kraken... il m'a regardé. Il sourit. »"],
    quests: ["q_maree_1", "q_maree_2"], teach: ["jugement", "meteore", "fleche_vent", "mille_coupures"] },
  { id: "perle", name: "Perle la Plongeuse", emoji: "🐚", village: "portecume", role: "marchand",
    intro: "Une plongeuse trempée sourit, une perle noire entre les doigts. « Elles se cachent dans les épaves... gardées par des sirènes. »",
    lines: ["« Plus on plonge profond, plus c'est beau. Et dangereux. »", "« Les perles noires portent chance. Ou malheur. »"],
    quests: ["q_perle_1"] },
  { id: "bosco", name: "Bosco le Marchand", emoji: "⚖️", village: "portecume", role: "marchand",
    intro: "Un marchand rondouillard compte ses pièces. « Ah ! Un client ! Tout est légal ici... ou presque. »",
    lines: ["« Les bandits volent mes cargaisons. Je veux des têtes ! Enfin, des insignes. »", "« Un bon commerçant sait quand fermer les yeux. »"],
    quests: ["q_bosco_1"] },
  { id: "naia", name: "Naïa l'Érudite", emoji: "📚", village: "portecume", role: "mystique",
    intro: "Une érudite lève le nez d'un grimoire poussiéreux. « Tu portes l'aura des ombres. Fascinant. J'ai des livres sur ce sujet. »",
    lines: ["« Le Système n'est pas une malédiction. C'est un test. »", "« Les ombres obéissent à celui qui ne les craint pas. »"],
    quests: ["q_naia_1"] },
  /* Sablefeu */
  { id: "amon", name: "Amon le Nomade", emoji: "🐪", village: "sablefeu", role: "maitre",
    intro: "Un nomade enturbanné te tend une gourde. « L'eau d'abord, les questions ensuite. Le désert tue les impolis. »",
    lines: ["« Le sable garde tout : trésors, secrets, ossements. »", "« Le Pharaon dort... mais plus pour longtemps. »"],
    quests: ["q_amon_1", "q_amon_2"] },
  { id: "zara", name: "Zara l'Alchimiste", emoji: "⚗️", village: "sablefeu", role: "marchand",
    intro: "Une alchimiste aux yeux brillants agite une fiole fumante. « Tu tombes bien ! J'ai besoin d'un cobaye. Volontaire, bien sûr. »",
    lines: ["« Tout est poison, tout est remède. C'est une question de dose. »", "« Les djinns sont des cobayes parfaits... quand ils coopèrent. »"],
    quests: ["q_zara_1", "q_zara_2"] },
  { id: "khet", name: "Khet le Gardien", emoji: "🏛️", village: "sablefeu", role: "garde",
    intro: "Un gardien aux bras croisés bloque la porte du temple. « Personne ne passe. Sauf... un Joueur, peut-être. »",
    lines: ["« Des bandits pillent les caravanes. Les dunes sont leur royaume. »", "« Le temple veille sur ceux qui le méritent. »"],
    quests: ["q_khet_1"] },
  /* Ombrelune */
  { id: "vesper", name: "Dame Vesper", emoji: "🦇", village: "ombrelune", role: "maitre",
    intro: "Une aristocrate pâle sourit, révélant des crocs. « Un Joueur vivant à Ombrelune ? Comme c'est rafraîchissant. »",
    lines: ["« L'éternité est ennuyeuse. Distrais-moi. »", "« Le Duc Démon s'impatiente. Moi aussi. »"],
    quests: ["q_vesper_1", "q_vesper_2"] },
  { id: "corbin", name: "Corbin le Fossoyeur", emoji: "⚰️", village: "ombrelune", role: "marchand",
    intro: "Un homme voûté creuse en silence. « Les morts sont de bons clients. Ils ne se plaignent jamais. »",
    lines: ["« Ici, les tombes se vident toutes seules. »", "« J'ai enterré beaucoup d'amis. Certains sont revenus. »"],
    quests: ["q_corbin_1"] },
  { id: "ilyas", name: "Ilyas le Chevalier", emoji: "⚜️", village: "ombrelune", role: "garde",
    intro: "Un chevalier en armure noire s'incline. « Je suis le dernier de l'Ordre. Aide-moi à garder la cité. »",
    lines: ["« L'honneur d'un chevalier se mesure à ceux qu'il protège. »", "« J'ai vu des héros tomber. J'aurais voulu être là. »"],
    quests: ["q_ilyas_1", "q_ilyas_2"] },
  { id: "selene", name: "Sélène la Mystique", emoji: "🌙", village: "ombrelune", role: "mystique",
    intro: "Une femme enveloppée de lune parle sans ouvrir les lèvres. « Les ombres chantent ton nom, Joueur. Écoute-les. »",
    lines: ["« Le Monarque n'est pas un titre. C'est un poids. »", "« Une armée dort dans ton ombre. »"],
    quests: ["q_selene_1"] },
  /* Havre-Céleste */
  { id: "aurelion", name: "Aurélion l'Ange Déchu", emoji: "👼", village: "havre", role: "maitre",
    intro: "Un ange aux ailes brisées te regarde avec tristesse. « Les cieux ne sont plus ce qu'ils étaient. Aide-moi à les sauver. »",
    lines: ["« La lumière a aussi ses ténèbres. »", "« Je suis tombé pour ne pas tuer. Le regrette-je ? Parfois. »"],
    quests: ["q_aurel_1"] },
  { id: "drake", name: "Gardien Drake", emoji: "🐉", village: "havre", role: "garde",
    intro: "Un homme au regard de reptile croise les bras. « Je garde la route du Dragon. Peu y vont. Moins en reviennent. »",
    lines: ["« Le Dragon Ancestral est là depuis l'aube des temps. »", "« Les écailles d'un dragon valent une fortune. Et une mort. »"],
    quests: ["q_drake_1", "q_drake_2"] },
  { id: "sage", name: "Le Sage Éternel", emoji: "📜", village: "havre", role: "mystique", minLvl: 85,
    intro: "Un vieil homme flotte au milieu d'un cercle de runes. « Tu es venu loin, Joueur. Plus loin que tous ceux d'avant toi. »",
    lines: ["« Le Roi des Ombres attend celui qui porte l'armée. »", "« Le Système n'est qu'un miroir. Que vois-tu ? »"],
    quests: ["q_sage_1"] },
  { id: "kira", name: "Kira la Marchande des Cieux", emoji: "✨", village: "havre", role: "marchand",
    intro: "Une marchande lumineuse lévite au-dessus d'un étal d'étoiles. « Bienvenue au bout du monde ! Tout ici est précieux. »",
    lines: ["« Mes prix ne baissent jamais. Mais ma qualité non plus. »", "« Les voyageurs rares méritent des attentions rares. »"],
    quests: ["q_kira_1"] },
];
const NPCS = {};
NPC_LIST.forEach((n) => { NPCS[n.id] = n; });

/* ─────────────────────────── 10. DONNÉES : MISSIONS ─────────────────────────── */
/* types d'objectifs : kill(target=id|any) bandit collect(item) train explore gate boss(target) talk(npc) shadow rescue */
const QUESTS = {};
function Q(id, npc, lvl, title, text, obj, rew, done) {
  QUESTS[id] = { id, npc, lvl, title, text, obj, rew, done: done || "Bien joué. Voici ta récompense." };
}
/* — Aubépine — */
Q("q_roland_1", "roland", 1, "Premiers Pas", "« Les slimes envahissent nos champs. Élimine-en quelques-uns, ça te fera la main. »", { type: "kill", target: "slime", n: 5 }, { xp: 90, gold: 60, items: { potion_s: 2 } }, "« Pas mal pour un débutant. Les champs respirent mieux. »");
Q("q_roland_2", "roland", 5, "Le Roi des Gobelins", "« Un Roi Gobelin a rassemblé une horde. Affronte-le (quete boss) quand tu seras prêt. »", { type: "boss", target: "roi_gobelin", n: 1 }, { xp: 420, gold: 300, items: { potion_m: 3 }, title: "chasseur_gobelin" }, "« Tu as terrassé le Roi ! Aubépine te devra une fière chandelle. »");
Q("q_mara_1", "mara", 1, "Le Garde-Manger", "« Mes réserves sont vides ! Rapporte-moi 4 gelées de slime pour mes confitures. »", { type: "collect", target: "slime_gel", n: 4 }, { xp: 70, gold: 70, items: { potion_s: 2, energy_s: 1 } }, "« Délicieux ! Tiens, un petit remontant. »");
Q("q_bram_1", "bram", 2, "Fer de Loup", "« Je veux 4 crocs de loup gris pour forger des pointes de lance. »", { type: "collect", target: "wolf_fang", n: 4 }, { xp: 120, gold: 110, items: { potion_m: 1 } }, "« Des crocs solides ! Les lances seront redoutables. »");
Q("q_lila_1", "lila", 3, "Routes Sûres", "« Des bandits pillent mes livraisons. Démantèle 2 camps (quete bandits). »", { type: "bandit", n: 2 }, { xp: 180, gold: 180, items: { acc_cuivre: 1 } }, "« Mes marchandises arrivent enfin ! Merci mille fois. »");
/* — Pierregué — */
Q("q_sylve_1", "sylve", 8, "Toiles Enchevêtrées", "« Les araignées tissent sur mes sentiers. Élimine-en 8. »", { type: "kill", target: "araignee", n: 8 }, { xp: 340, gold: 220, items: { potion_m: 2 } }, "« Les sentiers sont dégagés. Tu observes bien. »");
Q("q_sylve_2", "sylve", 12, "La Reine des Toiles", "« Le nid de la Reine Arachnide est proche. Détruis-la (quete boss). »", { type: "boss", target: "reine_araignee", n: 1 }, { xp: 900, gold: 600, items: { potion_l: 2 }, title: "tueur_araignee" }, "« La forêt respire. Tu es digne des chasseurs. »");
Q("q_hilda_1", "hilda", 9, "Bois Sain", "« Les Ents corrompus attaquent mes bûcherons. Abats-en 3. »", { type: "kill", target: "ent_corrompu", n: 3 }, { xp: 400, gold: 260, items: { potion_m: 2 } }, "« Les arbres se calment. Bon boulot ! »");
Q("q_hilda_2", "hilda", 10, "Hache Perdue", "« J'ai perdu ma hache quelque part. Explore la forêt 6 fois (quete aventure). »", { type: "explore", n: 6 }, { xp: 380, gold: 300, items: { acc_vigueur: 1 } }, "« Ma hache ! Et en plus tu as trouvé ça. Garde-le. »");
Q("q_gorin_1", "gorin", 14, "Livraison Urgente", "« Ce colis doit être livré à Sœur Maëlis à Brumeval. Va lui parler (quete voyager, puis quete parler). »", { type: "talk", target: "maelis", n: 1 }, { xp: 600, gold: 400, items: { mana_m: 3 } }, "« Livré à temps ! Tu as de bonnes jambes. »");
Q("q_ysolde_1", "ysolde", 10, "Vision Sombre", "« J'ai vu des totems souillés... Rapporte-moi 5 totems de chaman. »", { type: "collect", target: "goblin_totem", n: 5 }, { xp: 450, gold: 320, items: { acc_sage: 1 } }, "« Les totems cesseront de murmurer. Mes visions s'apaisent. »");
/* — Brumeval — */
Q("q_maelis_1", "maelis", 16, "Remèdes du Marais", "« Je manque d'herbes. Rapporte-moi 6 herbes des marais. »", { type: "collect", target: "swamp_herb", n: 6 }, { xp: 800, gold: 500, items: { potion_l: 2 }, skill: "souffle_vie" }, "« Que la lumière te garde. Je t'enseigne le Souffle de Vie. »");
Q("q_maelis_2", "maelis", 18, "Les Âmes Perdues", "« Des goules hantent le cimetière flottant. Élimine-en 10. »", { type: "kill", target: "goule", n: 10 }, { xp: 1100, gold: 700, items: { mana_l: 2 } }, "« Les âmes reposent en paix. »");
Q("q_orik_1", "orik", 16, "Le Marais Avale Tout", "« Les crapauds toxiques empoisonnent mes filets. Tue-en 8. »", { type: "kill", target: "crapaud", n: 8 }, { xp: 780, gold: 480, items: { potion_l: 1 } }, "« Mes poissons te remercient. Tiens, pour la peine. »");
Q("q_venn_1", "venn", 17, "Bandits du Marais", "« Mes hommes se font dépouiller. Démantèle 4 camps de bandits. »", { type: "bandit", n: 4 }, { xp: 1200, gold: 900, items: { potion_l: 3 }, title: "protecteur" }, "« Tu as fait plus que mes gardes en un mois. »");
Q("q_venn_2", "venn", 22, "L'Hydre Ancienne", "« L'Hydre se réveille. Abats-la (quete boss), ou le village tombera. »", { type: "boss", target: "hydre_marais", n: 1 }, { xp: 2600, gold: 1800, items: { potion_xl: 2 }, title: "tueur_hydre" }, "« L'Hydre est morte ! Brumeval chantera ton nom. »");
Q("q_masque_1", "masque", 18, "Épreuve de Force", "« Pour mériter mon pouvoir, prouve ta force : élimine 30 monstres, peu importe lesquels. »", { type: "kill", target: "any", n: 30 }, { xp: 1500, gold: 600, items: { potion_l: 2 } }, "« Tu as la force. Mais as-tu la volonté ? »");
Q("q_masque_2", "masque", 20, "Épreuve de Volonté", "« Maintenant, prouve ta discipline : 15 séances d'entraînement (quete entrainer). »", { type: "train", n: 15 }, { xp: 2200, gold: 1000, skill: "extraction", flag: "shadow" }, "« Je te donne l'Extraction d'Ombres. Les vaincus pourront renaître sous ta bannière. »");
/* — Hautefalaise — */
Q("q_torvald_1", "torvald", 26, "Les Harpies", "« Les harpies enlèvent nos chèvres. Abats-en 10. »", { type: "kill", target: "harpie", n: 10 }, { xp: 2400, gold: 1500, items: { potion_xl: 2 } }, "« Les chèvres vivront. Et les chasseurs aussi. »");
Q("q_torvald_2", "torvald", 33, "Le Roi Troll", "« Le Roi Troll menace la forteresse. Écrase-le (quete boss). »", { type: "boss", target: "roi_troll", n: 1 }, { xp: 5200, gold: 3500, items: { potion_xl: 3 }, title: "tueur_troll" }, "« Un roi tombe, un héros naît. »");
Q("q_freya_1", "freya", 27, "Fourrure de Yéti", "« Les peaux de yéti font des manteaux parfaits. Rapporte-m'en 6. »", { type: "collect", target: "yeti_fur", n: 6 }, { xp: 2300, gold: 1600, items: { acc_predateur: 1 } }, "« Magnifique ! Tu seras au chaud cet hiver. »");
Q("q_freya_2", "freya", 30, "Portail dans la Neige", "« Une lueur étrange dans la neige... Franchis un portail (quete portail) et reviens vivant. »", { type: "gate", n: 1 }, { xp: 3000, gold: 2000, items: { energy_l: 2 } }, "« Tu es revenu ! Peu en sont capables. »");
Q("q_hakon_1", "hakon", 28, "Cristaux de Givre", "« Les golems gardent mes cristaux. Rapporte-moi 5 noyaux de givre. »", { type: "collect", target: "ice_core", n: 5 }, { xp: 2500, gold: 1800, items: { mana_l: 3 } }, "« Ils brillent ! Regarde-moi cette pureté ! »");
Q("q_brun_1", "brunhild", 28, "Peau de Troll", "« Mon armure future nécessite 6 peaux de troll. Chasse-les. »", { type: "collect", target: "troll_hide", n: 6 }, { xp: 2600, gold: 1900, items: { acc_brave: 1 } }, "« Résistante, souple, parfaite. Tu mérites ceci. »");
/* — Port-Écume — */
Q("q_maree_1", "maree", 38, "Pirates Fantômes", "« Un équipage spectral hante mes eaux. Élimine 10 pirates. »", { type: "kill", target: "pirate_spectral", n: 10 }, { xp: 6200, gold: 4200, items: { potion_xl: 2 } }, "« Les mers sont plus calmes. Le rhum est pour toi ! »");
Q("q_maree_2", "maree", 46, "Le Kraken", "« Le Kraken Juvénile coule mes navires. Tue-le (quete boss). »", { type: "boss", target: "kraken", n: 1 }, { xp: 11000, gold: 7500, items: { potion_xxl: 2 }, title: "tueur_kraken" }, "« Plus rien ne glisse sous les vagues. Tu es un héros ! »");
Q("q_perle_1", "perle", 39, "Perles Noires", "« Rapporte-moi 5 perles noires. Les sirènes les gardent jalousement. »", { type: "collect", target: "black_pearl", n: 5 }, { xp: 6000, gold: 4000, items: { acc_joueur: 1 } }, "« Elles sont sublimes... Tiens, un cadeau pour toi. »");
Q("q_bosco_1", "bosco", 40, "Contrebande", "« Des bandits pillent mes cargaisons. Démantèle 5 camps. »", { type: "bandit", n: 5 }, { xp: 6400, gold: 5500, items: { energy_l: 2 } }, "« Mes cargaisons sont sauves. Les affaires reprennent ! »");
Q("q_naia_1", "naia", 40, "Légendes des Ombres", "« Prouve que ton armée est réelle : possède 3 ombres au moins. »", { type: "shadow", n: 3 }, { xp: 7000, gold: 3000, items: { mana_xl: 3 } }, "« Fascinant. Les légendes disaient vrai. »");
/* — Sablefeu — */
Q("q_amon_1", "amon", 50, "Scorpions Royaux", "« Les scorpions royaux dévorent mes chameaux. Élimine-en 12. »", { type: "kill", target: "scorpion", n: 12 }, { xp: 15000, gold: 9000, items: { potion_xxl: 2 } }, "« Mes chameaux sont saufs. L'eau est pour toi. »");
Q("q_amon_2", "amon", 60, "Le Pharaon Maudit", "« Le Pharaon se réveille dans sa pyramide. Brise sa malédiction (quete boss). »", { type: "boss", target: "pharaon", n: 1 }, { xp: 26000, gold: 15000, items: { elixir_vie: 2 }, title: "tueur_pharaon" }, "« Le désert respire à nouveau. »");
Q("q_zara_1", "zara", 52, "Essence de Djinn", "« J'ai besoin de 5 essences de djinn pour mes expériences. »", { type: "collect", target: "djinn_essence", n: 5 }, { xp: 14000, gold: 9500, items: { mana_xxl: 2 } }, "« Magnifique concentration ! Voici ta part. »");
Q("q_zara_2", "zara", 56, "Portails Rouges", "« Les portails apparaissent de plus en plus. Franchis-en 3 (quete portail). »", { type: "gate", n: 3 }, { xp: 20000, gold: 12000, items: { phenix: 1 } }, "« Tu es plus fou que moi. Je t'aime bien. »");
Q("q_khet_1", "khet", 52, "Bandits des Dunes", "« Les dunes sont infestées de pillards. Démantèle 6 camps. »", { type: "bandit", n: 6 }, { xp: 16000, gold: 12000, items: { potion_xxl: 3 } }, "« Les caravanes passeront. Tu as l'estime du temple. »");
/* — Ombrelune — */
Q("q_vesper_1", "vesper", 64, "Sang Pâle", "« Mes cousins vampires deviennent incontrôlables. Élimine-en 12. »", { type: "kill", target: "vampire", n: 12 }, { xp: 35000, gold: 20000, items: { elixir_vie: 1 } }, "« Délicieusement efficace. Tu as mon respect. »");
Q("q_vesper_2", "vesper", 74, "Le Duc Démon", "« Le Duc Démon doit tomber. Affronte-le (quete boss). »", { type: "boss", target: "duc_demon", n: 1 }, { xp: 60000, gold: 40000, items: { elixir_vie: 2 }, title: "tueur_demon" }, "« Un démon de moins. Un héros de plus. »");
Q("q_corbin_1", "corbin", 65, "Os de Liche", "« Rapporte-moi 6 cristaux sombres des liches. »", { type: "collect", target: "dark_crystal", n: 6 }, { xp: 33000, gold: 21000, items: { mana_xxl: 3 } }, "« Les morts te remercient. »");
Q("q_ilyas_1", "ilyas", 66, "Légion Déchue", "« Mes anciens frères d'armes errent comme des morts. Libère-les : 15 chevaliers déchus. »", { type: "kill", target: "chevalier_dechu", n: 15 }, { xp: 38000, gold: 22000, items: { potion_xxl: 3 } }, "« Ils reposent enfin. Merci, frère d'armes. »");
Q("q_ilyas_2", "ilyas", 68, "Le Sauveur", "« Un vrai chevalier protège les siens. Sauve 3 joueurs en difficulté (quete sauver). »", { type: "rescue", n: 3 }, { xp: 42000, gold: 25000, items: { phenix: 2 }, title: "sauveur" }, "« Voilà un vrai héros. Ton honneur est intact. »");
Q("q_selene_1", "selene", 66, "L'Armée des Ombres", "« Rassemble 8 ombres pour forger ton armée. »", { type: "shadow", n: 8 }, { xp: 45000, gold: 20000, skill: "commandement" }, "« Tes ombres te répondront. Commande-les. »");
/* — Havre-Céleste — */
Q("q_aurel_1", "aurelion", 80, "Ailes Brisées", "« Les séraphins corrompus déchirent mes frères. Abats-en 15. »", { type: "kill", target: "seraphin", n: 15 }, { xp: 120000, gold: 60000, items: { elixir_vie: 2 } }, "« Que la paix revienne aux cieux. »");
Q("q_drake_1", "drake", 82, "Écailles Anciennes", "« Rapporte-moi 6 écailles draconiques. Elles forgent des légendes. »", { type: "collect", target: "dragon_scale", n: 6 }, { xp: 130000, gold: 80000, items: { elixir_vie: 3 } }, "« Des écailles pures. Tu en es digne. »");
Q("q_drake_2", "drake", 90, "Le Dragon Ancestral", "« Le Dragon Ancestral. Seuls les plus braves tentent leur chance (quete boss). »", { type: "boss", target: "dragon_ancestral", n: 1 }, { xp: 250000, gold: 150000, items: { elixir_vie: 3 }, title: "tueur_dragon" }, "« Tu as vaincu un dieu des cieux. »");
Q("q_sage_1", "sage", 85, "Le Trône des Ombres", "« Possède 10 ombres, vaincs le Dragon... puis affronte le Roi des Ombres (quete boss roi_ombres). »", { type: "boss", target: "roi_ombres", n: 1 }, { xp: 500000, gold: 300000, skill: "domaine", title: "monarque" }, "« Tu es le Monarque. Le Système s'incline devant toi. »");
Q("q_kira_1", "kira", 80, "Commerce Céleste", "« Explore le Havre 20 fois et rapporte-moi des histoires. »", { type: "explore", n: 20 }, { xp: 110000, gold: 70000, items: { fruit_systeme: 1 } }, "« Quelles histoires ! Voici ma gratitude. »");
/* Conditions supplémentaires */
QUESTS.q_sage_1.req = (u) => (u.shadows || []).length >= 10 && (u.st.bosses.dragon_ancestral || 0) >= 1;
QUESTS.q_masque_1.req = (u) => u.level >= 18;
QUESTS.q_masque_2.req = (u) => u.quests.done.includes("q_masque_1");
QUESTS.q_naia_1.req = (u) => !!u.flags.shadow;
QUESTS.q_selene_1.req = (u) => !!u.flags.shadow;

/* ─────────────────────────── 11. DONNÉES : TITRES ─────────────────────────── */
const TITLES = {
  novice: { name: "Joueur Novice", desc: "Titre de départ.", bonus: {} },
  chasseur_gobelin: { name: "Fléau des Gobelins", desc: "Tuer le Roi Gobelin.", bonus: { atk: 2 } },
  tueur_araignee: { name: "Brise-Toiles", desc: "Tuer la Reine Arachnide.", bonus: { crit: 2 } },
  tueur_hydre: { name: "Tueur d'Hydre", desc: "Tuer l'Hydre Ancienne.", bonus: { hp: 4 } },
  tueur_troll: { name: "Roi des Trolls", desc: "Tuer le Roi Troll.", bonus: { atk: 3, def: 3 } },
  tueur_kraken: { name: "Maître des Mers", desc: "Tuer le Kraken.", bonus: { gold: 8 } },
  tueur_pharaon: { name: "Briseur de Malédictions", desc: "Tuer le Pharaon.", bonus: { xp: 5 } },
  tueur_demon: { name: "Fléau des Démons", desc: "Tuer le Duc Démon.", bonus: { atk: 5 } },
  tueur_dragon: { name: "Tueur de Dragon", desc: "Tuer le Dragon Ancestral.", bonus: { atk: 6, hp: 6 } },
  protecteur: { name: "Protecteur des Routes", desc: "Mission de Brumeval.", bonus: { def: 5 } },
  sauveur: { name: "Héros Salvateur", desc: "Sauver 3 joueurs.", bonus: { hp: 6, def: 3 } },
  revenant: { name: "Le Revenant", desc: "Mourir 3 fois et revenir.", bonus: { def: 3 }, cond: (u) => u.st.deaths >= 3 },
  explorateur: { name: "Grand Explorateur", desc: "100 aventures.", bonus: { gold: 5 }, cond: (u) => u.st.adventures >= 100 },
  persevere: { name: "Le Persévérant", desc: "7 quêtes quotidiennes accomplies.", bonus: { xp: 5 }, cond: (u) => u.st.dailies >= 7 },
  dompteur: { name: "Dompteur d'Ombres", desc: "Posséder 5 ombres.", bonus: { atk: 4 }, cond: (u) => (u.shadows || []).length >= 5 },
  chasseur_s: { name: "Chasseur de Rang S", desc: "Atteindre le niveau 70.", bonus: { atk: 5, hp: 5 }, cond: (u) => u.level >= 70 },
  richissime: { name: "Le Richissime", desc: "Gagner 200 000 or.", bonus: { gold: 10 }, cond: (u) => u.st.goldEarned >= 200000 },
  monarque: { name: "Monarque des Ombres", desc: "Vaincre le Roi des Ombres.", bonus: { atk: 10, def: 10, hp: 10, xp: 10 } },
};

/* Énigmes pour l'aventure : [question, [choix], indexBonneRéponse] */
const RIDDLES = [
  ["Plus j'ai de gardiens, moins je suis gardé. Je suis...", ["Un secret", "Un trésor", "Une clé"], 0],
  ["Je vole sans ailes, je pleure sans yeux. Je suis...", ["Un fantôme", "Un nuage", "Le vent"], 1],
  ["On me brise sans me toucher. Je suis...", ["Une promesse", "Un miroir", "Le silence"], 2],
  ["Plus on m'enlève, plus je grandis. Je suis...", ["Un trou", "Une ombre", "Un secret"], 0],
  ["Je suis toujours devant toi mais tu ne peux me voir. Je suis...", ["Le passé", "L'avenir", "Le vent"], 1],
  ["Je parle sans bouche, j'entends sans oreilles. Je suis...", ["Un écho", "Un rêve", "Un esprit"], 0],
];

module.exports = {
  CLASSES,
  CLASS_KEYS,
  STAT_INFO,
  STAT_KEYS,
  parseStat,
  RANKS,
  rankOf,
  xpNeed,
  RARITY,
  TIERS,
  W_DEF,
  ARMOR_NAMES,
  BOOT_NAMES,
  ITEMS,
  ACC_LIST,
  CONS_LIST,
  MAT_LIST,
  SKILLS,
  STATUS,
  MOVES,
  ARCH,
  MON_LIST,
  MONSTERS,
  BOSS_LIST,
  BANDIT_TYPES,
  VILLAGES,
  VILLAGE,
  NPC_LIST,
  NPCS,
  QUESTS,
  Q,
  TITLES,
  RIDDLES,
};
