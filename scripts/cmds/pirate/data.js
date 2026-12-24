"use strict";

/* Pirate — module « data » (voir pirate.js) */

const { chance } = require("./core");


/* ─────────────────────────── 4. DONNÉES : NAVIRES & ÉQUIPEMENT ─────────────────────────── */
/* [id, nom, emoji, niveau, prix, coque, canons, équipage max, cale, vitesse, blindage, description] */
const SHIP_LIST = [
  ["chaloupe", "Chaloupe", "🛶", 1, 0, 130, 2, 8, 30, 8, 0, "Une petite barque de fortune. Tout le monde commence quelque part."],
  ["sloop", "Sloop", "⛵", 3, 3500, 420, 4, 16, 60, 10, 2, "Rapide et maniable, idéal pour les premiers abordages."],
  ["brick", "Brick", "🚤", 8, 12000, 1400, 8, 30, 110, 9, 4, "Un deux-mâts polyvalent, apprécié des corsaires."],
  ["galion", "Galion", "🚢", 15, 40000, 4200, 14, 55, 220, 7, 7, "Lourd, massif, plein de canons et de cales."],
  ["fregate", "Frégate", "🛳️", 24, 120000, 11000, 22, 85, 260, 9, 10, "Le fleuron des marines royales. Rapide et mortelle."],
  ["ligne", "Vaisseau de ligne", "🏴‍☠️", 35, 380000, 26000, 36, 140, 380, 6, 15, "Une forteresse flottante bardée de canons."],
  ["fantome", "Le Spectre", "👻", 45, 0, 40000, 48, 200, 450, 11, 20, "Navire maudit des légendes. Brume et acier. (Récompense d'histoire)"],
];
const SHIPS = {};
SHIP_LIST.forEach((s, i) => {
  SHIPS[s[0]] = { id: s[0], name: s[1], emoji: s[2], lvl: s[3], price: s[4], hull: s[5], guns: s[6], crew: s[7], cargo: s[8], speed: s[9], armor: s[10], desc: s[11], tier: i };
});
/* Batteries de canons : [nom, dégâts par canon, prix par canon] */
const CANNONS = [
  { name: "Canon léger", dmg: 12, price: 250 },
  { name: "Couleuvrine", dmg: 20, price: 600 },
  { name: "Canon lourd", dmg: 34, price: 1500 },
  { name: "Caronade", dmg: 52, price: 4000 },
  { name: "Canon royal", dmg: 80, price: 11000 },
  { name: "Canon runique", dmg: 120, price: 30000 },
];
const PLATING_PRICE = [1500, 5000, 16000, 45000, 130000];
const SAIL_PRICE = [1200, 4000, 12000, 36000, 100000];
const HOLD_PRICE = [800, 2500, 8000, 24000, 70000];
const FIGUREHEADS = {
  sirene: { name: "Sirène d'Argent", emoji: "🧜", price: 6000, desc: "+10 de moral max, le moral baisse moins vite", fx: { morale: 10 } },
  dragon: { name: "Tête de Dragon", emoji: "🐉", price: 18000, desc: "+6% de puissance de feu", fx: { fire: 0.06 } },
  aigle: { name: "Aigle Royal", emoji: "🦅", price: 14000, desc: "+1 de vitesse", fx: { speed: 1 } },
  squelette: { name: "Squelette Hurlant", emoji: "💀", price: 22000, desc: "Les ennemis se rendent plus souvent (+15%)", fx: { fear: 15 } },
  lion: { name: "Lion de Fer", emoji: "🦁", price: 30000, desc: "+6% de coque", fx: { hull: 0.06 } },
  dauphin: { name: "Dauphin Doré", emoji: "🐬", price: 12000, desc: "+4% de remise au marché", fx: { trade: 0.04 } },
  kraken: { name: "Œil de Kraken", emoji: "🦑", price: 60000, desc: "+6% de puissance de feu et +10 de moral max", fx: { fire: 0.06, morale: 10 } },
};
/* Munitions */
const AMMO = {
  boulet: { name: "Boulets", emoji: "⚫", price: 8, hull: 0.9, sails: 0.3, crew: 0.12, desc: "Dégâts de coque" },
  rame: { name: "Boulets ramés", emoji: "🪢", price: 12, hull: 0.4, sails: 2.6, crew: 0.1, desc: "Déchire les voiles (ralentit l'ennemi)" },
  mitraille: { name: "Mitraille", emoji: "💥", price: 12, hull: 0.3, sails: 0.1, crew: 0.9, desc: "Décime l'équipage" },
  incendiaire: { name: "Boulets incendiaires", emoji: "🔥", price: 25, hull: 0.7, sails: 0.4, crew: 0.2, fire: true, desc: "Met le feu au navire ennemi" },
};
const AMMO_KEYS = Object.keys(AMMO);
/* Reliques (bonus permanents) */
const RELICS = {
  boussole: { name: "Boussole Enchantée", emoji: "🧭", desc: "+1 de vitesse, -10% de vivres consommés", fx: { speed: 1, food: 0.1 } },
  pavillon: { name: "Pavillon Maudit", emoji: "🏴", desc: "+20% de chance de reddition ennemie", fx: { fear: 20 } },
  perle: { name: "Perle de Sirène", emoji: "🔮", desc: "+8 de moral max", fx: { morale: 8 } },
  coeur: { name: "Cœur de Tempête", emoji: "⚡", desc: "+8% de puissance de feu", fx: { fire: 0.08 } },
  ancre: { name: "Ancre d'Or", emoji: "⚓", desc: "+10% de coque", fx: { hull: 0.1 } },
  longuevue: { name: "Longue-vue du Vigie", emoji: "🔭", desc: "+15% de précision au tir", fx: { acc: 0.15 } },
};

