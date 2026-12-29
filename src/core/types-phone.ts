/**
 * Contrats du téléphone. Seul `architecte` modifie ce fichier. Mêmes règles que `types.ts`, qui le réexporte : toujours
 * importer depuis `types.ts`. Règles du jeu : docs/GDD-TELEPHONE.md. Qui écrit quoi : docs/ARCHITECTURE.md, « Téléphone ».
 * Travail par agent : docs/TELEPHONE-CONSIGNES.md, « Vagues ».
 *
 * Propriétaire de l'état : `src/core/phone`. Rien n'agit tant que `PHONE_OPEN` (`query.ts`) est faux.
 * Temps : `at`, `until`, `nextAt`... sont des instants de `time.now`, en secondes. Seule la batterie se compte en jours de jeu.
 * Texte : jamais de phrase dans l'état. Un `TextRef` désigne une clé de `src/data/phone-texts.json` et ses paramètres.
 */
import type {
  CharacterModelId, ClientId, Command, EntityId, FenceId, GangId, GoodId, Memo, NavTarget, RejectReason, ShopId, StreetId, SupplyId,
  Vec2, VehicleId,
} from './types';

// ---------------------------------------------------------------------------
// Textes
// ---------------------------------------------------------------------------

/**
 * `variant` : numéro tiré au moment où la phrase est dite, puis gardé : elle ne change pas à la relecture. Il est pris modulo le
 * nombre de variantes écrites. `params` : noms propres, sommes, noms de rue ; `{nom}` est remplacé dans la phrase.
 */
export interface TextRef { key: string; variant: number; params: Record<string, string | number> }

// ---------------------------------------------------------------------------
// L'appareil
// ---------------------------------------------------------------------------

export const PHONE_MODELS = ['normal', 'jetable'] as const;
export type PhoneModel = (typeof PHONE_MODELS)[number];

/** `libre`, puis `douteux` (premiers signes), puis `ecoute` : ce qui se dit sur ce numéro sert à la police. */
export const LINE_WATCHES = ['libre', 'douteux', 'ecoute'] as const;
export type LineWatch = (typeof LINE_WATCHES)[number];
/** Ce qui trahit l'écoute, à montrer au joueur. */
export const LINE_SIGNS = ['gresillement', 'voiture_garee', 'avertissement'] as const;
export type LineSign = (typeof LINE_SIGNS)[number];

/** Un appareil et son numéro. Jeter l'appareil, c'est perdre le numéro, son usure et sa surveillance. */
export interface PhoneDevice {
  model: PhoneModel;
  /** À afficher. Tiré de la graine de la partie, sans `ctx.rng`. */
  number: string;
  /** null : sans limite. Jetable : appels sortants restants, `PHONE.burner.calls` au départ. */
  callsLeft: number | null;
  /** Usure du numéro, 0 à 100 : appels et messages louches. */
  wear: number;
  watch: LineWatch;
  /** Début de la surveillance en cours. null : numéro libre. */
  watchedSince: number | null;
  /** Signes déjà montrés. */
  signs: LineSign[];
  boughtAt: number;
}

export interface PhoneSettings {
  /** Aucune sonnerie : ni bruit pour les habitants, ni son. Il vibre. */
  silent: boolean;
  /** Numéros de choix, à partir de 0. Combien : `PHONE.choices`. */
  ringtone: number;
  wallpaper: number;
  shell: number;
  /** Faux : la batterie ne baisse plus. */
  battery: boolean;
}

/** Du plus lisible au moins lisible à l'écran d'accueil. Une application sans système derrière n'est pas dans `PHONE.apps`. */
export const APP_IDS = [
  'contacts', 'messages', 'appels', 'carte', 'equipe', 'banque', 'photo', 'marche', 'annonces', 'garage', 'actus', 'radio', 'contrats',
  'agenda', 'reglages',
] as const;
export type AppId = (typeof APP_IDS)[number];

