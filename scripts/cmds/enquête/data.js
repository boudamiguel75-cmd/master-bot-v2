"use strict";

/* Enquête — module « data » (voir enquete.js) */

const { chance, pick, bar } = require("./core");


/* ─────────────────────────── 4. DONNÉES : GÉNÉRALITÉS ─────────────────────────── */
const SLOTS = ["19h", "20h", "21h", "22h", "23h"];
const DIFFS = {
  facile: { key: "facile", label: "Facile", emoji: "🟢", n: 5, ap: 30, liars: 0, labs: 0, decoys: 1, dims: 3, base: 100 },
  normal: { key: "normal", label: "Normal", emoji: "🟡", n: 6, ap: 24, liars: 1, labs: 1, decoys: 2, dims: 3, base: 180 },
  difficile: { key: "difficile", label: "Difficile", emoji: "🔴", n: 7, ap: 18, liars: 2, labs: 2, decoys: 3, dims: 4, base: 300 },
};
const RANKS = [
  { min: 0, name: "Stagiaire", e: "🔰" }, { min: 200, name: "Agent de police", e: "👮" }, { min: 600, name: "Enquêteur", e: "🕵️" },
  { min: 1500, name: "Inspecteur", e: "🔎" }, { min: 3500, name: "Commissaire", e: "🎖️" }, { min: 8000, name: "Grand Détective", e: "🧠" },
  { min: 20000, name: "Légende du Yard", e: "👑" },
];
/* Types de mort révélés par l'autopsie */
const DEATH_TYPES = {
  contondant: "un coup violent porté à la tête avec un objet lourd",
  tranchant: "une blessure profonde faite par une lame",
  poison: "un empoisonnement foudroyant",
  etranglement: "une strangulation (marques nettes autour du cou)",
  feu: "une balle tirée à courte distance",
};
/* Traits physiques : portrait visible ou découvert */
const ATTRS = {
  hair: { label: "Cheveux", icon: "💇", values: ["bruns", "blonds", "roux", "gris", "noirs"], visible: true },
  height: { label: "Taille", icon: "📏", values: ["grande", "moyenne", "petite"], visible: true },
  shoes: { label: "Chaussures", icon: "👞", values: ["bottes", "escarpins", "mocassins", "baskets"], visible: true },
  hand: { label: "Main dominante", icon: "✋", values: ["gauche", "droite"], visible: false },
  smoke: { label: "Tabac", icon: "🚬", values: ["fume", "ne fume pas"], visible: false },
};
const ATTR_KEYS = Object.keys(ATTRS);
/* phrase décrivant un trait */
function attrPhrase(dim, v) {
  switch (dim) {
    case "hair": return `cheveux ${v}`;
    case "height": return `de ${v} taille`;
    case "shoes": return `chaussé(e) de ${v}`;
    case "hand": return `main dominante ${v}`;
    default: return v === "fume" ? "fumeur(se)" : "ne fume pas";
  }
}
/* indice physique trouvé sur place */
function traitTrace(dim, v) {
  const objs = ["au dossier d'un fauteuil", "à une poignée de porte", "au rebord d'une fenêtre", "sur un vêtement abandonné"];
  switch (dim) {
    case "hair": return `Un cheveu ${v.replace(/s$/, "")} est resté accroché ${pick(objs)}. Il appartient forcément au meurtrier.`;
    case "height": return `L'angle du coup et la hauteur des traces montrent que l'agresseur était de ${v} taille.`;
    case "shoes": return `Des empreintes dans la poussière laissent voir des semelles de ${v}.`;
    case "hand": return `La façon dont le coup a été porté prouve que le meurtrier est de main dominante ${v}.`;
    default: return "Un mégot encore tiède et une odeur de tabac froid imprègnent la pièce : le meurtrier fume.";
  }
}
/* indice vague (à analyser au labo) */
const LAB_RAW = ["une fibre étrange", "une poussière suspecte", "un petit éclat sur le sol", "une tache inhabituelle"];
/* témoignage : détail aperçu sur le meurtrier */
function traitSeen(dim, v) {
  switch (dim) {
    case "hair": return `la personne avait les cheveux ${v}`;
    case "height": return `c'était quelqu'un de ${v} taille`;
    case "shoes": return `j'ai entendu des pas : des ${v}`;
    case "hand": return `elle tenait quelque chose de la main ${v}`;
    default: return "elle sentait fort le tabac froid";
  }
}

