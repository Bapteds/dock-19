/** Menu : revenir à une partie gardée à part (voir `SaveHistory`), et en garder une copie dans un fichier. */
import { SAVE_VERSION } from '../core/types';
import { AUTOSAVE_SLOT, type Backup, type SaveHistory, type SaveInfo } from '../save';
import { Button, Purses } from './parts';
import { store } from './store';
import { int } from './text';

export function download(raw: string, name: string): void {
  const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const same = (a: Backup, b: Backup): boolean =>
  a.why === b.why && a.version === b.version && a.day === b.day && a.money === b.money && a.dirty === b.dirty && a.men === b.men;
/** Le contenu sans l'en-tête, qui porte la date. */
const inside = (raw: string | null): string | null => raw && raw.slice(raw.indexOf('"state":'));

/**
 * Les copies à proposer, la plus récente d'abord. Rouvrir une ancienne partie en refait une copie, au contenu identique mais datée du
 * retour : on ne montre que la première, qui porte la vraie date.
 */
export async function oldGames(history: SaveHistory): Promise<Backup[]> {
  const kept: Backup[] = [];
  for (const b of (await history.backups(AUTOSAVE_SLOT)).sort((x, y) => x.savedAt - y.savedAt)) {
    let double = false;
    for (const k of kept) {
      if (!double && same(k, b)) double = inside(await history.backup(k.id)) === inside(await history.backup(b.id));
    }
    if (!double) kept.push(b);
  }
  return kept.reverse();
}

const REASONS: Record<string, string> = {
  v7: 'Avant la grande ville', ville: 'Avant un changement de la ville', retour: 'Quittée pour une autre', coffre: 'Trouvée à côté d\'une autre',
};
const when = (at: number): string =>
  new Date(at).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const men = (n: number): string => `${int(n)} homme${n > 1 ? 's' : ''}`;
const Money = ({ of }: { of: Pick<Backup, 'money' | 'dirty'> }) => <Purses dirty={of.dirty >= 1 ? of.dirty : null} clean={of.money} />;

export function openOldGames(history: SaveHistory, list: Backup[], current: SaveInfo | null, onPick: (b: Backup) => void): void {
  store.openModal({
    title: 'Anciennes parties',
    body: () => (
      <ul class="liste-sobre anciennes">
        {list.map((b) => (
          <li key={b.id}>
            <button type="button" class="ligne-clic" onClick={() => { store.sound('clic'); confirmReturn(history, b, current, onPick); }}>
              <span class="grandit">Jour {int(b.day + 1)}, le {when(b.savedAt)}<small>{REASONS[b.why] ?? 'Gardée à part'}, {men(b.men)}</small></span>
              <Money of={b} />
            </button>
          </li>
        ))}
      </ul>
    ),
  });
}

function confirmReturn(history: SaveHistory, b: Backup, current: SaveInfo | null, onPick: (b: Backup) => void): void {
  const save = async () => {
    try {
      const raw = await history.backup(b.id);
      if (raw === null) throw new Error('Copie introuvable');
      download(raw, `clan-${new Date(b.savedAt).toLocaleDateString('sv-SE')}.json`);
    } catch (error) {
      console.warn(error);
      store.toast('Cette copie n\'a pas pu être enregistrée dans un fichier.', 'mauvais');
    }
  };
  store.openModal({
    title: 'Revenir à cette partie ?',
    body: () => (
      <div class="confirme-retour">
        <p>Jour {int(b.day + 1)}, le {when(b.savedAt)}. {men(b.men)}, <Money of={b} /></p>
        {b.version < SAVE_VERSION && <p>Elle s'ouvrira dans la grande ville : l'ancienne ville n'existe plus.</p>}
        {current && (current.unreadable
          ? <p>Ta partie actuelle est abîmée. Elle sera gardée à part, mais le jeu ne sait pas la rouvrir.</p>
          : <p>Ta partie actuelle ({men(current.men)}, <Money of={current} />) ne sera pas perdue : elle rejoindra cette liste.</p>)}
        <div class="actions">
          <button type="button" class="lien a-gauche" onClick={() => { store.sound('clic'); void save(); }}>Copie dans un fichier</button>
          <Button autoFocus onClick={() => store.closeModal()}>Annuler</Button>
          <Button kind="plein" onClick={() => { store.closeModal(true); onPick(b); }}>Y revenir</Button>
        </div>
      </div>
    ),
  });
}
