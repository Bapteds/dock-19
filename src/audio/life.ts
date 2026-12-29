/** Habitants, personnage, équipe à distance, argent sale, biens ; contrats, vengeances et prestige de la V4. Que des sons ponctuels. */
import { unitById } from '../core/query';
import type { CharacterModelId, EntityId, EventOf, FinanceState, GameEvent, GameState, SquadOrderId, Vec2 } from '../core/types';
import type { CrowdSounds } from './crowd';
import { Quota, type Engine, type PlayOptions } from './engine';
import type { SoundId } from './sounds';
import type { Space } from './space';

const VOICE_RANGE = 34;
const SAME_VOICE_GAP = 1.6;
/** Durée de `porte_habitant`. */
const DOOR_FIRST = 1.4;
/** Un ordre d'équipe se reconnaît à sa hauteur. */
const ORDER_PITCH: Record<SquadOrderId, number> = { suivre: 1, tenir: 0.79, attaquer: 1.26, repli: 0.63 };
const STAGES: readonly FinanceState['stage'][] = ['calme', 'controle', 'gel', 'saisie'];

const isWoman = (model: CharacterModelId) => model.startsWith('passante');

/** Hauteur de sa voix : toujours la même pour la même personne. */
function tone(state: GameState, unitId: number): number {
  const unit = unitById(state, unitId);
  return (unit && isWoman(unit.model) ? 1.42 : 1) * (1 + ((unitId * 7) % 5 - 2) * 0.03);
}

export class LifeSounds {
  private readonly voices = new Quota(3, 0.8);
  private readonly spoke = new Map<EntityId, number>();
  /** Déjà alertés : changer d'avis n'est pas être repéré une seconde fois. */
  private readonly alerted = new Set<EntityId>();
  private stage: FinanceState['stage'] | null = null;

  constructor(private readonly engine: Engine, private readonly space: Space, private readonly crowd: CrowdSounds) {}

  /** Autre partie. */
  reset(state: GameState | null): void {
    this.spoke.clear();
    this.alerted.clear();
    this.stage = state?.finance.stage ?? null;
  }

  private at(sound: SoundId, pos: Vec2, options: PlayOptions = {}, reach?: number): void {
    this.engine.play(sound, { ...options, at: this.space.place(pos, reach) });
  }

  private onMind(e: EventOf<'mind_changed'>, state: GameState, batch: readonly GameEvent[], battle: number): void {
    const fresh = !this.alerted.has(e.unitId);
    if (e.mode === 'alerte') this.alerted.add(e.unitId);
    else this.alerted.delete(e.unitId);
    if (this.space.distance(e.pos) > VOICE_RANGE) return;
    // Il rentre et trouve la porte ouverte : on entend d'abord la porte, puis sa question.
    const wait = batch.some((o) => o.type === 'noise_made' && o.cause === 'porte' && o.unitId === e.unitId) ? DOOR_FIRST : 0;
    // Obéir ou faire semblant : même son, sinon l'oreille trahirait le malin.
    const yields = e.reaction === 'obeir' || e.reaction === 'faire_semblant';
    // Une arme pointée : le joueur sait pourquoi. Sinon il vient d'être repéré, et doit l'entendre.
    if (e.mode === 'alerte' && fresh && !yields && e.cause !== null && e.cause !== 'arme') this.engine.alert('repere');
    else if (e.mode === 'mefiant') this.engine.play('mefiance', { delay: wait });

    // Il crie déjà : `noise_made` s'en charge.
    if (batch.some((o) => o.type === 'noise_made' && o.cause === 'cri' && o.unitId === e.unitId)) return;
    // Le gardien a sa propre réplique (`tower.ts`).
    if (batch.some((o) => o.type === 'guard_reacted' && o.unitId === e.unitId)) return;
    const now = this.engine.ctx.currentTime;
    if (now - (this.spoke.get(e.unitId) ?? -9) < SAME_VOICE_GAP || !this.voices.take(now)) return;
    this.spoke.set(e.unitId, now);
    const sound: SoundId = e.mode === 'calme' ? 'dit_soulage'
      : e.mode === 'mefiant' ? 'dit_doute'
      : yields ? 'dit_soumis'
      : e.reaction === 'se_battre' ? 'dit_colere'
      : e.reaction === 'fuir' || e.reaction === 'se_cacher' || e.cause === 'corps' ? 'dit_peur' : 'dit_alerte';
    const unit = unitById(state, e.unitId);
    // Chacun garde sa hauteur.
    const pitch = (unit && isWoman(unit.model) ? 1.42 : 1) * (1 + ((e.unitId * 7) % 5 - 2) * 0.03);
    this.at(sound, e.pos, { pitch, delay: 0.08 + wait, gain: 1 - 0.5 * battle }, 12);
  }

  private onStatus(e: EventOf<'player_status'>, batch: readonly GameEvent[]): void {
    // La fin de la sortie sonne dans la même image : la suite attend son tour.
    const delay = batch.some((o) => o.type === 'mission_ended' && !o.quiet) ? 2.4 : 0.2;
    const sound: SoundId = e.status === 'hopital' ? 'hopital' : e.status === 'arrete' ? 'arrestation' : e.status === 'prison' ? 'cellule' : 'porte';
    this.engine.play(sound, { delay, priority: 5 });
  }

