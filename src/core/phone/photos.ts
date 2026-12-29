/**
 * Photos : ce qu'on peut prendre, garder et envoyer. Aucune image ici, seulement le sujet : l'interface le dessine.
 * Une photo ne vaut que par ce qu'elle déclenche ailleurs : repérage d'une maison, vente d'un objet, preuve d'une affaire.
 */
import { GOODS, PHONE, VEHICLES } from '../../data';
import { caseOfBody, photoValue } from '../crime';
import { fencePrice, sellableGoods } from '../economy';
import { personOfUnit } from '../npc';
import { distance, isActive, isUpstairs, newId, rectCenter, streetAt } from '../query';
import type { CallChoice, Contact, DealRequest, GameState, Photo, PhotoSubject, RejectReason, SimContext, SystemCommand, Vec2 } from '../types';
import { checkHomeCommand, getMap, sheetOf, streetHomesOf } from '../world';
import { contactById, noAnswerOf, serviceOf } from './contacts';
import { checkRequest } from './deals';
import { checkLine, wearLine } from './device';
import { addMessage, later, type Draft } from './messages';
import { pressRival, pressesRival } from './pacts';
import { bossOf, note, talk } from './people';

const P = PHONE.photo;
const same = (a: PhotoSubject, b: PhotoSubject): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Déjà dans la galerie : la même photo ne servirait à rien. Sauf une maison dont le repérage peut reprendre, et ce qu'on ne sait pas reconnaître. */
const isTaken = (state: GameState, x: PhotoSubject): boolean =>
  !(x.type === 'personne' && x.personId === null) && !(x.type === 'scene' && x.caseId === null) && state.phone.photos.some((p) => same(p.subject, x)) && photoCommand(state, x) === null;

/** Ce qu'il peut photographier devant lui, du plus près au plus loin, puis ce qu'il a volé. Pure. */
export function photoSubjects(state: GameState): PhotoSubject[] {
  const boss = state.phase === 'mission' && state.mission?.sortie?.player && !state.mission.sortie.civic ? bossOf(state) : null, out: { gap: number; subject: PhotoSubject }[] = [];
  if (boss && isActive(boss)) {
    const add = (pos: Vec2, range: number, subject: PhotoSubject) => { const gap = distance(pos, boss.pos); if (gap <= range) out.push({ gap, subject }); };
    for (const b of state.npc.bodies) if (b.vehicleId === null) add(b.pos, P.scene, { type: 'scene', caseId: caseOfBody(state, b.id)?.id ?? null });
    for (const c of state.contracts.list) if (c.status === 'accepte') for (const u of state.mission!.units) if (u.id === c.unitIds[0] && u.visible && isActive(u)) add(u.pos, P.cible, { type: 'cible', contractId: c.id });
    // Sur un palier : les portes de cet étage, pas celles de la rue en bas.
    const map = getMap(), floor = isUpstairs(boss.pos) ? sheetOf(state, map)?.plan.flats.filter((f) => f.open).map((f) => f.home) ?? [] : streetHomesOf(map);
    for (const h of floor) add(h.doorOutside, P.maison, { type: 'maison', homeId: h.id });
    for (const v of state.traffic.vehicles) if (v.id !== boss.vehicleId) add(v.pos, P.voiture, { type: 'voiture', model: v.model, tint: v.tint, objectId: v.id });
    for (const u of state.mission!.units) if (u.faction === 'civil' && u.visible && isActive(u)) add(u.pos, P.personne, { type: 'personne', personId: personOfUnit(state, u.id), model: u.model });
  }
  out.sort((a, b) => a.gap - b.gap);
  const goods = sellableGoods(state).map((g): PhotoSubject => ({ type: 'objet', goodId: g.id, good: g.kind }));
  return [out.map((o) => o.subject), goods].flatMap((list) => list.filter((x) => !isTaken(state, x)).slice(0, 6));
}
export function checkPhoto(state: GameState, subject: PhotoSubject): RejectReason | null {
  if (state.phone.photos.length >= PHONE.photosMax) return 'galerie_pleine';
  return photoSubjects(state).some((s) => same(s, subject)) ? null : 'hors_de_portee';
}
/** Photographier une maison, c'est commencer son repérage : la commande de `world`, si elle est possible d'ici. */
export function photoCommand(state: GameState, subject: PhotoSubject): SystemCommand | null {
  if (subject.type !== 'maison') return null;
  const command = { type: 'scout_home', homeId: subject.homeId } as const;
  return checkHomeCommand(state, command) ? null : command;
}
export function takePhoto(ctx: SimContext, subject: PhotoSubject): Photo {
  const { state } = ctx, pos = bossOf(state)?.pos ?? rectCenter(getMap().hideout.entrance), proves = photoValue(state, subject)?.caseId ?? null;
  const photo: Photo = {
    id: newId(state), at: state.time.now, subject, pos: { ...pos }, streetId: streetAt(ctx.map, pos), fromContactId: null,
    // Elle prouve une affaire à lui : l'effacer avant une arrestation est la parade.
    compromising: subject.type === 'joueur' || state.crime.cases.some((c) => c.byPlayer && c.id === proves),
  };
  state.phone.photos.push(photo);
  // C'est bien lui : autant que de l'avoir suivi un moment. `contracts` en tire aussitôt ses heures et ses gardes.
  if (subject.type === 'cible') {
    const contract = state.contracts.list.find((c) => c.id === subject.contractId);
    if (contract) contract.memo.vu = Math.max(Number(contract.memo.vu ?? 0), P.cibleVue);
  }
  ctx.emit({ type: 'phone_photo_taken', photoId: photo.id, subject: subject.type, pos: { ...pos } });
  return photo;
}

