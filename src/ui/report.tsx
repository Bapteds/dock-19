/** Bilan de mission : le butin se révèle du plus commun au plus rare. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { RARITY_IDS, SKILL_IDS, type Item, type MissionReport } from '../core/types';
import { BONUSES, LOOT, MEN, MILESTONES } from '../data';
import { Icon, Portrait, type IconId } from './icons';
import { Button, Plaque, bonusLine, stayOpen } from './parts';
import { store, useGame } from './store';
import { MISSION_NAMES, OUTCOMES, clock, int, itemData, lossText, many, missionTitle, signed } from './text';

const FATES = { indemne: 'Indemne', blesse: 'Blessé léger', blesse_grave: 'Blessé grave', mort: 'Mort' } as const;
const ACTION_ICONS: Record<MissionReport['actions'][number]['kind'], IconId> = { braquage: 'argent', prise: 'jalons', defense: 'couvrir',
  racket: 'argent', fourgon: 'coffre', entrepot: 'stock', bijouterie: 'coffre', livraison: 'stock', train_fret: 'stock', coffre_banque: 'coffre', vente_encheres: 'argent',
};
const calm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
const delayOf = (item: Item): number => 420 + RARITY_IDS.indexOf(item.rarity) * 230;

export function Report() {
  const s = useGame((x) => x.phase);
  const { report } = s;
  const ref = useRef<HTMLDialogElement>(null);
  const items = [...(report?.loot.items ?? [])].sort((a, b) => RARITY_IDS.indexOf(a.rarity) - RARITY_IDS.indexOf(b.rarity));
  const last = items.length + 1; // 0 : argent, puis chaque objet, puis les hommes
  const [step, setStep] = useState(() => (calm() ? last : 0));
  useEffect(() => { ref.current!.showModal(); return () => ref.current?.close(); }, []);
  useEffect(() => {
    if (step >= last) return;
    const next = items[step];
    const timer = setTimeout(() => {
      store.sound(next ? 'valide' : 'ouvre');
      setStep((n) => Math.max(n, step + 1));
    }, next ? delayOf(next) : 500);
    return () => clearTimeout(timer);
  }, [step]);
  if (!report) return <dialog ref={ref} class="bilan" />;

  const reached = store.local.won;
  const dead = report.men.filter((m) => m.fate === 'mort');
  const back = report.men.filter((m) => m.fate !== 'mort');
  const over = step >= last;
  const lost = report.outcome === 'defaite';
  return (
    <dialog ref={ref} class={`bilan ${report.outcome} ${dead.length ? 'endeuille' : ''}`} aria-label="Bilan de la mission" onCancel={(e) => { e.preventDefault(); setStep(last); }} onClose={stayOpen} onClick={() => setStep(last)}>
      <header>
        <Plaque small tone={report.outcome !== 'victoire' ? 'gang' : dead.length ? '' : 'equipe'}>{missionTitle(report.kind, report.streetId)}</Plaque>
        <h2>{OUTCOMES[report.kind][report.outcome]}{dead.length > 0 && <>, <em>{lossText(dead.length)}</em></>}</h2>
        <p class="doux">{clock(report.duration)} {report.kind === 'sortie' ? 'dehors' : 'sur place'}, {many(report.enemiesDown, 'ennemi')} à terre, recherche à {int(s.police.heat)} sur 100</p>
      </header>
      {dead.length > 0 && <section class="pertes">{dead.map((m) => <ManResult key={m.manId} m={m} />)}</section>}
      {report.actions.length > 0 && (
        <ul class="faits" aria-label="Ce qui a été fait">
          {report.actions.map((a, i) => (
            <li key={i} class={a.outcome}>
              <Icon id={ACTION_ICONS[a.kind]} /><b>{MISSION_NAMES[a.kind]}</b><span class="doux">{missionTitle(a.kind, a.streetId)}</span>
              <em>{a.kind === 'defense' && a.outcome !== 'victoire' ? 'Rue perdue' : OUTCOMES[a.kind][a.outcome]}</em>
              {a.money >= 1 && <span class="chiffre sale"><Icon id="argent" />+{int(a.money)}</span>}
              {a.influence >= 1 && <span class="chiffre"><Icon id="influence" />+{int(a.influence)}</span>}
            </li>
          ))}
        </ul>
      )}
      <section class="butin">
        {lost ? <p class="perdu">Tout le butin est perdu.</p> : (
          <div class="gains">
            <Gain icon="argent" value={report.loot.money} name="argent sale" />
            {report.loot.materials >= 1 && <Gain icon="materiaux" value={report.loot.materials} name="matériaux" />}
            {report.influence >= 1 && <Gain icon="influence" value={report.influence} name="influence" />}
          </div>
        )}
        {items.length > 0 && (
          <ul class="revele">
            {items.map((item, i) => (
              <li key={item.id} class={step > i ? `ouvert r-${item.rarity}` : ''}>
                {step > i ? (
                  <><Icon id={item.base} /><small>{LOOT.rarities[item.rarity].name}</small><b>{itemData(item.base).name}</b>
                    <span>{item.unique ? BONUSES.uniques[item.unique].name : bonusLine(item)}</span></>
                ) : <span class="sr">Objet à révéler</span>}
              </li>
            ))}
          </ul>
        )}
        {!lost && !items.length && <p class="doux">Aucun objet cette fois. Les coffres et les chefs en donnent toujours.</p>}
      </section>
      <section class={`retour ${over ? 'visible' : ''}`}>
        {back.map((m) => <ManResult key={m.manId} m={m} />)}
      </section>
      {over && reached.length > 0 && <p class="jalon-atteint"><Icon id="jalons" /> Jalon atteint : <b>{reached.map((id) => MILESTONES[id].name).join(', ')}</b>. Récompense à toucher à la planque.</p>}
      <div class="actions">
        {over ? <Button key="fin" kind="plein" autoFocus command={{ type: 'close_report' }}>Rentrer à la planque</Button>
          : <Button key="passer" autoFocus onClick={() => setStep(last)}>Tout révéler</Button>}
      </div>
    </dialog>
  );
}

function Gain({ icon, value, name }: { icon: 'argent' | 'materiaux' | 'influence'; value: number; name: string }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (calm() || value < 1) return;
    const start = performance.now();
    let raf = 0;
    const count = (now: number) => {
      const t = Math.min(1, (now - start) / 900);
      if (ref.current) ref.current.textContent = int(value * (1 - (1 - t) ** 3));
      if (t < 1) raf = requestAnimationFrame(count);
    };
    raf = requestAnimationFrame(count);
    if (icon === 'argent') store.sound('argent');
    return () => { cancelAnimationFrame(raf); if (ref.current) ref.current.textContent = int(value); };
  }, []);
  return <span class={icon === 'argent' ? 'sale' : ''}><Icon id={icon} /><b class="chiffre" ref={ref}>{int(value)}</b><small>{name}</small></span>;
}

function ManResult({ m }: { m: MissionReport['men'][number] }) {
  const man = store.api.getState()!.men.find((x) => x.id === m.manId);
  return (
    <div class={`resultat ${m.fate}`}>
      <Portrait id={m.manId} scar={man?.traits.includes('balafre') ?? false} />
      <span class="grandit">
        <b>{m.name}</b> <em>{FATES[m.fate]}</em>
        {m.fate !== 'mort' && (
          <small>
            {SKILL_IDS.filter((id) => m.xp[id] >= 1).map((id) => (
              <span key={id} class={m.levelUps.includes(id) ? 'monte' : ''}>{MEN.skills[id].name} +{int(m.xp[id])}{m.levelUps.includes(id) && ` ▲ niveau ${man?.skills[id].level ?? ''}`}</span>
            ))}
          </small>
        )}
      </span>
      {m.kills > 0 && <span class="chiffre" title="Éliminations"><Icon id="tirer" />{m.kills}</span>}
      {m.fate !== 'mort' && Math.round(m.loyaltyDelta) !== 0 && (
        <span class={`chiffre ${m.loyaltyDelta > 0 ? 'mieux' : 'moins'}`}>{signed(m.loyaltyDelta, int(Math.round(Math.abs(m.loyaltyDelta))))} <small>loyauté</small></span>
      )}
    </div>
  );
}
