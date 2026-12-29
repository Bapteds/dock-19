/** Textes et formats français. */
import { dirtyOf } from '../core/economy';
import { content, inSentence, placeOf, wayAt } from '../core/query';
import { floorName, getMap, homeById, venueById, type Foes, type HomeFacts } from '../core/world';
import { siteSpot } from '../core/world/sites';
import { ACTIONS, BONUSES, BUSINESS, DISTRICTS, ENEMIES, FINANCE, GANGS, GEAR, HIDEOUT, MILESTONES, NAV, REMOTE, SHOPS, STREETS, VENUES, WEAPONS, type SquadData } from '../data';
import { type DistrictId,
  MILESTONE_IDS, SITE_IDS, type BodyPart, type Cost, type EnemyId, type GameState, type Item, type ItemBaseId, type ProtectionId,
  type FenceId, type GoodFamily, type HomeLevel, type MapDef, type MissionKind, type MissionOutcome, type MissionStage, type NoticeCause, type RejectReason,
  type RemoteKind, type RemoteTarget, type Resources, type ServiceKind, type SiteId,
  type StatModId, type StatMods, type UnlockId, type TowerDef, type WeaponId,
} from '../core/types';

const INT = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const DEC = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
export const int = (v: number): string => INT.format(Math.floor(v + 1e-6));
export const dec = (v: number): string => DEC.format(v);
export const signed = (v: number, text = dec(Math.abs(v))): string => (v < 0 ? `−${text}` : `+${text}`);
export const pct = (v: number): string => `${Math.round(v * 100)}\u00a0%`;
export const money = (v: number): string => `${int(v)}\u00a0$`;

/** Vitesse au compteur : la glissade compte. */
export const kmh = (v: { speed: number; slip?: number }): number => Math.round(Math.hypot(v.speed, v.slip ?? 0) * 3.6);
export const many = (n: number, word: string): string => `${int(n)} ${word}${n >= 2 ? 's' : ''}`;
/** Un nom de la ville au milieu d'une phrase : « les Lilas », « l'Atelier de musique ». Sans article, il ne change pas : « LAGON ». */
export const inner = (name: string): string => name.replace(/^(?:Les?|La) |^L'/, (x) => x.toLowerCase());
/** « des Dockers », « du Port », « de la Famille », « d'Éclat ». */
export const of = (name: string): string => {
  const low = inner(name);
  return low.startsWith('les ') ? `des ${low.slice(4)}` : low.startsWith('le ') ? `du ${low.slice(3)}` : /^[aeiouyéèêh]/i.test(low) ? `d'${low}` : `de ${low}`;
};
/** Le verbe s'accorde au nom : « Les Lilas sont », « La Famille est ». */
export const agree = (name: string, one: string, more: string): string => `${name} ${/^les /i.test(name) ? more : one}`;

export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = String(s % 60).padStart(2, '0');
  return h ? `${h} h ${String(m).padStart(2, '0')}` : `${m}:${rest}`;
}