  /** Vrai si l'événement est traité ici. */
  onEvent(e: GameEvent, state: GameState, batch: readonly GameEvent[], battle: number): boolean {
    const { engine } = this;
    switch (e.type) {
      // --- Habitants
      case 'mind_changed': this.onMind(e, state, batch, battle); return true;
      case 'noise_made': {
        if (e.cause !== 'cri') return false;
        const unit = unitById(state, e.unitId);
        this.crowd.cry(e.pos, unit !== null && isWoman(unit.model), battle);
        return true;
      }
      case 'greeted': {
        this.spoke.set(e.unitId, engine.ctx.currentTime);
        this.at(e.warm ? 'salut_chaud' : 'salut_froid', e.pos, { pitch: tone(state, e.unitId), delay: 0.35, gain: 1 - 0.5 * battle }, 8);
        return true;
      }
      // Le paquet change de main, il regarde, il répond. S'il l'a reconnu, il met plus de temps.
      case 'gift_given':
        this.spoke.set(e.unitId, engine.ctx.currentTime);
        this.at('cadeau_papier', e.pos, {}, 8);
        this.at(e.known ? 'merci_froid' : 'merci_chaud', e.pos, { pitch: tone(state, e.unitId), delay: e.known ? 1.1 : 0.6 }, 8);
        return true;
      case 'body_found': if (e.byPlayer) engine.alert('corps_decouvert', { delay: 0.25 }); return true;
      case 'body_moved': this.at(e.vehicleId === null ? 'corps_pose' : 'coffre_voiture', e.pos); return true;

      // --- Personnage
      case 'weapon_drawn': {
        const weapon = unitById(state, e.unitId)?.weapon.id;
        this.at(weapon === 'poings' || !weapon ? 'tissu' : weapon === 'batte' || weapon === 'couteau' ? 'degaine_lame' : 'degaine', e.pos);
        return true;
      }
      case 'outfit_changed': engine.play('vetement'); return true;
      case 'player_caught': this.at('menottes', e.pos, {}, 25); return true;
      case 'player_status': this.onStatus(e, batch); return true;
      case 'player_back': if (e.cash > 0 || e.goods > 0) engine.play('argent', { delay: 0.45, gain: 0.8 }); return true;

      // --- Équipe
      case 'squad_ordered': engine.play('ordre', { pitch: ORDER_PITCH[e.order] }); return true;
      case 'team_sent': engine.play('equipe_part'); return true;
      case 'team_alert': engine.alert('alerte_equipe'); return true;
      case 'team_done':
        if (e.lost.length) engine.alert('mort_equipe');
        else engine.play(e.outcome === 'reussite' ? 'progres' : 'depart', { gain: e.outcome === 'rappel' ? 0.5 : 1 });
        if (e.money > 0) engine.play('argent', { delay: 0.35, gain: 0.7 });
        return true;

      // --- Repérage et argent
      case 'home_scouted': engine.play('note_carnet'); return true;
      case 'goods_sold': engine.play('vente', { gain: Math.min(1, 0.7 + 0.06 * e.count) }); return true;
      case 'laundered': engine.play('blanchi'); return true;
      case 'suspicion_changed': {
        const before = STAGES.indexOf(this.stage ?? 'calme'), after = STAGES.indexOf(e.stage);
        this.stage = e.stage;
        if (after > before) engine.alert('soupcon');
        else if (after < before) engine.play('police_baisse', { gain: 0.7 });
        return true;
      }
      case 'dirty_changed': if (e.cause === 'saisie') engine.play('depart'); return true;
      case 'racket_paid': engine.play('argent'); return true;
      case 'racket_broken': engine.play(e.cause === 'police' ? 'appel_abouti' : 'depart'); return true;

      // --- Biens
      case 'property_changed':
        switch (e.change) {
          case 'achat': engine.play('achat_bien'); break;
          case 'vente': engine.play('vente'); break;
          case 'usage': engine.play('equipe', { gain: 0.8 }); break;
          case 'renovation': engine.play('amelioration'); break;
          case 'squat': engine.play('porte'); break;
          case 'expulsion': case 'saisie': engine.alert('depart'); break;
        }
        return true;
      case 'rent_paid': engine.play('argent', { gain: 0.6 }); return true;
      case 'tenant_event':
        engine.play(e.what === 'part' ? 'porte' : e.what === 'remarque' ? 'evenement' : 'sonnette', { pitch: e.what === 'remarque' ? 0.84 : 1 });
        return true;
      case 'car_bought': engine.play('portiere'); engine.play('demarreur', { delay: 0.4 }); return true;

      // --- V4 : contrats et vengeances
      case 'contract_offered': engine.play('evenement', { pitch: 0.89 }); return true;
      case 'contract_changed': {
        const sound: SoundId = e.status === 'reussi' ? 'jalon_recu' : e.status === 'accepte' ? 'valide' : e.status === 'refuse' ? 'ferme' : 'depart';
        if (e.status !== 'propose') engine.play(sound, { gain: e.status === 'expire' ? 0.5 : 1, delay: e.status === 'reussi' ? 0.4 : 0 });
        return true;
      }
      case 'target_fact': engine.play('note_carnet'); return true;
      case 'vengeance_warned': engine.alert('menace'); return true;
      case 'vengeance_struck': engine.alert('repere'); return true;
      case 'vengeance_settled': if (e.answer) engine.play('progres'); return true;

      // --- V4 : squat, bail, prestige
      case 'squat_changed': engine.play(e.what === 'travaux' ? 'outil' : e.what === 'fini' ? 'amelioration' : e.what === 'courant' ? 'bouton_radio' : 'porte'); return true;
      case 'rent_missed': engine.play('depart', { gain: 0.5 }); return true;
      case 'tenant_role': engine.play('note_carnet'); return true;
      case 'agency_changed': engine.play(e.active ? 'valide' : 'ferme'); return true;
      case 'upgrade_bought': engine.play('achat_bien'); return true;

      // Rien à entendre : un autre son part déjà, ou l'interface suffit.
      case 'player_out': case 'team_live': case 'described': return true;
      default: return false;
    }
  }
}