/* ─────────────────────────── 5. DONNÉES : MARCHANDISES ─────────────────────────── */
/* [id, nom, emoji, prix de base, poids, contrebande] */
const GOOD_LIST = [
  ["bois", "Bois précieux", "🪵", 15, 2, false], ["fer", "Lingots de fer", "⛓️", 35, 2, false],
  ["sucre", "Sucre", "🍬", 30, 1, false], ["tabac", "Tabac", "🚬", 40, 1, false],
  ["rhum", "Rhum ambré", "🍾", 22, 1, false], ["epices", "Épices rares", "🌶️", 55, 1, false],
  ["the", "Thé impérial", "🍵", 60, 1, false], ["soie", "Soie d'Orient", "🧵", 120, 1, false],
  ["perles", "Perles fines", "🦪", 300, 1, false], ["or", "Or brut", "🪙", 420, 1, false],
  ["poudre", "Poudre noire", "🧨", 70, 1, true], ["ivoire", "Ivoire", "🦷", 200, 1, true],
];
const GOODS = {};
GOOD_LIST.forEach((g) => { GOODS[g[0]] = { id: g[0], name: g[1], emoji: g[2], base: g[3], weight: g[4], contraband: g[5] }; });
const GOOD_IDS = Object.keys(GOODS);

/* ─────────────────────────── 6. DONNÉES : PORTS ─────────────────────────── */
const FACTIONS = {
  pirate: { name: "Port libre des pirates", emoji: "🏴‍☠️", enforce: 0, tax: 0.02 },
  navy: { name: "Marine Royale", emoji: "⚜️", enforce: 2, tax: 0.06 },
  trade: { name: "Guilde des Marchands", emoji: "💰", enforce: 1, tax: 0.05 },
  neutral: { name: "Port neutre", emoji: "🏳️", enforce: 0, tax: 0.03 },
};
const PORT_LIST = [
  { id: "tortue", name: "Port-Tortue", emoji: "🐢", x: 10, y: 50, faction: "pirate", tier: 0, prod: ["rhum", "bois"], dem: ["poudre", "epices"], master: "Maître de port Gaspard", barman: "Mama Jo", yard: "Charpentier Brisc",
    desc: "Repaire des pirates débutants, bâti sur la carapace d'une île-tortue. Ici, on ne pose pas de questions." },
  { id: "corbeau", name: "Roc-du-Corbeau", emoji: "🦅", x: 25, y: 20, faction: "pirate", tier: 1, prod: ["fer", "poudre"], dem: ["sucre", "soie"], master: "Quartier-maître Crane", barman: "Vieille Agathe", yard: "Forgeron Ulf",
    desc: "Forteresse de pierre noire où nichent les corbeaux et les mauvais garçons." },
  { id: "epices", name: "Baie-des-Épices", emoji: "🌶️", x: 40, y: 40, faction: "trade", tier: 1, prod: ["epices", "the"], dem: ["fer", "rhum"], master: "Courtier Maximin", barman: "Dame Léonie", yard: "Maître charpentier Orso",
    desc: "Un port parfumé où s'échangent les épices du monde entier." },
  { id: "corail", name: "Îles Corail", emoji: "🪸", x: 30, y: 75, faction: "neutral", tier: 1, prod: ["perles", "sucre"], dem: ["bois", "tabac"], master: "Capitaine Maïa", barman: "Kaï le Plongeur", yard: "Constructeur Tiago",
    desc: "Un archipel paisible aux eaux turquoise, hanté par de rares sirènes." },
  { id: "royal", name: "Havre-Royal", emoji: "🏰", x: 55, y: 70, faction: "navy", tier: 3, prod: ["soie", "the"], dem: ["perles", "or"], master: "Amiral Hartmann", barman: "Sergent Bellec", yard: "Arsenal royal",
    desc: "Capitale maritime du royaume. Les pirates y sont pendus au quai des Hérétiques." },
  { id: "ecume", name: "Fort-Écume", emoji: "⚓", x: 70, y: 45, faction: "navy", tier: 3, prod: ["fer", "bois"], dem: ["rhum", "tabac"], master: "Commandant Vael", barman: "Tavernier Odon", yard: "Arsenal du Fort",
    desc: "Bastion militaire hérissé de canons, gardant les routes du nord." },
  { id: "doree", name: "Cité-Dorée", emoji: "👑", x: 80, y: 25, faction: "trade", tier: 2, prod: ["or", "soie"], dem: ["epices", "ivoire"], master: "Grand Banquier Lucian", barman: "Madame Soraya", yard: "Chantiers Aurélius",
    desc: "Cité des marchands millionnaires. On y vend tout, même ce qui ne se vend pas." },
  { id: "perles", name: "Archipel des Perles", emoji: "🦪", x: 90, y: 60, faction: "neutral", tier: 3, prod: ["perles", "the"], dem: ["fer", "poudre"], master: "Doyenne Liang", barman: "Chen le Muet", yard: "Chantier des Brumes",
    desc: "Des centaines d'îlots où l'on pêche les plus belles perles du monde." },
  { id: "volcan", name: "Île-Volcan", emoji: "🌋", x: 60, y: 10, faction: "pirate", tier: 3, prod: ["poudre", "fer"], dem: ["rhum", "sucre"], master: "Seigneur Pyrrhus", barman: "Fournaise Ida", yard: "Forges Infernales",
    desc: "Port pirate bâti à l'ombre d'un volcan en éruption permanente." },
  { id: "brumemer", name: "Brumemer", emoji: "🌫️", x: 45, y: 92, faction: "neutral", tier: 4, prod: ["ivoire", "epices"], dem: ["or", "perles"], master: "La Veilleuse", barman: "L'Homme-Sans-Nom", yard: "Chantier Fantôme",
    desc: "Un port noyé de brume où l'on murmure que les morts hantent les quais." },
  { id: "recif", name: "Récif des Naufragés", emoji: "💀", x: 15, y: 90, faction: "pirate", tier: 4, prod: ["ivoire", "rhum"], dem: ["soie", "the"], master: "Roi des Épaves", barman: "Mère Crâne", yard: "Épavistes réunis",
    desc: "Une cité de bateaux échoués, gouvernée par des naufragés devenus rois." },
  { id: "boreales", name: "Îles Boréales", emoji: "❄️", x: 92, y: 92, faction: "trade", tier: 5, prod: ["bois", "or"], dem: ["sucre", "tabac"], master: "Jarl Eirik", barman: "Skaldi", yard: "Chantier des Glaces",
    desc: "Terres glacées à l'extrême est, riches en métaux précieux et en légendes." },
];
const PORT = {};
PORT_LIST.forEach((p, i) => { p.idx = i; PORT[p.id] = p; });
function portDist(a, b) {
  return Math.hypot(PORT[a].x - PORT[b].x, PORT[a].y - PORT[b].y);
}

