/** Hommes, recrutement et stock. */
import type { ComponentChildren } from 'preact';
import { canPay, dismantleYield, manStats, maxMen, rerollCost, xpForNextLevel } from '../core/economy';
import { V4_OPEN, itemById, manById, ownerOf } from '../core/query';
import {
  RARITY_IDS, SKILL_IDS, SLOT_IDS,
  PLAYER_ID,
  type Command, type GameState, type Item, type Man, type SlotId, type StatModId, type TraitId,
} from '../core/types';
import { BONUSES, LOOT, MEN, TRAITS } from '../data';
import { PanelHead, manLine } from './hideout';
import { Icon, Portrait } from './icons';
import { keyLabel } from './keyboard';
import { Amounts, Bar, Button, ItemName, ItemSheet, ItemTile, bonusLine, confirmModal, whyNot } from './parts';
import { managementKey, store, useGame, useLocal } from './store';
import { BODY, clock, int, itemData, many, modIsGood, modText, money, of, unlockHint, wallet } from './text';

const SLOTS: Record<SlotId, string> = { arme: 'Arme', protection: 'Protection', accessoire: 'Accessoire' };
const byRarity = (a: Item, b: Item) => RARITY_IDS.indexOf(b.rarity) - RARITY_IDS.indexOf(a.rarity) || a.base.localeCompare(b.base) || a.id - b.id;

// --- Hommes ------------------------------------------------------------------------------