export const REASONS: Record<RejectReason, string> = {
  mauvaise_phase: 'Impossible en ce moment',
  introuvable: 'La cible n\'est plus là',
  trop_cher: 'Pas assez de ressources',
  verrouille: 'Pas encore débloqué',
  niveau_max: 'Niveau maximum atteint',
  dortoir_plein: 'Dortoir plein : agrandis-le',
  homme_indisponible: 'Cet homme est blessé ou absent',
  equipe_invalide: 'Choisis au moins un homme valide',
  rue_non_tenue: 'Tu ne tiens pas cette rue',
  rue_deja_tenue: 'Cette rue est déjà à toi',
  emplacement_occupe: 'Le local est déjà occupé',
  deja_construit: 'Déjà installé ailleurs',
  pas_encore_disponible: 'Pas encore disponible',
  objet_incompatible: 'Ne va pas à cet emplacement',
  objet_equipe: 'Objet porté : retire-le d\'abord',
  personne_dans_la_zone: 'Personne dans la zone de sortie',
  equipe_hors_zone: 'Attends tes hommes : ils doivent tous être dans la zone',
  plus_de_munitions: 'Plus de munitions',
  inutile: 'Rien à faire ici',
  hors_de_portee: 'Va d\'abord sur place',
  pas_au_calme: 'Pas tant que ça chauffe',
  vehicule_plein: 'Plus de place à bord',
  vehicule_hors_service: 'Ce véhicule ne roulera plus',
  pas_au_volant: 'Personne de chez nous au volant',
  personnage_indisponible: 'Tu ne peux pas sortir pour l\'instant',
  sac_plein: 'Ton sac est plein',
  outil_manquant: 'Il te manque l\'outil',
  argent_propre: 'Il faut de l\'argent propre : fais-le blanchir',
  argent_sale: 'Pas assez d\'argent sale',
  trop_de_missions: `Déjà ${REMOTE.max} équipes dehors`,
  trop_de_monde: 'Trop de monde',
  deja_fait: 'Reviens plus tard',
  en_vue: 'Quelqu\'un te regarde',
  equipe_trop_pres: 'Les tiens sont trop près : éloigne-les ou renvoie-les',
  garage_plein: 'Plus de place dans ce garage',
  bien_gele: 'Ce bien est gelé par le fisc',
  bien_occupe: 'Quelqu\'un y habite',
  reperes_pleins: `Déjà ${NAV.markersMax} repères`,
  deja_connu: 'Tu connais déjà ce quartier',
  trop_tard: 'Trop tard',
  relation_insuffisante: 'Il ne te fait pas assez confiance',
  respect_insuffisant: 'On ne te respecte pas assez ici',
  points_insuffisants: 'Pas assez de points de réputation',
  conditions_non_remplies: 'Pas encore possible',
  telephone_absent: 'Tu n\'as plus de téléphone',
  telephone_eteint: 'Ton téléphone est éteint',
  batterie_vide: 'Plus de batterie',
  pas_de_reseau: 'Pas de réseau ici',
  telephone_en_main: 'Range d\'abord ton téléphone',
  mains_prises: 'Tu as les mains prises',
  numero_inconnu: 'Tu n\'as pas son numéro',
  ligne_occupee: 'Tu es déjà en ligne',
  plus_d_appels: 'Plus d\'appels sur ce téléphone',
  deja_en_route: 'Il est déjà en route',
  rendezvous_en_cours: 'Tu as déjà rendez-vous avec lui',
  galerie_pleine: 'Ta galerie est pleine',
};
/** La porte de la salle des coffres, seul devant. */
export const VAULT_ALONE = 'Il faut être deux devant la porte';
/** Ils l'ouvraient à deux, l'autre n'y est plus. */
export const VAULT_AWAY = 'Ton homme s\'est éloigné';
/** Pas encore commencé : il vient se mettre en place. */
export const VAULT_COMING = 'Ton homme arrive';
export const ORDER_FAILED: Partial<Record<RejectReason, string>> = {
  introuvable: 'Cible perdue', inutile: 'Pas besoin', plus_de_munitions: 'À sec !', pas_encore_disponible: 'Impossible',
  homme_indisponible: 'N\'écoute plus !', equipe_invalide: VAULT_ALONE,
  sac_plein: 'Ton sac est plein, le reste est encore là',
};

/**
 * Un coup dans un lieu. Une nouvelle sorte de `MissionKind` arrive ici d'elle-même : sans nom ni texte dans `SITES`, `tsc` refuse.
 * Les vieux coups et les actions sans lieu sont les seuls à en sortir.
 */