/* ─────────────────────────── 7. DONNÉES : ÉQUIPAGE ─────────────────────────── */
const ROLES = {
  canonnier: { name: "Maître canonnier", emoji: "💣", desc: "+3% de puissance de feu par niveau", wage: 10 },
  charpentier: { name: "Charpentier", emoji: "🔨", desc: "Répare +1.5% de coque par niveau (en combat et en voyage)", wage: 9 },
  navigateur: { name: "Navigateur", emoji: "🧭", desc: "+2% de vitesse, -1.5% de vivres par niveau", wage: 10 },
  medecin: { name: "Chirurgien", emoji: "⚕️", desc: "-3% de pertes d'équipage par niveau", wage: 9 },
  cuisinier: { name: "Cuisinier", emoji: "🍖", desc: "+1 de moral par voyage et -2% de vivres par niveau", wage: 7 },
  bosco: { name: "Maître d'équipage", emoji: "⚔️", desc: "+3% de force d'abordage par niveau", wage: 10 },
};
const ROLE_KEYS = Object.keys(ROLES);
const FIRST_NAMES = ["Jack", "Anne", "Mary", "Pierre", "Rackham", "Edmond", "Sélim", "Ines", "Bartholomé", "Tess", "Gaspard", "Livia", "Hugo", "Ximena", "Baptiste", "Rosa", "Ahmed", "Marguerite", "Olaf", "Naïma", "Cornélius", "Yara", "Thaddée", "Mirabelle"];
const NICKNAMES = ["Œil-de-Verre", "la Hache", "Barbe-Rousse", "le Muet", "Cœur-de-Fer", "la Vipère", "Trois-Doigts", "le Borgne", "Dents-Longues", "la Mouette", "Tonnerre", "le Fantôme", "Jambe-de-Bois", "Poudre-Noire", "la Cicatrice", "Sans-Peur"];
const SHIP_NAMES = ["Le Pionnier", "La Vengeance", "Le Corbeau Noir", "La Belle Aurore", "Le Cormoran", "La Dame Écarlate", "Le Gerfaut", "La Tempête", "L'Épervier", "Le Kraken Doré"];