// ---------------------------------------------------------------------------
// Contacts
// ---------------------------------------------------------------------------

export const FRIEND_IDS = ['serveuse', 'chauffeur', 'infirmier', 'boxeuse', 'photographe', 'docker'] as const;
export type FriendId = (typeof FRIEND_IDS)[number];
/** Métiers qui n'ont ni comptoir ni habitant dans la ville : ils n'existent que par leur numéro. */
export const TRADE_IDS = ['medecin', 'mecanicien', 'informateur', 'taxi'] as const;
export type TradeId = (typeof TRADE_IDS)[number];

/** Rubrique de la fiche. `famille` et `conquêtes` n'existent pas dans le jeu. */
export const CONTACT_KINDS = [
  'homme', 'ami', 'habitant', 'receleur', 'boutique', 'concessionnaire', 'avocat', 'hopital', 'medecin', 'mecanicien', 'informateur',
  'client', 'commercant', 'locataire', 'rival', 'inconnu', 'taxi',
] as const;
export type ContactKind = (typeof CONTACT_KINDS)[number];

/** Qui est au bout du fil. Tout ce qui existe ailleurs y reste : on ne copie ici ni nom, ni place, ni état. */
export type ContactRef =
  | { type: 'homme'; manId: EntityId }
  | { type: 'ami'; friendId: FriendId }
  /** `Person.id`, génération comprise. */
  | { type: 'habitant'; personId: string }
  /** `ServiceDef.id` : receleur, boutique, concessionnaire, avocat, hôpital. */
  | { type: 'service'; serviceId: string }
  | { type: 'metier'; tradeId: TradeId }
  | { type: 'client'; clientId: ClientId }
  | { type: 'commerce'; shopId: ShopId }
  /** Le locataire en place à cette date (`Tenant.since`) : un autre locataire est un autre contact. */
  | { type: 'locataire'; propertyId: string; since: number }
  | { type: 'rival'; gangId: GangId }
  /** Numéro masqué ou faux numéro. `key` : libre, stable. */
  | { type: 'inconnu'; key: string };

export const CONTACT_MOODS = ['content', 'neutre', 'inquiet', 'fache'] as const;
export type ContactMood = (typeof CONTACT_MOODS)[number];

/** Une ligne de l'historique de la fiche. `PHONE.contacts.historyMax` au plus. */
export interface ContactNote { at: number; text: TextRef }

export interface Contact {
  /** Toujours `contactIdOf(ref)`, par exemple 'homme:12' ou 'ami:docker'. Jamais un `EntityId`. */
  id: string;
  kind: ContactKind;
  ref: ContactRef;
  /** On l'a vu en vrai. null : pas encore. */
  metAt: number | null;
  /** Son numéro est connu : on peut l'appeler et lui écrire. Un contact sans numéro n'est pas dans le répertoire. */
  hasNumber: boolean;
  /**
   * 0 à 100. Lue par `relationOf`, jamais directement : pour un homme, un habitant et un client, la valeur vient de leur propre
   * système (loyauté, opinion, relation du commanditaire) et ce champ ne sert pas.
   */
  relation: number;
  mood: ContactMood;
  favorite: boolean;
  /** Dernier échange. L'oubli se compte d'ici, en temps joué : jamais pendant une absence. */
  lastAt: number;
  /** Fâché ou occupé : ne répond pas avant cet instant. 0 : rien. */
  awayUntil: number;
  /** Il n'est plus joignable, sa conversation reste. */
  gone: 'mort' | 'parti' | null;
  history: ContactNote[];
  memo: Memo;
}

/** Un ami écrit. Absent de `friends` : jamais croisé. Texte, avantage et lieu de rencontre : données. */
export interface FriendState {
  id: FriendId;
  /** Étapes de son histoire déjà vécues, 0 à 3. */
  step: 0 | 1 | 2 | 3;
  /** Prochaine étape possible, null quand l'histoire est finie. */
  nextStepAt: number | null;
  /** Prochaine faveur possible. */
  favorAt: number;
  memo: Memo;
}
/** Ce qu'on demande à un ami. Relation demandée par chacun : `PHONE.friends.favors`. */
export const FAVOR_IDS = ['bar', 'service', 'voiture', 'combat', 'cadeau', 'mission'] as const;
export type FavorId = (typeof FAVOR_IDS)[number];