/* ─────────────────────────── 5. MOBILES & PERSONNALITÉS ─────────────────────────── */
const MOTIVES = {
  heritage: { name: "L'héritage", emoji: "💰", rel: "devait toucher une part de la fortune de la victime", clue: "Un testament modifié la veille : une immense fortune allait changer de mains.", gossip: "devait hériter à la mort de la victime", story: "Je ne pouvais plus attendre : cet héritage devait me revenir !" },
  jalousie: { name: "La jalousie", emoji: "💔", rel: "nourrissait une passion dévorante pour la victime", clue: "Une photo déchirée et des lettres d'amour brûlées : une passion tournée au vitriol.", gossip: "était fou/folle de jalousie à cause de la victime", story: "On me regardait à peine... et on se moquait de mes sentiments !" },
  chantage: { name: "Le chantage", emoji: "✉️", rel: "était victime d'un chantage de la victime", clue: "Un tiroir forcé et des lettres de chantage cachées sous le double-fond.", gossip: "était soupçonné(e) d'être victime de chantage", story: "On me faisait chanter depuis des mois. J'étais piégé(e) !" },
  vengeance: { name: "La vengeance", emoji: "🔥", rel: "avait été ruiné(e) par la victime des années plus tôt", clue: "Un vieux dossier de presse : un scandale où la victime avait ruiné une famille entière.", gossip: "avait juré de se venger de la victime", story: "On a détruit ma vie. Il fallait que justice soit faite !" },
  argent: { name: "L'argent", emoji: "🪙", rel: "avait de lourdes dettes envers la victime", clue: "Un tas de reconnaissances de dettes impayées, toutes au même nom.", gossip: "devait une somme énorme à la victime", story: "Les dettes m'étouffaient... et on refusait toute pitié." },
  ambition: { name: "L'ambition", emoji: "👔", rel: "voyait la victime barrer sa route vers la réussite", clue: "Un projet de succession : la victime s'apprêtait à écarter définitivement un rival.", gossip: "rêvait de prendre la place de la victime", story: "Il n'y avait qu'une place au sommet. Et elle était occupée." },
  secret: { name: "Un secret", emoji: "🤐", rel: "cachait un lourd secret que la victime menaçait de révéler", clue: "Un carnet où la victime notait des secrets compromettants sur tout son entourage.", gossip: "cachait quelque chose que la victime connaissait", story: "On allait tout révéler. Je ne pouvais pas laisser faire ça." },
  folie: { name: "L'obsession", emoji: "🌀", rel: "était obsédé(e) par la victime", clue: "Un carnet de notes obsessionnelles : des centaines de pages sur les faits et gestes de la victime.", gossip: "suivait la victime partout depuis des mois", story: "Je ne pouvais plus vivre sans... ni laisser à un autre." },
};
const PERSONALITIES = {
  nerveux: { name: "nerveux", open: ["(se tord les mains) ", "(jette des regards autour de soi) ", "(avale sa salive) "] },
  arrogant: { name: "arrogant", open: ["(croise les bras) ", "(soupire avec mépris) ", "(vous toise) "] },
  poli: { name: "poli", open: ["(sourit poliment) ", "(incline légèrement la tête) ", "(joint les mains) "] },
  glacial: { name: "glacial", open: ["(vous fixe sans ciller) ", "(garde un silence pesant) ", "(parle d'une voix plate) "] },
  jovial: { name: "jovial", open: ["(rit nerveusement) ", "(plaisante pour détendre l'atmosphère) ", "(tape dans ses mains) "] },
  melancolique: { name: "mélancolique", open: ["(le regard perdu) ", "(d'une voix lasse) ", "(soupire longuement) "] },
};
const PERS_KEYS = Object.keys(PERSONALITIES);
const SECRETS = [
  "un rendez-vous secret avec {w}", "une partie de cartes clandestine avec {w}", "un entretien confidentiel avec {w} à propos d'un emploi chez un concurrent",
  "des confidences échangées avec {w} dont personne ne devait entendre parler",
];
const RELATIONS = ["collègue de longue date", "ami(e) d'enfance", "associé(e) en affaires", "ancien(ne) amant(e)", "neveu/nièce éloigné(e)", "filleul(e)", "rival(e) de toujours", "protégé(e)", "voisin(e) de palier", "confident(e)"];
const FIRST_M = ["Arthur", "Basile", "Clément", "Damien", "Étienne", "Fabrice", "Gaspard", "Hector", "Ignace", "Julien", "Lucien", "Maxime", "Nicolas", "Octave", "Philippe", "Quentin", "Raphaël", "Sébastien", "Théodore", "Victor"];
const FIRST_F = ["Adèle", "Bérénice", "Camille", "Delphine", "Éloïse", "Félicie", "Gisèle", "Héloïse", "Irène", "Joséphine", "Lucille", "Margaux", "Nadia", "Ophélie", "Pauline", "Rosalie", "Sidonie", "Thérèse", "Valentine", "Yvonne"];
const LAST = ["Delacroix", "Montclair", "Vasseur", "Fontaine", "Lefort", "Marchetti", "Beaumont", "Dubreuil", "Castellan", "Rochefort", "Verneuil", "Lambert", "Sorel", "Valmont", "Hautecourt", "Morel", "Chevalier", "Tessier", "Laurent", "Bergeron", "Duval", "Ferrand", "Girard", "Hardouin", "Jourdan", "Lacombe", "Maillard", "Navarre", "Pelletier", "Quesnel"];
function personName(gender, used) {
  for (let i = 0; i < 50; i++) {
    const n = `${pick(gender === "f" ? FIRST_F : FIRST_M)} ${pick(LAST)}`;
    if (!used || !used.has(n)) { if (used) used.add(n); return n; }
  }
  return `${pick(FIRST_M)} ${pick(LAST)}`;
}