export type SiteKind = Exclude<MissionKind, 'sortie' | 'braquage' | 'prise' | 'defense' | 'racket' | 'fourgon' | 'livraison'>;
/** Le nom du coup, et ce qu'il demande en une phrase. */
const SITES: Record<SiteKind, { name: string; gain: string }> = {
  entrepot: { name: ACTIONS.entrepot.name, gain: `${ACTIONS.entrepot.cratesToWin} caisses de contrebande sur ${ACTIONS.entrepot.crates} suffisent` },
  bijouterie: { name: ACTIONS.bijouterie.name, gain: `${ACTIONS.bijouterie.showcasesToWin} vitrines sur ${ACTIONS.bijouterie.showcases} suffisent` },
  train_fret: { name: 'Le train de fret', gain: `${ACTIONS.train_fret.wagonsToWin} wagons à fouiller. Une camionnette garée tout près multiplie le butin par ${ACTIONS.train_fret.vanMult}` },
  coffre_banque: { name: 'La salle des coffres', gain: `${ACTIONS.coffre_banque.lockersToWin} casiers sur ${ACTIONS.coffre_banque.lockers} suffisent. La porte demande ${ACTIONS.coffre_banque.doorMen} hommes pendant ${ACTIONS.coffre_banque.doorTime} secondes` },
  vente_encheres: { name: 'La vente aux enchères', gain: `${ACTIONS.vente_encheres.lotsToWin} lots sur ${ACTIONS.vente_encheres.lots} suffisent` },
};
export const isSiteKind = (kind: string): kind is SiteKind => kind in SITES;
/** L'action d'un lieu : elle porte son nom, sauf l'entrepôt. */
export const siteKind = (id: SiteId): SiteKind => {
  const kind = id === 'entrepot_port' ? 'entrepot' : id;
  if (isSiteKind(kind)) return kind;
  throw new Error(`Coup sans nom : ${id}`);
};
export const siteName = (id: SiteId): string => SITES[siteKind(id)].name;
/** Ce qu'un jalon annonce : un coup que la ville n'a pas encore se tait. */
export const openUnlocks = (map: MapDef, ids: readonly UnlockId[]): UnlockId[] => ids.filter((id) => !SITE_IDS.includes(id) || map.sites.some((x) => x.id === id));
const UNLOCK_NAMES: Partial<Record<UnlockId, string>> = {
  racket: 'Racket', livraison: 'Livraison', entrepot_port: 'Entrepôt du Port', garage_planque: 'Garage de la planque',
  recrutement: 'Recrutement', prise_rue: 'Prise de rue', pot_de_vin: 'Pots-de-vin', relance_bonus: 'Relance des bonus',
  missions_equipe: 'Missions d\'équipe', blanchiment: 'Blanchiment', avocat: 'Avocat', immobilier: 'Immobilier',
  concessionnaire: 'Concessionnaire', galeriste: 'La Galeriste', villas: 'Villas',
  contact_police: 'Contact au commissariat (dossiers connus deux fois plus tôt)', agence: 'Agence immobilière', tenor: 'Ténor du barreau',
};
export function unlockName(id: UnlockId): string {
  if (id in STREETS) return STREETS[id as keyof typeof STREETS].name;
  if (id in BUSINESS.types) return BUSINESS.types[id as keyof typeof BUSINESS.types].name;
  if (id in HIDEOUT.rooms) return HIDEOUT.rooms[id as keyof typeof HIDEOUT.rooms].name;
  return UNLOCK_NAMES[id] ?? (isSiteKind(id) ? siteName(id) : id);
}
export function unlockHint(id: UnlockId): string {
  const by = MILESTONE_IDS.find((m) => MILESTONES[m].unlocks.includes(id));
  return by ? `Demande le jalon «\u00a0${MILESTONES[by].name}\u00a0»` : REASONS.verrouille;
}
/** Ce qu'il peut dépenser : l'argent sale paie d'abord, sauf pour ce qui se déclare. */
export const wallet = (s: GameState, clean = false): Resources => (clean ? s.resources : { ...s.resources, money: s.resources.money + dirtyOf(s) });
export function missing(state: GameState, cost: Cost, clean = false): string {
  const r = wallet(state, clean);
  const parts: string[] = [];
  if (cost.money > r.money) parts.push(`${money(Math.ceil(cost.money - r.money))}${clean ? ' d\'argent propre' : ''}`);
  if (cost.materials > r.materials) parts.push(`${int(Math.ceil(cost.materials - r.materials))} matériaux`);
  if (cost.influence > r.influence) parts.push(`${int(Math.ceil(cost.influence - r.influence))} influence`);
  if (cost.parts > r.parts) parts.push(`${int(Math.ceil(cost.parts - r.parts))} pièces`);
  return parts.length ? `Il manque ${parts.join(' et ')}` : REASONS.trop_cher;
}
/** Les écrans de la V3 n'apparaissent qu'une fois ouverte : rien ne promet ce qui n'existe pas. */
export const v3Open = (map: MapDef): boolean => content(map).milestones.includes('premier_cambriolage');