/** Accord avec un gang rival. `world` et `ai` le lisent par `phone.pactWith`. */
export const PACT_KINDS = ['treve', 'partage'] as const;
export type PactKind = (typeof PACT_KINDS)[number];
export interface Pact { gangId: GangId; kind: PactKind; streetId: StreetId | null; until: number }

// ---------------------------------------------------------------------------
// Appels
// ---------------------------------------------------------------------------

export const NO_ANSWER_REASONS = ['dort', 'travaille', 'en_mission', 'blesse', 'en_prison', 'dette', 'fache', 'mort'] as const;
export type NoAnswerReason = (typeof NO_ANSWER_REASONS)[number];

/** Ce qu'on demande à un homme, un ami ou un livreur qui se déplace. */
export const TRIP_PURPOSES = ['rejoindre', 'chercher', 'couvrir', 'rentrer', 'livrer', 'amener_voiture', 'rendezvous'] as const;
export type TripPurpose = (typeof TRIP_PURPOSES)[number];

/** Demande de venue. `vehicleId` : une voiture de `state.garage`, seulement avec 'voiture' ; ou celle de `traffic.lastCar`, avec 'amener_voiture'. null : la sienne, ou à pied. */
export interface TripRequest { purpose: TripPurpose; mode: 'pied' | 'voiture'; vehicleId: EntityId | null }

/** Une commande d'un système existant, telle que son écran l'enverrait. Aucun champ `undefined` : elle est gardée dans l'état. */
export type SystemCommand = Exclude<Command, PhoneCommand>;

/** Effet d'un choix ou d'une réponse rapide. */
export type PhoneEffect =
  /** Politesse, refus ou information : la conversation finit là. */
  | { type: 'rien' }
  /** La conversation continue par cette réplique et ses choix. */
  | { type: 'suite'; key: string }
  /** `sim` passe la commande au système concerné, avec tous ses contrôles. Le choix est refusé si elle l'est. */
  | { type: 'commande'; command: SystemCommand }
  | { type: 'venue'; request: TripRequest }
  | { type: 'marche'; request: DealRequest }
  | { type: 'faveur'; favor: FavorId }
  | { type: 'pacte'; kind: PactKind; streetId: StreetId | null }
  /** Réponse à un événement en cours. `answer` : clé libre, propre à l'événement. */
  | { type: 'evenement'; incidentId: EntityId; answer: string };

export interface CallChoice {
  /** Unique dans l'appel ou le message. */
  id: string;
  label: TextRef;
  effect: PhoneEffect;
}

/** Un seul appel à la fois. */
export interface PhoneCall {
  id: EntityId;
  contactId: string;
  direction: 'entrant' | 'sortant';
  /** `sonne` : pas encore décroché. `parle` : une réplique et 2 à 4 choix à l'écran. `sans_reponse` : `noAnswer` dit pourquoi. */
  stage: 'sonne' | 'parle' | 'sans_reponse';
  startedAt: number;
  /** Fin de l'étape si personne ne fait rien : sonnerie perdue, silence, message de non-réponse lu. */
  until: number;
  line: TextRef | null;
  choices: CallChoice[];
  noAnswer: NoAnswerReason | null;
  /** Événement qu'il annonce, ou null. */
  incidentId: EntityId | null;
  /** Appareil qui sert. */
  model: PhoneModel;
}
/** Il rappellera. Annulé s'il meurt. */
export interface Callback { contactId: string; at: number; text: TextRef | null }
/** Journal des appels, `PHONE.calls.logMax` au plus. */
export interface CallLogEntry {
  contactId: string;
  at: number;
  direction: PhoneCall['direction'];
  outcome: 'fini' | 'refuse' | 'manque' | 'sans_reponse';
  /** Faux : un appel manqué encore à signaler. */
  seen: boolean;
}