/* ─────────────────────────── 8. DONNÉES : TALENTS DU CAPITAINE ─────────────────────────── */
const TALENTS = {
  tir_precis: { name: "Tir de Précision", emoji: "🎯", lvl: 3, cd: 3, desc: "Prochaine salve : coups critiques et blindage ignoré à 50%" },
  manoeuvre: { name: "Manœuvre Éclair", emoji: "🌀", lvl: 6, cd: 4, desc: "Esquive totale de la prochaine salve ennemie" },
  chant: { name: "Chant de Guerre", emoji: "🎶", lvl: 10, cd: 5, desc: "+25 de moral et +20% de dégâts pendant 3 tours" },
  brulot: { name: "Brûlot", emoji: "☄️", lvl: 15, cd: 5, desc: "Salve incendiaire x2.2 qui enflamme l'ennemi (sans munition)" },
  sang_froid: { name: "Sang-Froid", emoji: "🧊", lvl: 20, cd: 6, desc: "Répare 25% de la coque et éteint les incendies" },
  abordage_furieux: { name: "Abordage Furieux", emoji: "🗡️", lvl: 25, cd: 6, desc: "Abordage garanti avec +50% de force" },
  tempete_plomb: { name: "Tempête de Plomb", emoji: "🌩️", lvl: 35, cd: 8, desc: "Trois salves d'un coup, sans munition" },
};
const TALENT_KEYS = Object.keys(TALENTS);

/* ─────────────────────────── 9. DONNÉES : ENNEMIS ─────────────────────────── */
/* cat : pirate | navy | merchant | smuggler | monster | ghost
   m : multiplicateurs (hull, guns, crew, speed, armor) ; bounty : prime gagnée en attaquant ; loot : [min, max] d'or par palier */