export function checkSendPhoto(state: GameState, contactId: string, photoId: number): RejectReason | null {
  const contact = contactById(state, contactId);
  if (!contact || contact.gone || !state.phone.photos.some((p) => p.id === photoId)) return 'introuvable';
  return contact.hasNumber ? checkLine(state) : 'numero_inconnu';
}
/** Il l'envoie. Un receleur à qui on montre un objet répond par un prix et un rendez-vous. */
export function sendPhoto(ctx: SimContext, contactId: string, photoId: number): void {
  const { state } = ctx, contact = contactById(state, contactId)!, photo = state.phone.photos.find((p) => p.id === photoId)!;
  addMessage(ctx, contactId, 'moi', { text: talk(ctx, contact, `photo/envoi/${photo.subject.type}`, wordsOf(photo.subject)), attachment: { type: 'photo', photoId, subject: photo.subject }, compromising: photo.compromising });
  if (photo.compromising || photo.subject.type === 'objet') wearLine(ctx, 'message', contactId);
  // Même fâché, il regarde ce qu'on a contre lui.
  if (pressesRival(state, contact, photo)) later(ctx, contactId, { text: pressRival(ctx, contact, photo) });
  else if (noAnswerOf(state, contactId) === null) later(ctx, contactId, answerTo(ctx, contact, photo));
}
const wordsOf = (s: PhotoSubject): Record<string, string> => (s.type === 'objet' ? { objet: GOODS[s.good].name.toLowerCase() } : s.type === 'voiture' ? { voiture: VEHICLES[s.model].name } : {});
function answerTo(ctx: SimContext, contact: Contact, { subject }: Photo): Draft {
  const { state } = ctx, service = serviceOf(contact), line = (key: string, params = {}): Draft => ({ text: talk(ctx, contact, key, { ...wordsOf(subject), ...params }) });
  if (subject.type === 'objet' && service?.kind === 'receleur') {
    const good = sellableGoods(state).find((g) => g.id === subject.goodId), price = good ? fencePrice(state, service.fenceId!, good) : 0;
    if (!good || price <= 0) return line(good ? 'photo/pas_rayon' : 'photo/plus_la');
    const reply = (id: 'rendezvous' | 'livraison'): CallChoice[] => {
      const request: DealRequest = { terms: { type: 'vente', fenceId: service.fenceId!, goodIds: [good.id], online: false }, way: id };
      return checkRequest(state, contact.id, request) ? [] : [{ id: `vente_${id}`, label: { key: `choix/vente_${id}`, variant: 0, params: {} }, effect: { type: 'marche', request } }];
    };
    const replies = [...reply('rendezvous'), ...reply('livraison')];
    note(ctx, contact, 'photo_vente');
    return replies.length ? { ...line('photo/achat', { somme: Math.round(price) }), replies: [...replies, { id: 'garde', label: { key: 'choix/garde', variant: 0, params: {} }, effect: { type: 'rien' } }], compromising: true } : line('photo/plus_tard');
  }
  return line(`photo/recu/${subject.type}`);
}