// ---------------------------------------------------------------------------
// Messages et photos
// ---------------------------------------------------------------------------

export type MessageAttachment =
  /** Un clic pose la destination, avec l'itinéraire (`set_target`). */
  | { type: 'lieu'; target: NavTarget; streetId: StreetId | null }
  /** Une photo de la galerie si `photoId` y est encore ; sinon, `subject` suffit à la dessiner. */
  | { type: 'photo'; photoId: EntityId | null; subject: PhotoSubject };

export interface Message {
  id: EntityId;
  at: number;
  from: 'moi' | 'lui';
  text: TextRef;
  attachment: MessageAttachment | null;
  /** Réponses rapides encore possibles, 4 au plus. Vide une fois répondu ou trop tard. */
  replies: CallChoice[];
  /** Après cet instant, les réponses s'effacent. null : pas de limite. */
  repliesUntil: number | null;
  read: boolean;
  /** Parle d'une affaire : un indice si l'appareil est saisi. */
  compromising: boolean;
  /** Événement qu'il annonce, ou null. */
  incidentId: EntityId | null;
}

/** Ce qu'on voit sur la photo. L'interface la dessine à partir de là : aucune image dans la sauvegarde. */
export type PhotoSubject =
  | { type: 'maison'; homeId: string }
  | { type: 'cible'; contractId: EntityId }
  | { type: 'personne'; personId: string | null; model: CharacterModelId }
  /** `objectId` : `Vehicle.id`, ou `MapObject.id` d'une voiture garée. */
  | { type: 'voiture'; model: VehicleId; tint: number; objectId: EntityId | string | null }
  | { type: 'objet'; goodId: EntityId; good: GoodId }
  | { type: 'scene'; caseId: EntityId | null }
  /** Le joueur, sur les lieux d'un crime. */
  | { type: 'joueur'; caseId: EntityId | null };

/** Galerie, `PHONE.photosMax` (30) au plus. */
export interface Photo {
  id: EntityId;
  at: number;
  subject: PhotoSubject;
  pos: Vec2;
  streetId: StreetId | null;
  /** Prise par le joueur, sinon celui qui l'a envoyée. */
  fromContactId: string | null;
  compromising: boolean;
}

// ---------------------------------------------------------------------------
// Venues, livraisons et rendez-vous
// ---------------------------------------------------------------------------

export const TRIP_DELAYS = ['circulation', 'police', 'attaque', 'bloque'] as const;
export type TripDelay = (typeof TRIP_DELAYS)[number];

/**
 * Quelqu'un vient. Il est dans la ville en vrai : `unitIds` et `carId` sont dans `mission.units` et `traffic.vehicles`, et sa place
 * sur la carte est la leur (`tripPos`). Ouverte en sortie seulement ; finie avec elle.
 */
export interface Trip {
  id: EntityId;
  contactId: string;
  purpose: TripPurpose;
  mode: 'pied' | 'voiture';
  /** Homme du clan concerné, null pour un ami ou un livreur. */
  manId: EntityId | null;
  unitIds: EntityId[];
  carId: EntityId | null;
  from: Vec2;
  /** Où il va. Suit le joueur pour `rejoindre`, `chercher` et `couvrir`. */
  to: Vec2;
  stage: 'prepare' | 'route' | 'sur_place';
  startedAt: number;
  /** Arrivée prévue, retard compris. À recalculer d'après le chemin qui reste, une fois par seconde au plus. */
  arrivesAt: number;
  /** Secondes de retard sur la première annonce, et pourquoi. */
  delay: number;
  delayCause: TripDelay | null;
  dealId: EntityId | null;
  incidentId: EntityId | null;
  memo: Memo;
}