// --- V3 -------------------------------------------------------------------------------------

/** Pourquoi on l'a remarqué, vu du joueur. */
export const CAUSES: Record<NoticeCause, string> = {
  bruit: 'il t\'a entendu', vue: 'il t\'a vu', arme: 'il a vu ton arme', porte_ouverte: 'il a trouvé la porte ouverte',
  corps: 'il a trouvé un corps', lumiere: 'il a vu la lumière', souvenir: 'il t\'a reconnu',
};
export const FAMILIES: Record<GoodFamily, string> = { bijoux: 'les bijoux', electronique: 'l\'électronique', maison: 'le contenu des maisons', art: 'l\'art' };
/** « Paie mieux l'art » : la spécialité d'un receleur au goût fixe. null : ses goûts changent. */
export const specialty = (id: FenceId): string | null => { const { loves } = FINANCE.fences[id]; return loves ? `Paie mieux ${FAMILIES[loves]}` : null; };
export const SERVICE_NAMES: Record<ServiceKind, (fenceId: FenceId | null) => string> = {
  receleur: (id) => (id ? FINANCE.fences[id].name : 'Receleur'), boutique: () => 'La boutique', concessionnaire: () => 'Le concessionnaire',
  avocat: () => 'L\'avocat', hopital: () => 'L\'hôpital',
};
export const HOME_NAMES: Record<HomeLevel, string> = { modeste: 'Maison modeste', moyen: 'Maison ordinaire', aise: 'Belle maison', luxe: 'Maison de luxe' };
export const FLAT_NAMES: Record<HomeLevel, string> = { modeste: 'Appartement modeste', moyen: 'Appartement ordinaire', aise: 'Bel appartement', luxe: 'Appartement de luxe' };
/** `<immeuble>/<étage>/<porte>`. `<bâtiment>/0/maison` est une maison des quartiers neufs. */
export const isFlat = (homeId: string): boolean => homeId.includes('/') && !homeId.endsWith('/0/maison');
/** Où il est dans un bâtiment : « Maison », le nom du lieu au rez-de-chaussée, sinon l'étage. */
export const floorTitle = (map: MapDef, tower: TowerDef | null | undefined, floor: number): string =>
  (floor === 0 && (tower?.house ? 'Maison' : tower?.venue && venueById(map, tower.id)?.name)) || floorName(floor);
export const REMOTE_NAMES: Record<RemoteKind, string> = {
  attaquer: 'Attaque', defendre: 'Défense', racketter: 'Racket', cambrioler: 'Cambriolage', escorter: 'Escorte', surveiller: 'Surveillance',
};
/** Nom d'un quartier, null : hors quartier. */
export const zoneName = (id: DistrictId | null): string => (id === null ? 'Hors de la ville' : DISTRICTS[id].name);
export function targetName(map: MapDef, t: RemoteTarget): string {
  if (t.type === 'rue') return STREETS[t.streetId].name;
  if (t.type === 'commerce') return SHOPS[t.shopId].name;
  return homeName(map, t.homeId);
}
/** « Belle maison, Rue du Moulin », ou « Bel appartement, Promenade de la Baie, 4e étage ». */
export function homeName(map: MapDef, homeId: string): string {
  // Une boutique d'un lieu porte le nom du lieu, ou le sien dans une galerie.
  const [venueId, floor, shop] = homeId.split('/'), venue = VENUES[venueId!];
  if (venue && (!floor || floor === '0')) return venue.shops?.[shop ?? ''] ?? venue.name;
  const home = homeById(map, homeId);
  if (!home) return isFlat(homeId) ? 'Un appartement' : 'Une maison';
  const kind = home.kind === 'commerce' ? 'Boutique' : (isFlat(homeId) ? FLAT_NAMES : HOME_NAMES)[home.level];
  return `${kind}, ${placeOf(map, { streetId: home.streetId, pos: home.doorOutside })}${home.floor === undefined || !isFlat(homeId) ? '' : `, ${floorName(home.floor)}`}`;
}