/* ─────────────────────────── 6. DONNÉES : THÈMES ─────────────────────────── */
/* lieux : [id, emoji, nom, "à ...", description] — armes : [id, emoji, nom, type, phrase de découverte] */
const THEMES = {
  manoir: {
    id: "manoir", name: "Le Manoir Blackwood", emoji: "🏚️",
    setting: "Nuit d'orage au manoir Blackwood. Le réveillon du Nouvel An réunit la famille et quelques invités triés sur le volet.",
    record: "le cahier de service du majordome",
    victimJobs: ["Lord, propriétaire du manoir", "riche héritière", "notaire de la famille", "collectionneur d'art"],
    jobs: ["Majordome", "Gouvernante", "Médecin de famille", "Cousin désargenté", "Nièce étudiante", "Jardinier", "Cuisinière", "Avocat", "Colonel à la retraite", "Actrice invitée"],
    locs: [
      ["hall", "🚪", "le Grand Hall", "dans le Grand Hall", "Un vaste hall aux dalles noires et blanches, dominé par un escalier monumental."],
      ["salon", "🛋️", "le Salon aux cheminées", "dans le Salon aux cheminées", "Fauteuils profonds, cheminée ronflante et portraits d'ancêtres au regard sévère."],
      ["biblio", "📚", "la Bibliothèque", "dans la Bibliothèque", "Des milliers de livres, une échelle roulante et une forte odeur de cuir."],
      ["cuisine", "🍳", "les Cuisines", "dans les Cuisines", "Casseroles en cuivre, fourneau encore tiède et couteaux alignés."],
      ["serre", "🌿", "la Serre aux orchidées", "dans la Serre aux orchidées", "Une chaleur humide, des orchidées rares et une atmosphère étouffante."],
      ["cave", "🍷", "la Cave à vin", "dans la Cave à vin", "Des rangées de bouteilles poussiéreuses dans la pénombre."],
      ["bureau", "🖋️", "le Bureau de Lord Blackwood", "dans le Bureau de Lord Blackwood", "Un grand bureau d'acajou, un coffre-fort mural et des dossiers empilés."],
      ["jardin", "⛈️", "le Jardin sous l'orage", "dans le Jardin sous l'orage", "Des allées détrempées, des statues luisantes et le tonnerre au loin."],
    ],
    weapons: [
      ["chandelier", "🕯️", "le chandelier en argent", "contondant", "Le lourd chandelier d'argent, tordu et taché de sombre, a été jeté ici."],
      ["poignard", "🗡️", "le coupe-papier en forme de poignard", "tranchant", "Le coupe-papier de la victime, souillé de rouge, a été dissimulé ici."],
      ["the", "🫖", "le thé empoisonné", "poison", "Une tasse de thé à l'odeur d'amande amère a été abandonnée ici."],
      ["cordon", "🪢", "le cordon de rideau", "etranglement", "Un cordon de rideau, la soie encore tendue, traîne ici."],
      ["pistolet", "🔫", "le pistolet de collection", "feu", "Le pistolet de collection, encore chaud, est resté ici dans la précipitation."],
      ["tisonnier", "🔨", "le tisonnier", "contondant", "Le tisonnier de la cheminée, maculé de suie et de sang, a été oublié ici."],
    ],
  },
  train: {
    id: "train", name: "L'Express de Minuit", emoji: "🚂",
    setting: "Nuit glaciale à bord de l'Express de Minuit, lancé à toute vitesse sous la neige. Le train est bloqué par une avalanche : personne ne peut descendre.",
    record: "le registre du contrôleur",
    victimJobs: ["banquier international", "diva d'opéra", "marchand d'antiquités", "baronne fortunée"],
    jobs: ["Contrôleur", "Cuisinier de bord", "Diplomate", "Journaliste", "Pianiste de bar", "Médecin militaire", "Gouvernante", "Joaillier", "Comtesse russe", "Voyageur de commerce"],
    locs: [
      ["restaurant", "🍽️", "le Wagon-restaurant", "dans le Wagon-restaurant", "Nappes blanches, argenterie scintillante et fenêtres givrées."],
      ["bar", "🍸", "le Wagon-bar", "dans le Wagon-bar", "Banquettes en velours, piano silencieux et bouteilles tintant au rythme du train."],
      ["cab1", "🛏️", "le Compartiment de première classe", "dans le Compartiment de première classe", "Boiseries vernies, rideaux brodés et valises ouvertes."],
      ["cab2", "🧳", "le Compartiment des voyageurs", "dans le Compartiment des voyageurs", "Banquettes élimées, journaux froissés et filets à bagages bien remplis."],
      ["couchettes", "😴", "le Wagon-couchettes", "dans le Wagon-couchettes", "Un long couloir étroit, des rideaux tirés et des ronflements étouffés."],
      ["fourgon", "📦", "le Fourgon à bagages", "dans le Fourgon à bagages", "Malles, caisses et sacs postaux entassés dans la pénombre."],
      ["loco", "🔥", "la Locomotive", "dans la Locomotive", "Chaleur suffocante, manomètres et pelles à charbon."],
      ["passerelle", "🌨️", "la Plateforme arrière", "sur la Plateforme arrière", "Rafales glacées, rails défilant dans la nuit et rambarde verglacée."],
    ],
    weapons: [
      ["marteau", "🔨", "le marteau brise-vitre", "contondant", "Le marteau de sécurité a disparu de son support... on le retrouve ici, taché de sang."],
      ["couteau", "🔪", "le couteau de service", "tranchant", "Un couteau de table soigneusement essuyé a été caché ici."],
      ["cafe", "☕", "le café empoisonné", "poison", "Une tasse de café à l'odeur d'amande traîne ici, à moitié vide."],
      ["cravate", "👔", "la cravate de soie", "etranglement", "Une cravate de soie, étirée comme par une lutte, a été laissée ici."],
      ["revolver", "🔫", "le revolver d'ordonnance", "feu", "Un revolver, une seule balle manquante au barillet, a été abandonné ici."],
      ["extincteur", "🧯", "l'extincteur", "contondant", "L'extincteur du couloir, bosselé et collant, a été remis ici à la hâte."],
    ],
  },
  paquebot: {
    id: "paquebot", name: "Le Paquebot Étoile du Nord", emoji: "🚢",
    setting: "Nuit de gala à bord du paquebot Étoile du Nord, au milieu de l'Atlantique. Plus aucune escale avant trois jours.",
    record: "le journal de bord du maître d'équipage",
    victimJobs: ["armateur", "chanteuse mondaine", "capitaine de la compagnie", "ambassadeur"],
    jobs: ["Commissaire de bord", "Chef de cuisine", "Médecin du navire", "Passagère de première classe", "Mécanicien", "Danseuse de cabaret", "Joueur de poker", "Officier radio", "Steward", "Journaliste mondain"],
    locs: [
      ["pont", "🌊", "le Pont-promenade", "sur le Pont-promenade", "Transats alignés, embruns glacés et lanternes qui oscillent."],
      ["bal", "💃", "la Salle de bal", "dans la Salle de bal", "Lustres de cristal, parquet ciré et orchestre silencieux."],
      ["casino", "🎰", "le Casino de bord", "dans le Casino de bord", "Tables de jeu abandonnées et jetons éparpillés."],
      ["capitaine", "🧭", "la Cabine du capitaine", "dans la Cabine du capitaine", "Cartes marines, sextant et coffre-fort discret."],
      ["machines", "⚙️", "la Salle des machines", "dans la Salle des machines", "Vacarme assourdissant, vapeur et odeur d'huile chaude."],
      ["cuisine", "🍴", "la Cuisine de bord", "dans la Cuisine de bord", "Marmites géantes, couteaux alignés et plans de travail inox."],
      ["infirmerie", "🩺", "l'Infirmerie", "dans l'Infirmerie", "Lits blancs, flacons étiquetés et armoire à pharmacie."],
      ["cale", "🛢️", "la Cale", "dans la Cale", "Cordages, tonneaux et ténèbres humides."],
    ],
    weapons: [
      ["gaffe", "🪝", "la gaffe de pont", "contondant", "La gaffe de pont, souillée de sang, a été cachée ici."],
      ["couteau", "🔪", "le couteau de poissonnier", "tranchant", "Un couteau à poisson lavé à la hâte a été abandonné ici."],
      ["cocktail", "🍹", "le cocktail empoisonné", "poison", "Un verre de cocktail à moitié vide, au goût d'amande, traîne ici."],
      ["cable", "🪢", "le câble d'amarrage", "etranglement", "Un bout de câble, les fibres arrachées, est caché ici."],
      ["fusee", "🧨", "le pistolet de détresse", "feu", "Le pistolet de détresse du navire, vidé de sa cartouche, est resté ici."],
      ["cle", "🔧", "la clé à molette", "contondant", "Une clé à molette, ensanglantée, a été glissée ici."],
    ],
  },
  hotel: {
    id: "hotel", name: "Le Grand Hôtel des Cimes", emoji: "🏔️",
    setting: "Tempête de neige au Grand Hôtel des Cimes. Les routes sont coupées : les clients sont bloqués avec le personnel pour la nuit.",
    record: "le registre de la réception",
    victimJobs: ["directeur de l'hôtel", "star de cinéma", "critique gastronomique", "magnat de l'immobilier"],
    jobs: ["Concierge", "Chef cuisinier", "Masseuse du spa", "Femme de chambre", "Client habitué", "Guide de montagne", "Barman", "Actrice en villégiature", "Comptable", "Écrivain en panne d'inspiration"],
    locs: [
      ["reception", "🛎️", "la Réception", "à la Réception", "Comptoir en marbre, clés alignées et horloge au tic-tac lancinant."],
      ["restaurant", "🥂", "le Restaurant gastronomique", "dans le Restaurant gastronomique", "Nappes blanches, chandelles éteintes et verres encore pleins."],
      ["spa", "♨️", "le Spa", "dans le Spa", "Vapeur épaisse, bassin turquoise et serviettes en désordre."],
      ["suite", "🛌", "la Suite présidentielle", "dans la Suite présidentielle", "Luxe tapageur, lit à baldaquin et coffre ouvert."],
      ["biblio", "📖", "la Bibliothèque des cimes", "dans la Bibliothèque des cimes", "Fauteuils profonds, cheminée mourante et reliures anciennes."],
      ["cuisines", "🍳", "les Cuisines", "dans les Cuisines", "Plans de travail inox, hottes vrombissantes et couteaux affûtés."],
      ["toit", "❄️", "le Toit-terrasse", "sur le Toit-terrasse", "Rafales de neige, vue vertigineuse et balustrade verglacée."],
      ["sous-sol", "🔦", "le Sous-sol technique", "dans le Sous-sol technique", "Chaudières, tuyaux et couloirs mal éclairés."],
    ],
    weapons: [
      ["statue", "🗿", "la statuette en bronze", "contondant", "La statuette en bronze du hall, maculée de sang, a été remise ici."],
      ["couteau", "🔪", "le couteau à viande", "tranchant", "Un couteau à viande, lavé trop vite, a été dissimulé ici."],
      ["the", "🍵", "le thé aux herbes empoisonné", "poison", "Une tasse de thé aux herbes à l'odeur d'amande a été abandonnée ici."],
      ["foulard", "🧣", "le foulard en cachemire", "etranglement", "Un foulard en cachemire, étiré et froissé, traîne ici."],
      ["fusil", "🎯", "la carabine de chasse", "feu", "La carabine de chasse du hall, vidée d'une cartouche, a été cachée ici."],
      ["bouteille", "🍾", "la bouteille de champagne", "contondant", "Une bouteille de champagne brisée et ensanglantée a été laissée ici."],
    ],
  },
  theatre: {
    id: "theatre", name: "Le Théâtre des Lumières", emoji: "🎭",
    setting: "Soir de première au Théâtre des Lumières. Après le rideau final, un cri retentit dans les coulisses : la fête s'arrête net.",
    record: "la feuille de présence du régisseur",
    victimJobs: ["metteur en scène", "première cantatrice", "directeur du théâtre", "critique redouté"],
    jobs: ["Régisseur", "Costumière", "Premier violon", "Jeune comédien", "Souffleuse", "Machiniste", "Chef d'orchestre", "Producteur", "Habilleuse", "Doublure"],
    locs: [
      ["scene", "🎭", "la Scène", "sur la Scène", "Décors de carton-pâte, rideaux rouges et projecteurs encore chauds."],
      ["loges", "🪞", "les Loges", "dans les Loges", "Miroirs cernés d'ampoules, pots de fard et bouquets fanés."],
      ["coulisses", "🎬", "les Coulisses", "dans les Coulisses", "Un labyrinthe de cordages, de toiles peintes et de malles."],
      ["fosse", "🎻", "la Fosse d'orchestre", "dans la Fosse d'orchestre", "Pupitres abandonnés, partitions éparpillées et instruments rangés."],
      ["foyer", "🥂", "le Foyer", "dans le Foyer", "Lustre étincelant, coupes de champagne et dorures à profusion."],
      ["costumes", "🧵", "l'Atelier de costumes", "dans l'Atelier de costumes", "Mannequins drapés, rouleaux de tissu et ciseaux de couturière."],
      ["regie", "🎚️", "la Régie", "dans la Régie", "Pupitres de lumière, casque abandonné et journal de régie."],
      ["cintres", "🪜", "les Cintres", "dans les Cintres", "Passerelles vertigineuses, contrepoids et vue sur la scène."],
    ],
    weapons: [
      ["sabre", "⚔️", "le sabre de scène", "tranchant", "Le sabre de scène, étonnamment bien affûté, a été rangé ici avec du sang séché."],
      ["projecteur", "🔦", "le petit projecteur", "contondant", "Un petit projecteur, la lentille brisée et tachée de sang, traîne ici."],
      ["coupe", "🍷", "la coupe de scène empoisonnée", "poison", "La coupe de scène de l'acte final, au parfum d'amande, a été abandonnée ici."],
      ["echarpe", "🧣", "l'écharpe de soie du costume", "etranglement", "L'écharpe de soie d'un costume, déchirée, a été jetée ici."],
      ["pistolet", "🔫", "le pistolet d'accessoire truqué", "feu", "Le pistolet d'accessoire, trafiqué avec de vraies balles, a été oublié ici."],
      ["sac", "🎒", "le sac de sable de contrepoids", "contondant", "Un sac de sable éventré, tâché de rouge, a été roulé ici."],
    ],
  },
  station: {
    id: "station", name: "La Station Aurora", emoji: "❄️",
    setting: "Tempête polaire sur la Station Aurora, au cœur de l'Antarctique. Aucun hélicoptère ne peut décoller avant plusieurs jours.",
    record: "le journal de sas",
    victimJobs: ["directeur de la station", "glaciologue en chef", "médecin de l'expédition", "mécène de la mission"],
    jobs: ["Biologiste", "Ingénieur énergie", "Cuisinier", "Radio-opératrice", "Géologue", "Mécanicien", "Photographe", "Doctorante", "Pilote d'hélicoptère", "Météorologue"],
    locs: [
      ["labo", "🧪", "le Laboratoire", "dans le Laboratoire", "Microscopes, éprouvettes et échantillons de glace millénaire."],
      ["dortoir", "🛏️", "le Dortoir", "dans le Dortoir", "Lits superposés, sacs de couchage et photos de familles lointaines."],
      ["radio", "📡", "la Salle radio", "dans la Salle radio", "Émetteurs bourdonnants et cartes météo placardées."],
      ["cuisine", "🍲", "la Cuisine", "dans la Cuisine", "Réserves de conserves, marmites fumantes et odeur de café."],
      ["serre", "🌱", "la Serre hydroponique", "dans la Serre hydroponique", "Lumière violette, rangées de légumes et chaleur moite."],
      ["garage", "🛷", "le Garage des motoneiges", "dans le Garage des motoneiges", "Motoneiges alignées, outils et odeur d'essence."],
      ["generateur", "⚡", "la Salle du générateur", "dans la Salle du générateur", "Un vacarme continu, des câbles épais et des voyants rouges."],
      ["sas", "🚪", "le Sas extérieur", "dans le Sas extérieur", "Combinaisons suspendues, portes blindées et vent hurlant derrière la paroi."],
    ],
    weapons: [
      ["piolet", "⛏️", "le piolet", "tranchant", "Un piolet, les dents encore sombres, a été nettoyé à la hâte et rangé ici."],
      ["tuyau", "🔩", "le tuyau d'acier", "contondant", "Un tuyau d'acier, taché de rouge, a été oublié ici."],
      ["injection", "💉", "la seringue empoisonnée", "poison", "Une seringue vide, à l'odeur âcre, traîne ici."],
      ["cable", "🪢", "le câble de remorquage", "etranglement", "Un câble de remorquage, effrangé et sombre, a été jeté ici."],
      ["harpon", "🎯", "le fusil à harpon", "feu", "Le fusil à harpon, légèrement chaud, a été remis ici."],
      ["scalpel", "🔪", "le scalpel", "tranchant", "Un scalpel de la trousse médicale, rincé trop vite, a été caché ici."],
    ],
  },
};