/**
 * Ce qui s'échange. Chacun vaut UNE commande existante (`phone.dealCommand`), jouée au moment de l'échange avec les prix, le plafond
 * du jour, les verrous et la bourse de son système. Seule la condition « être sur place » change : on s'est donné rendez-vous.
 */
export type DealTerms =
  /** `sell_goods`. Une annonce en ligne est ce marché-là, avec `online`. */
  | { type: 'vente'; fenceId: FenceId; goodIds: EntityId[]; online: boolean }
  /** `buy_supply`. */
  | { type: 'outil'; supplyId: SupplyId }
  /** `hire_lawyer`. */
  | { type: 'avocat' }
  /** `buy_car` : l'offre de `estate.forSale` qui a ce modèle, cette couleur et ce prix. */
  | { type: 'voiture'; model: VehicleId; tint: number; price: number; place: string }
  /** `repair_vehicle`, `disguise_vehicle`, `repaint_car` : le mécanicien passe au garage. */
  | { type: 'reparer'; vehicleId: EntityId }
  | { type: 'maquiller'; vehicleId: EntityId }
  | { type: 'repeindre'; vehicleId: EntityId; tint: number }
  /** Aucune commande : sa voiture lui est amenée par une venue `amener_voiture`. */
  | { type: 'amener'; vehicleId: EntityId }
  /** Le médecin passe voir un homme blessé : `economy.careFor`. */
  | { type: 'soin'; manId: EntityId };

/** `rendezvous` : on se retrouve dans la rue. `livraison` : on vient au joueur, ou à la planque. `atelier` : personne à voir. */
export const DEAL_WAYS = ['rendezvous', 'livraison', 'atelier'] as const;
export type DealWay = (typeof DEAL_WAYS)[number];
export interface DealRequest { terms: DealTerms; way: DealWay }

export interface Deal {
  id: EntityId;
  contactId: string;
  /** `ServiceDef.id` du comptoir qui vend ou achète : ses horaires et son verrou s'appliquent. null : atelier et soin. */
  serviceId: string | null;
  terms: DealTerms;
  way: DealWay;
  /** `prevu` : pas encore l'heure. `sur_place` : l'échange peut se faire. Conclu ou manqué, il quitte la liste. */
  stage: 'prevu' | 'sur_place';
  /** Lieu de l'échange. null : à la planque, ou au garage pour `atelier`. */
  pos: Vec2 | null;
  streetId: StreetId | null;
  madeAt: number;
  at: number;
  /** Il attend jusque-là. */
  until: number;
  /** Prix annoncé, à titre indicatif : celui de l'échange est celui du système à cet instant. Négatif : le joueur reçoit. */
  quote: number;
  tripId: EntityId | null;
  /** Piège. L'interface ne le montre jamais : elle ne connaît que les signes. */
  trap: 'police' | 'gang' | null;
  memo: Memo;
}

// ---------------------------------------------------------------------------
// Appels qui créent du jeu
// ---------------------------------------------------------------------------

export const INCIDENT_IDS = [
  /** Exemples de docs/GDD-TELEPHONE.md, partie 6. */
  'homme_encercle', 'dette_ami', 'commercant_police', 'rival_seul', 'photo_joueur', 'faux_numero',
  /** Les autres s'appuient sur : paies, circulation, receleurs, rues, voitures garées, enquêtes, vengeances, témoins, victimes. */
  'homme_avance', 'ami_en_panne', 'receleur_cherche', 'tuyau_rue', 'voiture_convoitee', 'avocat_perquisition', 'menace_anonyme',
  'temoin_hesitant', 'proche_victime',
] as const;
export type IncidentId = (typeof INCIDENT_IDS)[number];