export const MISSION_NAMES: Record<MissionKind, string> = {
  sortie: 'Balade', braquage: 'Braquage', prise: 'Prise de rue', defense: 'Défense',
  racket: ACTIONS.racket.name, fourgon: ACTIONS.fourgon.name, livraison: ACTIONS.livraison.name,
  entrepot: SITES.entrepot.name, bijouterie: SITES.bijouterie.name,
  train_fret: SITES.train_fret.name, coffre_banque: SITES.coffre_banque.name, vente_encheres: SITES.vente_encheres.name,
};
export const missionTitle = (kind: MissionKind, street: keyof typeof STREETS): string =>
  kind === 'sortie' ? DISTRICTS[STREETS[street].district].name : kind === 'braquage' ? 'Épicerie de nuit' : (isSiteKind(kind) && siteWay(kind, street)) || STREETS[street].name;
/** La vraie voie devant un gros coup : sa rue à prendre n'est que la plus proche. */
function siteWay(kind: SiteKind, street: keyof typeof STREETS): string | undefined {
  const map = getMap(), mine = map.sites.filter((x) => siteKind(x.id) === kind), site = mine.find((x) => x.streetId === street) ?? mine[0];
  return site && wayAt(map, siteSpot(site))?.name;
}
export const STAGES: Record<MissionStage, string> = {
  approche: 'Pas encore repérés', action: 'L\'alerte est donnée', fuite: 'Il faut sortir', terminee: 'Terminé',
};
export const OUTCOMES: Record<MissionKind, Record<MissionOutcome, string>> = {
  sortie: { victoire: 'De retour', repli: 'De retour', defaite: 'Débâcle' },
  braquage: { victoire: 'Coup réussi', repli: 'Repli', defaite: 'Débâcle' },
  prise: { victoire: 'La rue est à nous', repli: 'Repli', defaite: 'Débâcle' },
  defense: { victoire: 'Rue défendue', repli: 'Repli', defaite: 'Débâcle' },
  racket: { victoire: 'Affaire conclue', repli: 'Il a refusé', defaite: 'Débâcle' },
  fourgon: { victoire: 'Fourgon vidé', repli: 'Fourgon perdu', defaite: 'Débâcle' },
  entrepot: { victoire: 'Entrepôt vidé', repli: 'Repli', defaite: 'Débâcle' },
  bijouterie: { victoire: 'Coup réussi', repli: 'Repli', defaite: 'Débâcle' },
  livraison: { victoire: 'Livré', repli: 'Livraison perdue', defaite: 'Débâcle' },
  train_fret: { victoire: 'Train vidé', repli: 'Repli', defaite: 'Débâcle' },
  coffre_banque: { victoire: 'Coffre vidé', repli: 'Repli', defaite: 'Débâcle' },
  vente_encheres: { victoire: 'Adjugé', repli: 'Repli', defaite: 'Débâcle' },
};
/** Le lieu ou le gain, dit en une ligne, d'une action lancée en ville. */
export const ACTION_GAINS: Record<SiteKind, string> & Partial<Record<MissionKind, string>> = {
  fourgon: `${ACTIONS.fourgon.crates} caisses de fonds à l'arrière`,
  entrepot: SITES.entrepot.gain, bijouterie: SITES.bijouterie.gain, train_fret: SITES.train_fret.gain, coffre_banque: SITES.coffre_banque.gain, vente_encheres: SITES.vente_encheres.gain,
  livraison: `${money(ACTIONS.livraison.pay)}, plus ${money(ACTIONS.livraison.intactBonus)} si la camionnette arrive intacte`,
};
const COUNTS = ['', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit'];
export const lossText = (n: number): string => `${COUNTS[n] ?? n} homme${n > 1 ? 's' : ''} perdu${n > 1 ? 's' : ''}`;
export const BODY: Record<BodyPart, { name: string; effect: string }> = {
  jambe: { name: 'Jambe', effect: 'marche lentement' },
  bras: { name: 'Bras', effect: 'vise mal' },
  torse: { name: 'Torse', effect: 'risque de saigner' },
};
/** Difficulté d'une rue, de 1 à 10. */
const DIFFICULTIES = ['Facile', 'Sérieux', 'Tendu', 'Dangereux', 'Très dangereux', 'Redoutable', 'Mortel', 'Sans pitié', 'Infernal', 'Presque impossible'] as const;
export const DIFFICULTY_MAX = DIFFICULTIES.length;
export const difficultyName = (n: number): string => DIFFICULTIES[Math.min(DIFFICULTY_MAX, Math.max(1, n)) - 1]!;
/** Ce que pense un quartier de nous, de -100 à +100. */
export const reputationName = (v: number): string => (v <= -60 ? 'Terreur' : v <= -20 ? 'Craints' : v < 20 ? 'Inconnus' : v < 60 ? 'Appréciés' : 'Respectés');
/** « Rue du Casino » devient « rue du Casino » au milieu d'une phrase, avec son article. */
export function theStreet(name: string): string {
  return inSentence(name);
}
export const COVER_NAMES = { aucune: 'À découvert', basse: 'Couverture basse', haute: 'Couverture haute' } as const;

const PLURALS: Partial<Record<EnemyId, string>> = {
  docker: 'hommes de main', docker_pompe: 'hommes de main au fusil', soldat: 'soldats', tireur: 'tireurs', garde_corps: 'gardes du corps', garde_prive: 'gardes du corps', tueur: 'tueurs',
  intervention: 'hommes de l\'intervention', intervention_bouclier: 'boucliers', convoyeur: 'convoyeurs',
  frappe: 'petites frappes', cogneur: 'cogneurs', mitrailleur: 'mitrailleurs', agent: 'agents', agent_pompe: 'agents au fusil à pompe',
};
export function squadText(squad: SquadData): string {
  return (Object.entries(squad) as [EnemyId, number][])
    .map(([id, n]) => ENEMIES[id].name.startsWith('Le ') ? ENEMIES[id].name.toLowerCase().replace(/^le \S/, (t) => t.toUpperCase().replace('LE', 'le')) : `${n} ${n > 1 ? (PLURALS[id] ?? ENEMIES[id].name.toLowerCase()) : ENEMIES[id].name.toLowerCase()}`)
    .join(', ');
}
export const squadSize = (squad: SquadData): number => Object.values(squad).reduce((a, b) => a + (b ?? 0), 0);
/** Le détail si on le connaît, sinon le nombre et le gang : la rue vient de changer de mains. */
export const foesText = ({ squad, count, gang }: Foes): string => (squad ? squadText(squad) || 'personne'
  : `${count} homme${count > 1 ? 's' : ''} ${of(GANGS[gang].name)}`);

// --- Objets ------------------------------------------------------------------

export const isWeapon = (id: ItemBaseId): id is WeaponId => id in WEAPONS;
const isProtection = (id: ItemBaseId): id is ProtectionId => id in GEAR.protections;
export function itemData(base: ItemBaseId): { name: string; description: string } {
  if (isWeapon(base)) return WEAPONS[base];
  return isProtection(base) ? GEAR.protections[base] : GEAR.accessories[base];
}

const MOD_NAMES: Record<StatModId, string> = {
  tir: 'Tir', corps_a_corps: 'Corps à corps', discretion: 'Discrétion', debrouille: 'Débrouille', effraction: 'Effraction',
  pv: 'Vie', armure: 'Armure', chargeur: 'Chargeur', vitesse: 'Vitesse', precision: 'Précision', degats: 'Dégâts',
  cadence: 'Cadence', portee: 'Portée', recharge: 'Recharge', stress_gain: 'Stress subi', stress_recup: 'Récupération',
  suppression: 'Suppression', bruit: 'Bruit', soin: 'Soins', salaire: 'Salaire', loyaute_gain: 'Gain de loyauté',
  loyaute_perte: 'Perte de loyauté', xp: 'Expérience',
};
const FLAT = new Set<StatModId>(['tir', 'corps_a_corps', 'discretion', 'debrouille', 'pv', 'armure', 'chargeur']);
const LESS_IS_BETTER = new Set<StatModId>(['stress_gain', 'bruit', 'salaire', 'loyaute_perte']);
export function modText(id: StatModId, value: number): string {
  const name = id in BONUSES.bonuses ? BONUSES.bonuses[id as keyof typeof BONUSES.bonuses].name : MOD_NAMES[id];
  return `${name} ${signed(value, FLAT.has(id) ? int(Math.round(Math.abs(value))) : pct(Math.abs(value)))}`;
}
export const modIsGood = (id: StatModId, value: number): boolean => LESS_IS_BETTER.has(id) ? value < 0 : value > 0;

export interface StatLine { id: string; name: string; value: number; text: string; lessIsBetter: boolean }
/** Valeurs réelles d'un objet, bonus compris. */
export function itemStats(item: Item): StatLine[] {
  const mods: StatMods = {};
  const add = (more: StatMods) => {
    for (const [k, v] of Object.entries(more) as [StatModId, number][]) mods[k] = (mods[k] ?? 0) + v;
  };
  for (const b of item.bonuses) add({ [b.id]: b.value });
  const m = (id: StatModId) => mods[id] ?? 0;
  const lines: StatLine[] = [];
  const line = (id: string, name: string, value: number, text: string, lessIsBetter = false) =>
    lines.push({ id, name, value, text, lessIsBetter });
  if (isWeapon(item.base)) {
    const w = WEAPONS[item.base];
    const damage = w.damage * (1 + m('degats'));
    line('degats', 'Dégâts', damage * w.pellets, w.pellets > 1 ? `${w.pellets} × ${dec(damage)}` : dec(damage));
    line('precision', 'Précision', w.accuracy + m('precision'), signed(w.accuracy + m('precision'), pct(Math.abs(w.accuracy + m('precision')))));
    const cycle = w.burst > 1 ? w.fireInterval * (w.burst + 3) : w.fireInterval;
    const rate = (w.burst / cycle) * (1 + m('cadence'));
    line('cadence', w.melee ? 'Coups par seconde' : 'Tirs par seconde', rate, dec(rate));
    if (!w.melee) {
      const range = 1 + m('portee');
      line('portee', 'Portée', w.rangeBest * range, `${int(Math.round(w.rangeBest * range))} à ${int(Math.round(w.rangeMax * range))} m`);
      line('chargeur', 'Chargeur', w.magSize + m('chargeur'), int(Math.round(w.magSize + m('chargeur'))));
      const reload = w.reloadTime / (1 + m('recharge'));
      line('recharge', 'Recharge', reload, `${dec(reload)} s`, true);
    }
    const noise = w.noise * (1 + m('bruit'));
    line('bruit', 'Bruit', noise, pct(noise), true);
    return lines;
  }
  if (isProtection(item.base)) add(GEAR.protections[item.base].mods);
  else {
    const a = GEAR.accessories[item.base];
    add(a.mods);
    if (a.uses) line('uses', 'Utilisations', a.uses, int(a.uses));
    if (a.throwRange) {
      line('portee', 'Portée de lancer', a.throwRange, `${a.throwRange} m`);
      if (a.damagePerSecond) line('feu', 'Feu', a.damagePerSecond * a.duration, `${a.damagePerSecond} par s, ${a.duration} s`);
    }
  }
  for (const [id, v] of Object.entries(mods) as [StatModId, number][]) {
    line(id, MOD_NAMES[id], v, signed(v, FLAT.has(id) ? int(Math.round(Math.abs(v))) : pct(Math.abs(v))), LESS_IS_BETTER.has(id));
  }
  return lines;
}
/** « souvent vide de 9 h à 18 h ». `empty` : `homeFacts().empty`. */
export function emptyText(empty: HomeFacts['empty']): string {
  if (!empty) return '';
  if (empty === 'jamais') return 'rarement vide';
  return empty.from === empty.to ? 'toujours vide' : `souvent vide de ${empty.from} h à ${empty.to} h`;
}