export function Men() {
  const s = useGame(managementKey);
  const { manId } = useLocal((l) => l.manId);
  const man = manById(s, manId);
  // Le personnage s'équipe avant de sortir : il n'a pas de fiche ici.
  if (man && man.id !== PLAYER_ID) return <ManSheet s={s} man={man} />;
  const pay = s.men.reduce((n, m) => n + m.salary, 0);
  const short = !canPay(s, { money: pay, materials: 0, influence: 0, parts: 0 }, 'libre');
  return (
    <>
      <PanelHead title={<>Hommes <span class="chiffre doux">{s.men.length}/{maxMen(s)}</span></>} />
      <div class="defile">
        <p class={`ligne paie ${short ? 'moins' : ''}`}>
          <span>Paie dans <b class="chiffre">{clock(s.nextPaydayAt - s.time.now)}</b></span>
          <b class="chiffre">{money(pay)}</b>
          {short && <small>Pas assez d'argent : la loyauté va chuter</small>}
        </p>
        {s.men.map((m) => (
          <button type="button" class="fiche-ligne" key={m.id} onClick={() => { store.sound('ouvre'); store.set({ manId: m.id }); }}>
            <Portrait id={m.id} scar={m.traits.includes('balafre')} />
            <span class="grandit"><b>{m.name}</b> <small class="doux">{m.nickname}</small>
              <small>{m.injury ? <span class="moins">{injury(s, m)}</span> : manLine(s, m)}</small></span>
            <Loyalty man={m} />
          </button>
        ))}
        <h3>Candidats <small class="doux">d'autres dans <span class="chiffre">{clock(s.nextRecruitRefreshAt - s.time.now)}</span></small></h3>
        {!s.recruits.length && <p class="doux">Personne ne se présente pour l'instant.</p>}
        {s.recruits.map((r) => {
          const command = { type: 'recruit', manId: r.man.id } as const, free = Object.values(r.cost).every((x) => !x);
          const tenant = free && V4_OPEN && Object.values(s.estate.list).some((p) => p.tenant?.role === 'recrue' && p.tenant.name === r.man.name);
          return (
            <article class="carte recrue" key={r.man.id}>
              <header><Portrait id={r.man.id} scar={r.man.traits.includes('balafre')} /><span class="grandit"><b>{r.man.name}</b> <small class="doux">{r.man.nickname}</small>
                <small>Salaire <span class="chiffre">{money(r.man.salary)}</span>{r.gear.length > 0 && `, vient avec : ${r.gear.map((g) => itemData(g.base).name.toLowerCase()).join(', ')}`}</small></span></header>
              <dl class="competences court">{SKILL_IDS.map((id) => <div key={id}><dt>{MEN.skills[id].name}</dt><dd class="chiffre">{r.man.skills[id].level}</dd></div>)}</dl>
              <Traits ids={r.man.traits} />
              {tenant && <p class="pied-note">Ton locataire. Il garde son logement.</p>}
              <Button command={command} why={whyNot(s, command, { cost: r.cost, unlock: 'recrutement' })}>Recruter {free ? <span class="propre">gratuit</span> : <Amounts value={r.cost} have={wallet(s)} />}</Button>
            </article>
          );
        })}
      </div>
    </>
  );
}
const injury = (s: GameState, m: Man): string => m.injury
  ? `${BODY[m.injury.part].name}, blessure ${m.injury.severity === 'grave' ? 'grave' : 'légère'}, ${clock(m.injury.healsAt - s.time.now)}` : '';
function Loyalty({ man }: { man: Man }) {
  const low = man.loyalty < MEN.loyalty.leaveThreshold + 10;
  return (
    <span class={`loyaute ${low ? 'moins' : ''}`} title="Sous 20, il peut partir avec son arme">
      <small>Loyauté</small><b class="chiffre">{int(man.loyalty)}</b><Bar value={man.loyalty} max={100} tone={low ? 'danger' : ''} label="Loyauté" />
    </span>
  );
}
function Traits({ ids }: { ids: readonly TraitId[] }) {
  return (
    <ul class="traits">
      {ids.map((id) => (
        <li key={id}><b>{TRAITS[id].name}</b> <span class="doux">{TRAITS[id].description}</span>
          <small>{(Object.entries(TRAITS[id].mods) as [StatModId, number][]).map(([k, v]) => <span key={k} class={modIsGood(k, v) ? 'mieux' : 'moins'}>{modText(k, v)}</span>)}</small></li>
      ))}
    </ul>
  );
}

function ManSheet({ s, man }: { s: GameState; man: Man }) {
  const stats = manStats(s, man.id);
  const dismiss = { type: 'dismiss', manId: man.id } as const;
  const why = whyNot(s, dismiss, { say: { equipe_invalide: 'C\'est ton dernier homme valide' } });
  return (
    <>
      <PanelHead title={man.name} back={() => store.set({ manId: null })} />
      <div class="defile">
        <div class="identite">
          <Portrait id={man.id} scar={man.traits.includes('balafre')} />
          <span class="grandit"><b>« {man.nickname} »</b>
            <small>{many(man.missions, 'mission')}, {many(man.kills, 'élimination')}</small>
            <small>Salaire <span class="chiffre">{money(man.salary)}</span></small>
            {man.injury && <small class="moins">{injury(s, man)}</small>}</span>
          <Loyalty man={man} />
        </div>
        <h3>Équipement</h3>
        {SLOT_IDS.map((slot) => {
          const item = itemById(s, man.equipment[slot]);
          return (
            <div key={slot} class="emplacement">
              <button type="button" class={`tuile ${item ? `r-${item.rarity}` : 'vide'}`} onClick={() => openEquip(man.id, slot)}>
                {item ? <Icon id={item.base} /> : <i class="trou" />}
                <span class="tuile-texte">{item ? <ItemName item={item} /> : <span class="doux">{SLOTS[slot]} : rien</span>}
                  {item && item.bonuses.length > 0 && <small class="doux">{bonusLine(item)}</small>}</span>
                <span class="changer">{item ? 'Changer' : 'Équiper'}</span>
              </button>
            </div>
          );
        })}
        <h3>Compétences</h3>
        <dl class="competences">
          {SKILL_IDS.map((id) => {
            const { level, xp } = man.skills[id];
            const total = Math.round(stats.skills[id]);
            const top = level >= MEN.skillMax;
            return (
              <div key={id}>
                <dt>{MEN.skills[id].name}</dt>
                <dd><b class="chiffre">{total}</b>{total !== level && <small class={total > level ? 'mieux' : 'moins'}>{total > level ? '+' : '−'}{Math.abs(total - level)}</small>}</dd>
                <Bar value={top ? 1 : xp} max={top ? 1 : xpForNextLevel(level)} label={`Expérience, ${MEN.skills[id].name}`} />
              </div>
            );
          })}
        </dl>
        <p class="ligne"><span class="doux">Vie</span><b class="chiffre">{Math.round(stats.maxHp)}</b><span class="doux">Armure</span><b class="chiffre">{Math.round(stats.mods.armure)}</b></p>
        <h3>Caractère</h3>
        <Traits ids={man.traits} />
        <Button why={why} onClick={() => confirmModal({
          title: `Renvoyer ${man.name} ?`, text: 'Il part pour de bon. Son équipement reste au clan.', yes: 'Renvoyer', no: 'Le garder',
          onYes: () => { store.dispatch(dismiss); store.set({ manId: null }); },
        })}>Renvoyer</Button>
      </div>
    </>
  );
}

/** Choix d'un objet pour un emplacement, avec l'écart par rapport à celui qui est porté. */
function openEquip(manId: number, slot: SlotId): void {
  store.openModal({ title: `${SLOTS[slot]}`, wide: true, body: () => <EquipPicker manId={manId} slot={slot} /> });
}
function EquipPicker({ manId, slot }: { manId: number; slot: SlotId }) {
  const s = useGame(managementKey);
  const { itemId } = useLocal((l) => l.itemId);
  const man = manById(s, manId);
  if (!man) return null;
  const worn = itemById(s, man.equipment[slot]);
  const list = Object.values(s.items).filter((i) => i.slot === slot).sort(byRarity);
  const item = list.find((i) => i.id === itemId) ?? list.find((i) => i.id !== worn?.id) ?? worn;
  const owner = item && ownerOf(s, item.id);
  const equip = item && ({ type: 'equip', manId, slot, itemId: item.id } as const);
  const mine = owner?.id === PLAYER_ID, own = manId === PLAYER_ID;
  return (
    <div class="choix-objet">
      <div class="liste">
        {!list.length && <p class="doux">Rien pour cet emplacement. Les coffres et les corps en donnent.</p>}
        {list.map((i) => <ItemTile key={i.id} item={i} selected={i.id === item?.id} note={holder(ownerOf(s, i.id))} onClick={() => store.set({ itemId: i.id })} />)}
      </div>
      {item && (
        <div class="detail">
          <h3><ItemName item={item} /></h3>
          <p class="doux">{worn && worn.id !== item.id ? `Comparé à : ${itemData(worn.base).name.toLowerCase()}${own ? '' : ` ${of(man.name)}`}` : itemData(item.base).description}</p>
          <ItemSheet item={item} against={worn} />
          {owner && owner.id !== man.id && <p class="moins">{mine ? (slot === 'arme' ? 'C\'est ton arme : range-la d\'abord, avant de sortir.' : 'Porté par toi : vous échangerez.') : `Porté par ${owner.name} : ${own ? 'vous échangerez' : 'ils échangeront'}.`}</p>}
          <div class="actions">
            {worn && <Button command={{ type: 'equip', manId, slot, itemId: null }} onClick={() => store.closeModal()}>Retirer</Button>}
            <Button kind="plein" command={equip!} why={whyNot(s, equip!, { say: { inutile: 'Déjà équipé' } })} onClick={() => store.closeModal()}>{own ? 'Le prendre' : `Équiper ${man.name}`}</Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Qui le porte. */
const holder = (man: Man | null): string | undefined => (man?.id === PLAYER_ID ? 'Toi' : man?.name);

// --- Armes du personnage -----------------------------------------------------------------------

/** Ce qu'il emporte en ville : quatre armes, une protection, un accessoire. */
export function Loadout({ s }: { s: GameState }) {
  const { weapons, memo, man } = s.player;
  return (
    <>
    <div class="depart armes-choix" role="group" aria-label="Tes armes">
      <h3>Tes armes</h3>
      {weapons.map((id, i) => {
        const item = itemById(s, id);
        return (
          <button type="button" key={i} class={item ? `r-${item.rarity}` : 'vide'} title={item ? 'Changer' : 'Choisir une arme'} onClick={() => { store.sound('ouvre'); store.set({ itemId: null }); store.openModal({ title: `Arme ${i + 1}`, body: () => <WeaponPicker slot={i} /> }); }}>
            <kbd>{keyLabel(`arme_${(i + 1) as 1 | 2 | 3 | 4}`)}</kbd><Icon id={item?.base ?? 'poings'} /><small>{item ? itemData(item.base).name : 'Vide'}</small>
          </button>
        );
      })}
      {memo.equipe !== true && <p class="doux">Pour ta première sortie, on te donne un pistolet.</p>}
    </div>
    <div class="depart armes-choix" role="group" aria-label="Ton équipement">
      {(['protection', 'accessoire'] as const).map((slot) => {
        const item = itemById(s, man.equipment[slot]);
        return (
          <button type="button" key={slot} class={item ? `r-${item.rarity}` : 'vide'} title={item ? 'Changer' : 'Choisir'} onClick={() => { store.sound('ouvre'); store.set({ itemId: null }); openEquip(PLAYER_ID, slot); }}>
            {slot === 'accessoire' && <kbd>{keyLabel('accessoire')}</kbd>}<Icon id={item?.base ?? (slot === 'protection' ? 'gilet' : 'trousse_soins')} /><small>{item ? itemData(item.base).name : `${SLOTS[slot]} : rien`}</small>
          </button>
        );
      })}
    </div>
    </>
  );
}
const withWeapon = (s: GameState, slot: number, id: number | null) =>
  ({ type: 'set_loadout', weapons: s.player.weapons.map((w, i) => (i === slot ? id : w)) } as Command);
function WeaponPicker({ slot }: { slot: number }) {
  const s = useGame(managementKey);
  const held = s.player.weapons[slot] ?? null;
  const list = Object.values(s.items).filter((i) => i.slot === 'arme' && (i.id === held || !ownerOf(s, i.id))).sort(byRarity);
  const put = (id: number | null) => { store.dispatch(withWeapon(s, slot, id)); store.closeModal(); };
  return (
    <>
      <div class="grille">
        {!list.length && <p class="doux">Aucune arme libre. Retire-la à un homme, ou trouve-en une dans la rue.</p>}
        {list.map((i) => <ItemTile key={i.id} item={i} selected={i.id === held} note={bonusLine(i) || undefined} onClick={() => put(i.id)} />)}
      </div>
      <div class="actions">{held !== null && <Button onClick={() => put(null)}>Laisser vide</Button>}<Button onClick={() => store.closeModal()}>Fermer</Button></div>
    </>
  );
}

// --- Stock ----------------------------------------------------------------------------------

export function Stock() {
  const s = useGame(managementKey);
  const { itemId } = useLocal((l) => l.itemId);
  const all = Object.values(s.items).sort(byRarity);
  const item = itemById(s, itemId);
  if (item) return <ItemDetail s={s} item={item} />;
  const free = all.filter((i) => !ownerOf(s, i.id));
  const worn = all.filter((i) => ownerOf(s, i.id));
  const group = (title: string, items: Item[], empty: ComponentChildren) => (
    <>
      <h3>{title} <span class="chiffre doux">{items.length}</span></h3>
      {items.length ? <div class="grille">{items.map((i) => <ItemTile key={i.id} item={i} note={holder(ownerOf(s, i.id)) ?? (bonusLine(i) || undefined)} onClick={() => store.set({ itemId: i.id, reroll: null })} />)}</div>
        : <p class="doux">{empty}</p>}
    </>
  );
  return (
    <>
      <PanelHead title="Stock"><span class="chiffre pieces" title="Pièces, pour relancer un bonus"><Icon id="pieces" />{int(s.resources.parts)} pièces</span></PanelHead>
      <div class="defile">
        {group('Libres', free, 'Rien en réserve. Les coffres, les caisses et les chefs de bande donnent des objets.')}
        {group('Portés', worn, 'Personne n\'est équipé.')}
        <p class="raretes">{RARITY_IDS.map((id) => <span key={id} class={`r-${id}`}>{LOOT.rarities[id].name}</span>)}</p>
      </div>
    </>
  );
}

function ItemDetail({ s, item }: { s: GameState; item: Item }) {
  const { manId, reroll } = useLocal((l) => `${l.manId}|${l.reroll?.itemId}|${l.reroll?.index}|${l.reroll?.before}`);
  const owner = ownerOf(s, item.id);
  // L'arme du personnage se range depuis ici, ou se choisit avant de sortir.
  const mine = owner?.id === PLAYER_ID ? s.player.weapons.indexOf(item.id) : -1;
  const own = owner?.id === PLAYER_ID;
  // Ses armes se choisissent avant de sortir ; le reste, comme pour un homme.
  const wearers = item.slot === 'arme' ? s.men : [s.player.man, ...s.men];
  const target = owner ?? wearers.find((m) => m.id === manId) ?? s.men[0] ?? wearers[0] ?? null;
  const toMe = target?.id === PLAYER_ID;
  const worn = target && itemById(s, target.equipment[item.slot]);
  const dismantle = { type: 'dismantle', itemId: item.id } as const;
  const price = rerollCost(s, item.id), canReroll = s.unlocks.includes('relance_bonus');
  const equip = target && ({ type: 'equip', manId: target.id, slot: item.slot, itemId: item.id } as const);
  const precious = item.rarity === 'epique' || item.rarity === 'legendaire';
  return (
    <>
      <PanelHead title={<ItemName item={item} />} back={() => store.set({ itemId: null, reroll: null })} />
      <div class="defile">
        <div class={`vitrine r-${item.rarity}`}><Icon id={item.base} /></div>
        <p class="doux">{itemData(item.base).description}</p>
        {!owner && wearers.length > 0 && (
          <div class="pour" role="group" aria-label="Comparer avec">
            {wearers.map((m) => <button type="button" key={m.id} title={holder(m)} aria-label={holder(m)} aria-pressed={m.id === target?.id} onClick={() => { store.sound('clic'); store.set({ manId: m.id }); }}><Portrait id={m.id} scar={m.traits.includes('balafre')} /></button>)}
            <small>{worn ? `Comparé à : ${itemData(worn.base).name.toLowerCase()}${toMe ? '' : ` ${of(target!.name)}`}` : `${toMe ? 'Tu n\'as' : `${target!.name} n'a`} rien à cet emplacement`}</small>
          </div>
        )}
        <ItemSheet item={item} against={owner ? null : worn} />
        {item.bonuses.length > 0 && (
          <>
            <h3>Bonus</h3>
            {!canReroll && <p class="pied-note">{unlockHint('relance_bonus')} pour les relancer.</p>}
            <ul class="bonus">
              {item.bonuses.map((b, i) => {
                const command = { type: 'reroll_bonus', itemId: item.id, bonusIndex: i } as const;
                const was = reroll?.itemId === item.id && reroll.index === i ? reroll : null;
                const range = BONUSES.bonuses[b.id];
                return (
                  <li key={i} class={was ? 'change' : ''}>
                    <span class="grandit"><b>{modText(b.id, b.value)}</b>
                      {was && <small class="doux">avant : {modText(was.beforeId as StatModId, was.before)}</small>}
                      <Bar value={(b.value - range.min) / (range.max - range.min || 1)} label="Qualité du tirage" tone={modIsGood(b.id, b.value) && LOWER.has(b.id) ? 'inverse' : ''} /></span>
                    {canReroll && <Button command={command} why={whyNot(s, command, { cost: { money: 0, materials: 0, influence: 0, parts: price }, unlock: 'relance_bonus' })}>Relancer <span class="chiffre"><Icon id="pieces" />{price}</span></Button>}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
      <footer class="panneau-pied duo">
        <Button why={whyNot(s, dismantle, { say: { inutile: 'C\'est ta dernière arme', objet_equipe: mine >= 0 ? 'Tu la portes' : own ? 'Tu le portes' : `Porté par ${owner?.name ?? 'un homme'}` } })} onClick={() => {
          const go = () => { store.dispatch(dismantle); store.set({ itemId: null }); };
          if (precious) confirmModal({ title: 'Démonter cet objet ?', text: `${itemData(item.base).name} ${LOOT.rarities[item.rarity].name.toLowerCase()} : tu ne le reverras pas.`, yes: 'Démonter', no: 'Le garder', onYes: go });
          else { store.sound('valide'); go(); }
        }}>Démonter <span class="chiffre">+{dismantleYield(s, item.id)}<Icon id="pieces" /></span></Button>
        {mine >= 0 ? <Button command={withWeapon(s, mine, null)}>La ranger</Button>
          : owner ? <Button command={{ type: 'equip', manId: owner.id, slot: item.slot, itemId: null }}>{own ? 'Le ranger' : `Retirer à ${owner.name.split(' ')[0]}`}</Button>
          : equip && <Button kind="plein" command={equip} why={whyNot(s, equip)}>{toMe ? 'Le prendre' : `Équiper ${target!.name.split(' ')[0]}`}</Button>}
      </footer>
    </>
  );
}
/** Bonus où le meilleur tirage est la valeur la plus basse. */
const LOWER = new Set<StatModId>(['bruit', 'stress_gain']);