export interface Incident {
  id: EntityId;
  kind: IncidentId;
  contactId: string;
  /** `annonce` : le joueur n'a pas répondu. `accepte` : il s'en occupe. Fini, il quitte la liste. */
  stage: 'annonce' | 'accepte';
  startedAt: number;
  /** Fin de l'étape en cours. Sans réponse, `ignore` ; accepté et trop tard, `echec`. */
  until: number;
  pos: Vec2 | null;
  streetId: StreetId | null;
  /** Unités créées pour lui, dans `mission.units`. */
  unitIds: EntityId[];
  /** Ce qu'il vise : `homme:12`, `commerce:epicerie`... Libre. */
  memo: Memo;
}

// ---------------------------------------------------------------------------
// Téléphone d'une victime
// ---------------------------------------------------------------------------

export interface VictimPhone {
  id: EntityId;
  /** `Person.id` de la victime, son dossier, et le proche qui appelle. */
  personId: string;
  caseId: EntityId | null;
  callerId: string | null;
  takenAt: number;
  nextRingAt: number;
  /** Doute du proche, 0 à 100. À 100, il prévient la police. */
  doubt: number;
}

// ---------------------------------------------------------------------------
// Relevé de la semaine
// ---------------------------------------------------------------------------

export const LEDGER_LINES = ['business', 'loyers', 'blanchiment', 'coups', 'ventes', 'achats', 'salaires', 'biens', 'justice', 'autre'] as const;
export type LedgerLine = (typeof LEDGER_LINES)[number];
/** Un jour de `clockOf`. Argent propre : jamais l'argent sale. 7 au plus. Écrit par `economy/phone.ts` seul. */
export interface LedgerDay { day: number; in: Partial<Record<LedgerLine, number>>; out: Partial<Record<LedgerLine, number>> }

// ---------------------------------------------------------------------------
// État
// ---------------------------------------------------------------------------

export interface PhoneState {
  /** Sorti : à l'écran et dans sa main. Lire par `isPhoneOut`. */
  out: boolean;
  /** Éteint : ni appel, ni message, ni traçage. Ce qui devait arriver attend. */
  on: boolean;
  /** 0 à 100. */
  battery: number;
  settings: PhoneSettings;
  /** Le sien. null : jeté, saisi ou perdu. Les contacts restent, il les connaît ; conversations et photos partent avec lui. */
  main: PhoneDevice | null;
  /** Jetable en poche. */
  burner: PhoneDevice | null;
  /** Celui qu'il tient. Sur le jetable : ni répertoire, ni conversations, ni applications. */
  inUse: PhoneModel;
  contacts: Contact[];
  friends: FriendState[];
  /** Clé = `Contact.id`. Du plus ancien au plus récent, `PHONE.messages.max` (50) au plus par contact. */
  messages: Record<string, Message[]>;
  photos: Photo[];
  call: PhoneCall | null;
  callbacks: Callback[];
  log: CallLogEntry[];
  trips: Trip[];
  deals: Deal[];
  incidents: Incident[];
  /** Événements déjà vécus et quand, pour ne pas les répéter. */
  incidentsSeen: Partial<Record<IncidentId, number>>;
  pacts: Pact[];
  victims: VictimPhone[];
  /** Applications débloquées en plus de `PHONE.apps`. */
  unlocked: AppId[];
  ledger: LedgerDay[];
  /** Étapes guidées déjà passées, 0 à 4, et rappels déjà montrés une fois. */
  guide: 0 | 1 | 2 | 3 | 4;
  hints: string[];
  /** Prochain message sans enjeu et prochain événement possibles. */
  nextLifeAt: number;
  nextIncidentAt: number;
  memo: Memo;
}

// ---------------------------------------------------------------------------
// Lu par l'interface, jamais sauvegardé
// ---------------------------------------------------------------------------

/** Écran d'accueil et pastilles. `key` stable d'une image à l'autre. */
export interface PhoneNotice {
  key: string;
  kind: 'message' | 'appel' | 'venue' | 'marche' | 'evenement' | 'batterie' | 'ligne' | 'agenda';
  text: TextRef;
  at: number;
  contactId: string | null;
}
/** Ce que propose un contact maintenant. `reason` : impossible, avec la raison du système concerné. */
export interface ChoiceOffer extends CallChoice { reason: RejectReason | null }