const ENEMY_TPL = {
  pecheur: { name: "Barque de pêcheurs", emoji: "🎣", cat: "merchant", m: { hull: 0.5, guns: 0, crew: 0.6, speed: 0.9, armor: 0 }, tiers: [0, 1], loot: [25, 70], goods: 1, bounty: 12, rep: 1, flee: 0.7 },
  marchand: { name: "Navire marchand", emoji: "🛳️", cat: "merchant", m: { hull: 0.9, guns: 0.3, crew: 0.8, speed: 0.8, armor: 0.6 }, tiers: [0, 4], loot: [80, 260], goods: 3, bounty: 25, rep: 2, flee: 0.5 },
  caravelle: { name: "Caravelle de commerce", emoji: "🚢", cat: "merchant", m: { hull: 1.1, guns: 0.5, crew: 1.0, speed: 0.75, armor: 0.8 }, tiers: [1, 5], loot: [150, 400], goods: 4, bounty: 35, rep: 3, flee: 0.4 },
  contrebandier: { name: "Contrebandier", emoji: "🛥️", cat: "smuggler", m: { hull: 0.8, guns: 0.7, crew: 0.9, speed: 1.3, armor: 0.5 }, tiers: [0, 4], loot: [70, 220], goods: 3, bounty: 5, rep: 2, flee: 0.5, contra: true },
  ecumeur: { name: "Écumeur des mers", emoji: "☠️", cat: "pirate", m: { hull: 0.9, guns: 1.0, crew: 1.1, speed: 1.0, armor: 0.8 }, tiers: [0, 5], loot: [60, 240], goods: 2, bounty: -5, rep: 3, flee: 0.3 },
  corsaire: { name: "Corsaire", emoji: "🏴‍☠️", cat: "pirate", m: { hull: 1.0, guns: 1.2, crew: 1.2, speed: 1.1, armor: 1.0 }, tiers: [1, 5], loot: [100, 340], goods: 2, bounty: -8, rep: 4, flee: 0.2 },
  patrouille: { name: "Patrouille de la Marine", emoji: "⚜️", cat: "navy", m: { hull: 1.1, guns: 1.1, crew: 1.3, speed: 1.0, armor: 1.2 }, tiers: [1, 5], loot: [90, 280], goods: 1, bounty: 55, rep: 5, flee: 0.1 },
  fregate_royale: { name: "Frégate Royale", emoji: "🛡️", cat: "navy", m: { hull: 1.3, guns: 1.3, crew: 1.4, speed: 1.1, armor: 1.4 }, tiers: [3, 6], loot: [200, 520], goods: 1, bounty: 90, rep: 8, flee: 0.05 },
  serpent: { name: "Serpent de mer", emoji: "🐍", cat: "monster", m: { hull: 1.2, guns: 1.3, crew: 0, speed: 1.2, armor: 0.7 }, tiers: [1, 4], loot: [0, 0], goods: 0, bounty: 0, rep: 6, items: true, flee: 0 },
  kraken: { name: "Kraken", emoji: "🦑", cat: "monster", m: { hull: 1.9, guns: 1.5, crew: 0, speed: 0.9, armor: 0.9 }, tiers: [3, 6], loot: [0, 0], goods: 0, bounty: 0, rep: 12, items: true, flee: 0 },
  fantome: { name: "Vaisseau fantôme", emoji: "👻", cat: "ghost", m: { hull: 1.1, guns: 1.2, crew: 1.0, speed: 1.2, armor: 0.2 }, tiers: [2, 6], loot: [150, 500], goods: 2, bounty: 0, rep: 9, items: true, flee: 0 },
};
/* Capitaines légendaires (boss) : [id, nom, emoji, palier, catégorie, attaque spéciale] */
const LEGENDS = {
  sanglant: { id: "sanglant", name: "Capitaine Sanglant", emoji: "🩸", tier: 1, cat: "pirate", m: { hull: 2.2, guns: 1.5, crew: 1.6, speed: 1.1, armor: 1.3 }, special: "Salve Écarlate", gold: [600, 1200], rel: "boussole", bounty: -20, rep: 40, port: "corbeau" },
  ecarlate: { id: "ecarlate", name: "Dame Écarlate", emoji: "🌹", tier: 2, cat: "pirate", m: { hull: 2.2, guns: 1.6, crew: 1.5, speed: 1.3, armor: 1.2 }, special: "Danse des Lames", gold: [1500, 3000], rel: "pavillon", bounty: -25, rep: 80, port: "epices" },
  voss: { id: "voss", name: "Amiral Voss", emoji: "🎖️", tier: 4, cat: "navy", m: { hull: 2.4, guns: 1.8, crew: 1.8, speed: 1.0, armor: 1.6 }, special: "Bordée de l'Amiral", gold: [4000, 8000], rel: "ancre", bounty: 150, rep: 160, port: "royal" },
  spectre_rouge: { id: "spectre_rouge", name: "Le Spectre Rouge", emoji: "👹", tier: 5, cat: "ghost", m: { hull: 2.6, guns: 2.0, crew: 2.0, speed: 1.3, armor: 0.8 }, special: "Hurlement des Damnés", gold: [8000, 16000], rel: "coeur", bounty: 0, rep: 300, port: "brumemer" },
  leviathan: { id: "leviathan", name: "Le Léviathan", emoji: "🌊", tier: 6, cat: "monster", m: { hull: 3.6, guns: 2.2, crew: 0, speed: 1.0, armor: 1.1 }, special: "Raz-de-marée", gold: [0, 0], rel: "perle", bounty: 0, rep: 500, port: "boreales" },
};
const LEGEND_KEYS = Object.keys(LEGENDS);

