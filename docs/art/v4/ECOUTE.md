# Liste d'écoute de la V4

Personne n'a encore écouté ces sons : ils ont été calculés et mesurés, pas entendus. Compte 20 minutes, au casque de préférence (la gauche et la droite comptent).
**Commence avec le volume de l'ordinateur au tiers**, puis monte. Réglages du jeu par défaut : général 80 %, effets 100 %, musique 60 %. Pour juger les ambiances, mets la musique à 0.
Lancer : `npm run dev`, http://localhost:5173/, nouvelle partie, sortir de la planque. Ouvre la console (Cmd + Option + J) et colle d'abord :

```js
s = clan.sim().state; C = await import('/src/core/city/index.ts');
moi = () => s.mission.units.find((u) => u.manId === s.player.man.id).pos;
heure = (h) => { const d = C.nextHour(s.time.now, h) - s.time.now; s.time.now += d; s.city.weather.changesAt += d; };
temps = (t) => Object.assign(s.city.weather, { next: t, changesAt: s.time.now });
```

## L'heure, le temps, le lieu
Ferme les yeux après chaque commande. Un temps met 25 s à s'installer.

| | Son | Commande | Ce que tu dois entendre |
|---|---|---|---|
| 1 | Aube | `temps('degage'); heure(7)` | Le merle et les oiseaux du matin, peu de voitures |
| 2 | Matin | `heure(10)` | Moineaux, circulation au sec, camions qui reculent |
| 3 | Midi | `heure(11.98)` | La grande cloche sonne midi, puis couverts et voix aux terrasses |
| 4 | Soir et nuit | `heure(19)`, puis `heure(1)` | Martinets, rideaux de fer ; puis grillons, une chouette, la ville loin |
| 5 | Ciel dégagé, nuages | `temps('degage')`, `temps('nuages')` | Dégagé : calme et clair. Nuages : le vent dans les feuilles |
| 6 | Orage | `temps('orage')` | Forte pluie. L'éclair d'abord, le tonnerre après : il claque s'il est proche, il roule s'il est loin |
| 7 | Sol qui sèche | De `temps('orage')` à `temps('degage')`, puis marche | Pas mouillés, puis mêlés, puis secs au bout de 3 minutes environ |
| 8 | Quartier | Va au port, au centre, en banlieue | Port : mouettes, grues, eau. Centre : circulation, klaxons. Banlieue : chiens, volets, oiseaux |

## Après un crime

| | Son | Commande ou geste | Ce que tu dois entendre |
|---|---|---|---|
| 9 | Les trois sirènes | `appel('ambulance')`, puis `'pompiers'`, puis `'police'` | Elle vient de loin, sourde et avec écho, puis nette. Ambulance : deux notes rapides. Pompiers : deux notes lentes et graves. Police : la sirène déjà connue |
| 10 | Les secours travaillent | Reste sur place, 25 s puis 45 s | Portières et brancard ; pompiers : lance à eau ; police : radio d'agent. Puis ils remontent |
| 11 | Téléphone, chien | `maison()`, puis approche-toi de la première maison à droite de la planque | Un téléphone étouffé derrière le mur, 15 s sur 30. Net si tu entres. Un chien inquiet |
| 12 | Curieux | Attends qu'on s'attroupe autour d'un vrai drame | Des voix basses, d'autant plus présentes qu'ils sont nombreux |
| 13 | Radio | Allume le poste d'une maison, puis `heure(11.98)` | Indicatif, puis une voix de journal. La musique du poste s'efface et revient. On ne comprend pas les mots, c'est voulu |

```js
appel = (kind) => s.crime.calls.push({ id: 9000 + s.time.tick, kind, caseId: null, pos: { ...moi() }, calledBy: null, status: 'route', arrivesAt: s.time.now + 25, leavesAt: s.time.now + 70, vehicleId: null, unitIds: [], patientId: null });
maison = () => s.crime.cases.push({ id: 9002, kind: 'meurtre', status: 'cache', at: s.time.now, pos: { ...moi() }, streetId: 'rue_acacias', buildingId: 'a_maison_1', victim: null, bodyId: null, byPlayer: false, manIds: [], heatPaid: true, discovery: { stage: 'signes', nextAt: null, byId: null, gestures: [], door: 'fermee', enterChance: 0, missing: false }, steps: [], clues: [], inspectorId: null, progress: 0, nextAt: null, suspects: [], known: false, warrant: null, aftermath: { sealedUntil: 0, flowersUntil: 0, funeralAt: 0, emptiedAt: 0, closedUntil: 0 }, memo: { mode: 'absent' } });
```
Ces deux commandes abîment la partie : prends-en une nouvelle, sans la garder.

## Tribunal et prison

| | Son | Où | Ce que tu dois entendre |
|---|---|---|---|
| 14 | Procès | Fais-toi arrêter avec un dossier contre toi | Une grande salle : bancs, toux, papiers. La salle murmure à chaque réponse. Le maillet au verdict |
| 15 | Prison | Après une peine, joue une séance et change de pièce | Grilles, trousseau, rondes, voix lointaines. Réfectoire : couverts. Cour : dehors, mouettes. Atelier : lime, marteau. Sirène si l'évasion rate |