export interface AgendaItem {
  key: string;
  kind: 'loyer' | 'racket' | 'rendezvous' | 'proces' | 'contrat' | 'paie';
  at: number;
  text: TextRef;
  pos: Vec2 | null;
}
export interface WeekStatement {
  /** Argent propre maintenant. */
  balance: number;
  days: LedgerDay[];
  income: number;
  expense: number;
}
/** Un outil ou une tenue du marché noir, au prix de son comptoir. */
export interface MarketOffer { supplyId: SupplyId; serviceId: string; price: number; delay: number; reason: RejectReason | null }
/** Radio de police : ce qu'elle dit d'une patrouille ou d'un appel, avec retard. */
export interface PoliceCall { key: string; kind: 'patrouille' | 'appel'; at: number; streetId: StreetId | null; /** Nom de l'endroit. */ place: string }

// ---------------------------------------------------------------------------
// Commandes. Toutes commencent par `phone_`.
// ---------------------------------------------------------------------------

export type PhoneCommand =
  /** Sortir ou ranger. */
  | { type: 'phone_out'; out: boolean }
  | { type: 'phone_power'; on: boolean }
  /** Seuls les champs donnés changent. */
  | { type: 'phone_settings'; settings: Partial<PhoneSettings> }
  /** Passer du sien au jetable, ou l'inverse. */
  | { type: 'phone_use'; model: PhoneModel }
  /** Un appareil neuf : à la planque, ou devant une boutique. */
  | { type: 'phone_buy'; model: PhoneModel }
  /** Le jeter : numéro, conversations et photos disparaissent. */
  | { type: 'phone_throw'; model: PhoneModel }
  | { type: 'phone_unlock'; app: AppId }

  | { type: 'phone_favorite'; contactId: string; favorite: boolean }
  /** Touche E, face à lui : demander son numéro. */
  | { type: 'phone_ask_number'; ref: ContactRef }

  | { type: 'phone_call'; contactId: string }
  | { type: 'phone_answer'; accept: boolean }
  /** `choiceId` : un choix de l'appel en cours. */
  | { type: 'phone_choice'; choiceId: string }
  | { type: 'phone_hang_up' }

  /** `replyId` : une réponse rapide de ce message. */
  | { type: 'phone_reply'; contactId: string; messageId: EntityId; replyId: string }
  | { type: 'phone_read'; contactId: string }
  /** Efface une conversation entière, un message ou une photo. */
  | { type: 'phone_erase'; what: { type: 'conversation'; contactId: string } | { type: 'message'; contactId: string; messageId: EntityId } | { type: 'photo'; photoId: EntityId } }

  /** Faire revenir sur ses pas quelqu'un qui vient. */
  | { type: 'phone_cancel_trip'; tripId: EntityId }
  /** Depuis une application (marché, annonces, garage), sans passer par un appel. */
  | { type: 'phone_deal'; contactId: string; request: DealRequest }
  /** Au rendez-vous, touche E : `conclure` joue la commande du marché. */
  | { type: 'phone_settle'; dealId: EntityId; answer: 'conclure' | 'annuler' }

  /** Photographier ce qui est devant lui. */
  | { type: 'phone_photo'; subject: PhotoSubject }
  /** Envoyer une photo, à un receleur par exemple : il répond par une offre. */
  | { type: 'phone_send_photo'; contactId: string; photoId: EntityId }

  /** Touche E sur un corps, puis répondre au proche. */
  | { type: 'phone_take_victim'; bodyId: EntityId }
  | { type: 'phone_answer_victim'; victimPhoneId: EntityId; answer: 'mentir' | 'message' | 'ignorer' }
  /** S'en débarrasser : plus d'appel, plus de preuve sur soi. */
  | { type: 'phone_throw_victim'; victimPhoneId: EntityId };

