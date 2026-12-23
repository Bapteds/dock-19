/** V4. Journal et radio. Propriétaire : dev-sauvegarde. Seul fichier à écrire dans `city.news`. */
import { NEWS } from '../../data';
import { V4_OPEN, newId } from '../query';
import type { EntityId, NewsItem, NewsKind, SimContext, StreetId } from '../types';

export interface NewsFact {
  kind: NewsKind;
  caseId: EntityId | null;
  streetId: StreetId | null;
  /** Nom de la victime ou du condamné. */
  name: string | null;
  /** Ce qu'on sait vraiment, une phrase. Le journal peut la déformer (`NEWS.wrongChance`). */
  body: string;
  source: NewsItem['source'];
}
/** Fait paraître une nouvelle. Pour `crime`, `justice` et `contracts`. Aujourd'hui : tout de suite, titre du premier modèle. */
export function publishNews(ctx: SimContext, fact: NewsFact): void {
  if (!V4_OPEN) return;
  const { state } = ctx, { city, time } = state;
  const { name, kind, caseId, streetId, body, source } = fact;
  const title = NEWS.titles[kind][0].replace('{nom}', name ?? 'Un inconnu').replace('{lieu}', 'en ville');
  const news: NewsItem = { id: newId(state), at: time.now, source, kind, title, body, caseId, streetId };
  city.news.push(news);
  if (city.news.length > NEWS.max) city.news.splice(0, city.news.length - NEWS.max);
  ctx.emit({ type: 'news_published', news });
}