THEMES.casino = {
  id: "casino", name: "Le Casino Royal des Lumières", emoji: "🎰",
  setting: "Soirée de gala au Casino Royal des Lumières, sur la Côte d'Azur. La grande finale du tournoi de poker vient de s'achever sous les applaudissements.",
  record: "le registre du vestiaire",
  victimJobs: ["propriétaire du casino", "champion de poker", "inspecteur des jeux", "milliardaire collectionneur"],
  jobs: ["Croupier", "Directeur de salle", "Serveuse", "Joueur professionnel", "Agent de sécurité", "Chanteuse de cabaret", "Comptable", "Barman", "Voiturier", "Journaliste mondain"],
  locs: [
    ["jeux", "🃏", "la Salle de jeux", "dans la Salle de jeux", "Tables de roulette, machines à sous et fumée de cigare suspendue sous les lustres."],
    ["vip", "🥃", "le Salon VIP", "dans le Salon VIP", "Fauteuils en cuir, whisky hors d'âge et rideaux de velours épais."],
    ["coffres", "🔐", "la Salle des coffres", "dans la Salle des coffres", "Porte blindée, caméras éteintes et rangées de coffres numérotés."],
    ["bar", "🍸", "le Bar américain", "au Bar américain", "Comptoir en acajou, bouteilles rares et tabourets alignés."],
    ["cabaret", "🎤", "la Scène du cabaret", "sur la Scène du cabaret", "Rideau pailleté, micro oublié et loges bondées derrière."],
    ["bureau", "🗂️", "le Bureau du directeur", "dans le Bureau du directeur", "Un bureau massif, des écrans de contrôle et un coffre dissimulé."],
    ["terrasse", "🌴", "la Terrasse sur la mer", "sur la Terrasse sur la mer", "Palmiers, vue sur le port et brise saline."],
    ["parking", "🚗", "le Parking souterrain", "dans le Parking souterrain", "Voitures de luxe, néons grésillants et échos de pas."],
  ],
  weapons: [
    ["presse", "💎", "le presse-papier en cristal", "contondant", "Un lourd presse-papier en cristal, taché de sang, a été essuyé et reposé ici."],
    ["coupe", "✂️", "le coupe-cigare à lame", "tranchant", "Un coupe-cigare de collection, la lame encore sombre, a été caché ici."],
    ["cocktail", "🍹", "le cocktail empoisonné", "poison", "Un verre de cocktail abandonné, à l'odeur d'amande, traîne ici."],
    ["fil", "🎹", "le fil de piano", "etranglement", "Un fil de piano ensanglanté, enroulé à la hâte, a été oublié ici."],
    ["pistolet", "🔫", "le pistolet de poche", "feu", "Un petit pistolet nacré, une balle en moins, a été glissé ici."],
    ["barre", "🔩", "la barre de fer", "contondant", "Une barre de fer maculée a été jetée dans un coin d'ici."],
  ],
};
THEMES.abbaye = {
  id: "abbaye", name: "L'Abbaye de Saint-Orme", emoji: "⛪",
  setting: "Tempête sur l'abbaye de Saint-Orme, perchée sur une falaise battue par les vagues. Moines, pèlerins et savants sont réunis pour la fête du Scriptorium.",
  record: "le registre du portier",
  victimJobs: ["abbé de Saint-Orme", "frère archiviste", "historien d'art", "évêque en visite"],
  jobs: ["Frère cellérier", "Sœur infirmière", "Novice", "Bibliothécaire", "Pèlerin", "Cuisinier du monastère", "Restaurateur de manuscrits", "Jardinier", "Sacristain", "Organiste"],
  locs: [
    ["chapelle", "🕯️", "la Chapelle", "dans la Chapelle", "Voûtes de pierre, vitraux sombres et odeur d'encens refroidi."],
    ["scriptorium", "📜", "le Scriptorium", "dans le Scriptorium", "Pupitres, plumes d'oie et manuscrits enluminés sous verre."],
    ["refectoire", "🍞", "le Réfectoire", "dans le Réfectoire", "Longues tables de bois, bancs usés et soupe encore tiède."],
    ["cloitre", "⛲", "le Cloître", "dans le Cloître", "Arcades de pierre, fontaine silencieuse et pluie battante."],
    ["cellule", "🛏️", "la Cellule de l'abbé", "dans la Cellule de l'abbé", "Un lit étroit, un crucifix et un coffret verrouillé."],
    ["cellier", "🍇", "le Cellier", "dans le Cellier", "Tonneaux de vin, fromages en cave et ombres mouvantes."],
    ["clocher", "🔔", "le Clocher", "dans le Clocher", "Escalier en colimaçon, cloches immobiles et vent glacé."],
    ["cimetiere", "🪦", "le Cimetière des moines", "dans le Cimetière des moines", "Croix de granit, terre gorgée d'eau et brume rampante."],
  ],
  weapons: [
    ["chandelier", "🕯️", "le chandelier d'autel", "contondant", "Un chandelier d'autel, la base ensanglantée, a été remis à sa place ici."],
    ["dague", "🗡️", "la dague de pèlerin", "tranchant", "Une dague de pèlerin, soigneusement essuyée, a été cachée ici."],
    ["tisane", "🍵", "la tisane empoisonnée", "poison", "Un bol de tisane à l'odeur d'amande traîne ici, presque vide."],
    ["corde", "🔔", "la corde de cloche", "etranglement", "Un bout de corde de cloche, effiloché, a été jeté ici."],
    ["arbalete", "🏹", "l'arbalète de chasse", "feu", "L'arbalète de chasse, encore tendue, a été abandonnée ici."],
    ["baton", "🪄", "le bâton de pèlerin", "contondant", "Un bâton de pèlerin, taché de rouge, a été appuyé contre un mur ici."],
  ],
};
THEMES.cirque = {
  id: "cirque", name: "Le Cirque Zanetti", emoji: "🎪",
  setting: "Dernière représentation du Cirque Zanetti, sous un chapiteau battu par la pluie. Après le grand final, un cri retentit derrière le rideau.",
  record: "le carnet de piste",
  victimJobs: ["directeur du cirque", "trapéziste vedette", "dompteur de lions", "clown légendaire"],
  jobs: ["Jongleur", "Écuyère", "Avaleur de sabres", "Acrobate", "Prestidigitateur", "Clown triste", "Dresseuse de chevaux", "Homme fort", "Contorsionniste", "Machiniste"],
  locs: [
    ["piste", "🎪", "la Piste", "sur la Piste", "Sciure fraîche, projecteurs mourants et gradins vides."],
    ["coulisses", "🎭", "les Coulisses", "dans les Coulisses", "Costumes pailletés, miroirs fêlés et odeur de maquillage."],
    ["menagerie", "🦁", "la Ménagerie", "dans la Ménagerie", "Cages métalliques, odeur de fauve et grognements sourds."],
    ["roulottes", "🚐", "les Roulottes", "dans les Roulottes", "Une rangée de caravanes colorées éclairées d'une faible lueur."],
    ["gradins", "🎟️", "les Gradins", "dans les Gradins", "Rangées de bancs, gobelets abandonnés et confettis."],
    ["accessoires", "🎩", "l'Atelier des accessoires", "dans l'Atelier des accessoires", "Malles de magicien, massues de jongleur et lames truquées."],
    ["directeur", "📒", "la Caravane du directeur", "dans la Caravane du directeur", "Un bureau étroit, des affiches jaunies et un coffre-fort."],
    ["ecuries", "🐎", "les Écuries", "dans les Écuries", "Foin, harnais brillants et hennissements inquiets."],
  ],
  weapons: [
    ["sabre", "⚔️", "le sabre d'avaleur", "tranchant", "Le sabre de l'avaleur, beaucoup trop sombre au bout, a été rangé ici."],
    ["massue", "🤹", "la massue de jongleur", "contondant", "Une massue de jongleur, tachée de sang, a été oubliée ici."],
    ["philtre", "🧪", "le philtre du magicien", "poison", "Une fiole du magicien, vidée de son contenu, traîne ici."],
    ["trapeze", "🪢", "la corde de trapèze", "etranglement", "Une corde de trapèze, tendue comme par une lutte, est cachée ici."],
    ["canon", "🎆", "le canon à confettis truqué", "feu", "Le canon à confettis, bourré de vraies balles, a été abandonné ici."],
    ["haltere", "🏋️", "l'haltère de l'homme fort", "contondant", "Un haltère maculé de rouge a été roulé sous des caisses ici."],
  ],
};
const THEME_KEYS = Object.keys(THEMES);