## Vague 6 : taxi, Ferrailleurs, bonjour
Mêmes conditions : nouvelle partie, `s` et `moi` collés dans la console. Le taxi et le salut se jouent sans console.

| | Son | Commande ou geste | Ce que tu dois entendre |
|---|---|---|---|
| 16 | Taxi, il attend | Téléphone, contact taxi, « Envoie-moi une voiture » | Une voiture qui s'arrête, puis deux petits coups de klaxon, toujours les mêmes |
| 17 | Taxi, à bord | Monte et donne une adresse | Portière, le compteur qui tinte. Puis le moteur et la rue, étouffés, comme derrière une vitre |
| 18 | Taxi, passer le trajet | « Passer le trajet » | Un ronron calme, aucun vacarme. À l'arrivée : compteur, portière, et la rue revient d'un coup |
| 19 | Les Ferrailleurs reculent | Attaque leur rue aux Terrasses, ou `repli()` | Sans lire : des hommes qui crient en s'éloignant, et leurs pas qui faiblissent. Pas un appel à l'attaque |
| 20 | Bonjour rendu | E près d'un habitant paisible, ou `salut(true)` puis `salut(false)` | Chaleureux : deux notes qui montent. Froid : un son bas et court. Discret dans les deux cas |

Les commandes de secours jouent l'événement seul, sans personne à l'écran :
```js
joue = (e) => { const sim = clan.sim(), vrai = sim.update; sim.update = (d) => { sim.update = vrai; return [...vrai.call(sim, d), e]; }; };
repli = () => joue({ type: 'bark', kind: 'repli', unitId: -1, pos: { x: moi().x + 14, z: moi().z } });
salut = (warm) => joue({ type: 'greeted', unitId: 99999, warm, pos: { x: moi().x + 2, z: moi().z } });
```

## Gros coups et cadeau
Le cadeau s'écoute dès maintenant. Les points 21 à 25 attendent que les trois coups soient posés sur la carte : d'ici là, rien ne doit s'entendre.

| | Son | Commande ou geste | Ce que tu dois entendre |
|---|---|---|---|
| 21 | Porte de wagon | Fouille un wagon jusqu'au bout | Un loquet, la porte qui roule d'un trait, un gros choc de tôle au bout |
| 22 | Porte de la salle des coffres | À deux, tenez devant la porte ronde jusqu'au bout | Les verrous un par un, un grondement lent pendant qu'elle tourne, puis un arrêt sourd. Il finit en même temps que l'image |
| 23 | Casier de la banque | Vide un casier | Le coffre habituel, en plus petit |
| 24 | Vitrine de la vente | Prends un lot | Une petite serrure et du verre qui pivote. Rien ne casse |
| 25 | Salle des ventes | Entre au marché couvert le soir, sans arme, et attends | On parle bas, une voix relance de temps en temps, parfois un coup de maillet. Si ça panique, la salle se tait |
| 26 | Cadeau | Offre un objet à un ami, ou `cadeau(false)` puis `cadeau(true)` | Du papier, puis un merci qui s'ouvre. S'il reconnaît l'objet volé : un silence, puis deux sons bas |

```js
cadeau = (known) => joue({ type: 'gift_given', unitId: 99999, good: 'montre', known, pos: { x: moi().x + 2, z: moi().z } });
```
`joue` est la commande donnée juste au-dessus.

## Mesuré, pas entendu
Rendu hors ligne avec le vrai code du jeu, musique coupée, rue vide de voitures et de passants.
- 3 quartiers, 5 heures, 7 temps, soit 105 ambiances de 22 s : jamais de silence, jamais de saturation. L'écart entre la plus calme (nuit de brume en banlieue) et la plus forte (orage) est de 12 dB.
- Une comparaison automatique des sons, sur 14 s, retrouve le quartier 94 fois sur 105 et le temps 78 fois sur 105. L'heure est retrouvée 15 fois sur 15 par ciel dégagé, mais **mal sous la pluie (5 sur 15) et l'averse (4 sur 15)** : la pluie couvre presque tout. Accalmie et ciel dégagé se ressemblent.
- Changements de temps, d'heure et de quartier : ni trou, ni claquement.
- Sirènes à 10, 40, 100 et 200 m : chaque pas s'entend. À 280 m, elle se perd dans la ville.
- Téléphone sous la pluie : il ressort encore à 38 m.
- Pire cas (fusillade, explosions, quatre sirènes, orage, alarme) : pas de saturation.
- V4 fermée : mêmes niveaux d’ensemble qu’avant, à 0,2 dB près, et aucun nouveau son de ville.

## À juger à l'oreille
- Est-ce qu'on reconnaît les choses, ou est-ce que ça sonne faux ? Surtout les voix (foule, journal, sanglot), les oiseaux et le chien : ce sont les plus difficiles à fabriquer.
- Est-ce que le téléphone, le chien ou les grillons agacent au bout de cinq minutes ?
- Est-ce que l'orage est trop fort par rapport au reste ?

## Ce qui m'aide le plus dans ta réponse
Le numéro, puis un mot : trop fort, trop faible, agaçant, pas reconnu.