/* ─────────────────────────── 10. DONNÉES : RANGS, RUMEURS, HISTOIRE ─────────────────────────── */
const REP_RANKS = [
  { min: 0, name: "Mousse" }, { min: 100, name: "Matelot Audacieux" }, { min: 400, name: "Boucanier" },
  { min: 1000, name: "Corsaire" }, { min: 2500, name: "Capitaine Redouté" }, { min: 6000, name: "Seigneur des Mers" },
  { min: 15000, name: "Légende Vivante" },
];
const RUMORS = [
  "« On dit que le Capitaine Sanglant rôde autour de Roc-du-Corbeau... et qu'il garde une boussole magique. »",
  "« Dame Écarlate ne perd jamais un abordage. Elle danse sur le pont comme sur un champ de fleurs. »",
  "« L'Amiral Voss paierait une fortune pour ta tête si ta prime est assez haute. »",
  "« Des marins de Brumemer jurent avoir vu un navire rouge sortir de la brume sans voiles. »",
  "« Le Léviathan dormirait sous les glaces des Îles Boréales. Peu en reviennent... »",
  "« Les fragments de carte se cachent dans les bouteilles, les épaves et les poches des morts. »",
  "« Un bon charpentier vaut trois canons. Un bon canonnier vaut un équipage. »",
  "« Le rhum maintient le moral. Le sac de vivres maintient la vie. N'oublie jamais les deux. »",
  "« Ne vends pas de contrebande à la Marine... sauf si tu aimes les cordes. »",
  "« Les perles valent de l'or à Havre-Royal. Mais la route est pleine de patrouilles. »",
  "« Un équipage qui a faim est un équipage qui se mutine. »",
  "« La Reine des Mers aurait laissé un trésor qui rendrait son découvreur immortel. »",
];
/* Histoire principale : objectifs travel(port) win(n) tavern(port) boss(id) discover(n) sink(n) trade(n) treasure(n) */
const STORY = [
  { id: 1, title: "Premiers Pas en Mer", text: "Mama Jo te glisse : « Gamin, un capitaine sans victoire n'est qu'un mousse avec un chapeau. Va gagner ta première bataille ! »", obj: { type: "win", n: 1 }, rew: { gold: 400, xp: 80, ammo: { boulet: 20 } } },
  { id: 2, title: "Rumeurs de Taverne", text: "Un vieux marin ivre te parle d'un trésor. « Va boire à Roc-du-Corbeau, les langues s'y délient... »", obj: { type: "tavern", target: "corbeau" }, rew: { gold: 600, xp: 120, map: 1 } },
  { id: 3, title: "Le Capitaine Sanglant", text: "Le Capitaine Sanglant terrorise les routes du nord. Défie-le avec `pirate legende sanglant` à Roc-du-Corbeau.", obj: { type: "boss", target: "sanglant" }, rew: { gold: 2500, xp: 500, map: 1 } },
  { id: 4, title: "Les Épices de la Fortune", text: "Prouve que tu sais commercer : réalise 8 transactions au marché (achat ou vente).", obj: { type: "trade", n: 8 }, rew: { gold: 3500, xp: 700, relic: "longuevue" } },
  { id: 5, title: "Terres Inconnues", text: "Découvre 5 îles inconnues en mer, et rapporte des histoires.", obj: { type: "discover", n: 5 }, rew: { gold: 6000, xp: 1200, map: 1 } },
  { id: 6, title: "La Dame Écarlate", text: "Dame Écarlate défie quiconque ose naviguer vers Baie-des-Épices. Affronte-la (`pirate legende ecarlate`).", obj: { type: "boss", target: "ecarlate" }, rew: { gold: 12000, xp: 2500, map: 1 } },
  { id: 7, title: "Le Spectre Rouge", text: "À Brumemer, un navire fantôme réclame ton âme. Vaincs le Spectre Rouge (`pirate legende spectre_rouge`).", obj: { type: "boss", target: "spectre_rouge" }, rew: { gold: 40000, xp: 8000, ship: "fantome" } },
  { id: 8, title: "La Reine des Mers", text: "Le Léviathan garde le trésor de la Reine des Mers aux Îles Boréales. Vaincs-le : `pirate legende leviathan`.", obj: { type: "boss", target: "leviathan" }, rew: { gold: 150000, xp: 30000, title: "Roi des Pirates" } },
];
/* Indices de trésor : un par île (utilisés pour la chasse au trésor) */
const CLUES = {
  tortue: "« Là où la carapace d'une tortue sert de maison aux voyous, creuse sous l'ancre rouillée. »",
  corbeau: "« Là où les corbeaux gardent la roche noire, dans l'ombre de la plus haute tour. »",
  epices: "« Sous le parfum qui monte de la baie, derrière le comptoir du plus vieux marchand. »",
  corail: "« Dans le lagon aux mille couleurs, là où la marée basse dévoile un secret. »",
  royal: "« Là où les amiraux pendent leurs ennemis, sous la première marche du quai. »",
  ecume: "« Entre deux canons du rempart nord, là où l'écume n'ose pas monter. »",
  doree: "« Sous l'or qui brille, le véritable trésor est enterré dans la cave du banquier. »",
  perles: "« Parmi les huîtres géantes, au pied du plus petit îlot de l'archipel. »",
  volcan: "« Au flanc du cratère, là où la lave refroidie a formé une porte. »",
  brumemer: "« Dans la brume, là où le silence est le plus épais, creuse trois pas à l'est. »",
  recif: "« Dans l'épave la plus ancienne du récif, sous le gouvernail brisé. »",
  boreales: "« Sous la glace éternelle, là où l'aurore touche le sol. »",
};

module.exports = {
  SHIP_LIST,
  SHIPS,
  CANNONS,
  PLATING_PRICE,
  SAIL_PRICE,
  HOLD_PRICE,
  FIGUREHEADS,
  AMMO,
  AMMO_KEYS,
  RELICS,
  GOOD_LIST,
  GOODS,
  GOOD_IDS,
  FACTIONS,
  PORT_LIST,
  PORT,
  portDist,
  ROLES,
  ROLE_KEYS,
  FIRST_NAMES,
  NICKNAMES,
  SHIP_NAMES,
  TALENTS,
  TALENT_KEYS,
  ENEMY_TPL,
  LEGENDS,
  LEGEND_KEYS,
  REP_RANKS,
  RUMORS,
  STORY,
  CLUES,
};