/** En plus des refus communs. */
export type PhoneRejectReason =
  /** Jeté, saisi ou perdu ; éteint ; vide ; hors réseau. */
  | 'telephone_absent' | 'telephone_eteint' | 'batterie_vide' | 'pas_de_reseau'
  /** Il l'a en main : pas de lancer, pas de corps à porter. L'inverse : les mains sont prises. */
  | 'telephone_en_main' | 'mains_prises'
  | 'numero_inconnu' | 'ligne_occupee' | 'plus_d_appels'
  /** Déjà en chemin ; déjà un rendez-vous avec lui. */
  | 'deja_en_route' | 'rendezvous_en_cours' | 'galerie_pleine';

// ---------------------------------------------------------------------------
// Événements. Tous commencent par `phone_`.
// ---------------------------------------------------------------------------

export type PhoneEvent =
  // --- phone ---
  /** `coup` : on l'a frappé. `ordre` : un ordre de combat demande ses mains. `fin` : la sortie ou la ville s'arrête. */
  | { type: 'phone_moved'; out: boolean; cause: 'joueur' | 'coup' | 'ordre' | 'arret' | 'fin' }
  | { type: 'phone_power_changed'; on: boolean; cause: 'joueur' | 'batterie' }
  /** `faible` : une fois sous `PHONE.battery.low`. */
  | { type: 'phone_battery'; level: 'faible' | 'pleine' }
  /** Début de sonnerie. `silent` : vibre seulement, ni son dans la rue ni bruit pour les habitants. */
  | { type: 'phone_ringing'; callId: EntityId; contactId: string; silent: boolean; pos: Vec2 | null }
  /** `parle` : quelqu'un est au bout du fil. */
  | { type: 'phone_call_started'; callId: EntityId; contactId: string; direction: PhoneCall['direction'] }
  | { type: 'phone_line'; callId: EntityId; contactId: string; text: TextRef }
  | { type: 'phone_call_ended'; callId: EntityId; contactId: string; outcome: CallLogEntry['outcome']; reason: NoAnswerReason | null }
  /** `calm` : sans enjeu. `silent` : pas de son. */
  | { type: 'phone_message'; messageId: EntityId; contactId: string; from: Message['from']; calm: boolean; silent: boolean }
  | { type: 'phone_contact'; contactId: string; what: 'rencontre' | 'numero' | 'perdu' }
  | { type: 'phone_relation'; contactId: string; relation: number; delta: number }
  | { type: 'phone_friend'; friendId: FriendId; step: FriendState['step'] }
  | { type: 'phone_trip'; tripId: EntityId; contactId: string; what: 'part' | 'retard' | 'arrive' | 'finie' | 'annulee' | 'perdue'; arrivesAt: number }
  | { type: 'phone_deal_changed'; dealId: EntityId; contactId: string; what: 'convenu' | 'sur_place' | 'conclu' | 'manque' | 'annule' | 'piege'; reason: RejectReason | null }
  | { type: 'phone_photo_taken'; photoId: EntityId; subject: PhotoSubject['type']; pos: Vec2 }
  | { type: 'phone_incident'; incidentId: EntityId; kind: IncidentId; what: 'annonce' | 'accepte' | 'refuse' | 'ignore' | 'reussite' | 'echec' }
  | { type: 'phone_line_watched'; model: PhoneModel; watch: LineWatch; sign: LineSign | null }
  /** `compromising` : messages et photos devenus des indices. */
  | { type: 'phone_lost'; model: PhoneModel; cause: 'jete' | 'saisi'; compromising: number }
  | { type: 'phone_bought'; model: PhoneModel; price: number }
  | { type: 'phone_unlocked'; app: AppId }
  /** `perdu` : la police a trouvé le corps, ou l'affaire est finie. Il ne sert plus à rien, le joueur s'en débarrasse. */
  | { type: 'phone_victim'; victimPhoneId: EntityId; what: 'pris' | 'sonne' | 'repondu' | 'doute' | 'perdu' };