/* ─────────────────────────── 7. SUCCÈS ─────────────────────────── */
const ACHIEVEMENTS = [
  { id: "first", name: "Premier dossier", emoji: "📂", test: (p) => p.solved >= 1 },
  { id: "five", name: "Fin limier", emoji: "🔎", test: (p) => p.solved >= 5 },
  { id: "twenty", name: "Inspecteur chevronné", emoji: "🎖️", test: (p) => p.solved >= 20 },
  { id: "clean", name: "Sans faute", emoji: "🎯", test: (p) => p.firstTry >= 1 },
  { id: "clean5", name: "Sherlock", emoji: "🧠", test: (p) => p.firstTry >= 5 },
  { id: "streak3", name: "Série de 3", emoji: "🔥", test: (p) => p.best >= 3 },
  { id: "hard", name: "Casse-tête résolu", emoji: "🔴", test: (p) => (p.byDiff.difficile || 0) >= 1 },
  { id: "hard5", name: "Maître du difficile", emoji: "👑", test: (p) => (p.byDiff.difficile || 0) >= 5 },
  { id: "daily3", name: "Assidu du défi", emoji: "📅", test: (p) => (p.dailyCount || 0) >= 3 },
];
const FEM_JOB = /(ière|ère|euse|trice|Nièce|Gouvernante|Comtesse|Actrice|Femme|Doctorante|héritière|baronne|diva|cantatrice|chanteuse|Écuyère)/i;
const MASC_JOB = /^(Cousin|Jardinier|Avocat|Colonel|Cuisinier|Joaillier|Voyageur|Mécanicien|Client|Barman|Steward|Régisseur|Machiniste|Producteur|Jeune comédien|Premier|Joueur|Officier|Écrivain|Ingénieur|Pilote|Géologue|Chef|Médecin|Contrôleur|Pianiste|Commissaire|Guide|Lord|banquier|marchand|armateur|capitaine|ambassadeur|directeur|collectionneur|notaire|critique|magnat|metteur|glaciologue|mécène|Frère|Pèlerin|Sacristain|Organiste|Croupier|Agent|Comptable|Voiturier|Jongleur|Avaleur|Acrobate|Prestidigitateur|Clown|Homme|Novice|abbé|évêque|historien|dompteur|milliardaire|propriétaire|inspecteur)/i;
function genderForJob(job) {
  if (FEM_JOB.test(job)) return "f";
  if (MASC_JOB.test(job)) return "m";
  return chance(50) ? "m" : "f";
}


module.exports = {
  SLOTS,
  DIFFS,
  RANKS,
  DEATH_TYPES,
  ATTRS,
  ATTR_KEYS,
  attrPhrase,
  traitTrace,
  LAB_RAW,
  traitSeen,
  MOTIVES,
  PERSONALITIES,
  PERS_KEYS,
  SECRETS,
  RELATIONS,
  FIRST_M,
  FIRST_F,
  LAST,
  personName,
  THEMES,
  THEME_KEYS,
  ACHIEVEMENTS,
  FEM_JOB,
  MASC_JOB,
  genderForJob,
};
