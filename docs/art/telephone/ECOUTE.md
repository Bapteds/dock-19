# Le téléphone à l'oreille

Personne n'a encore écouté ces sons : ils ont été calculés et mesurés, pas entendus. Compte 10 minutes, au casque puis une fois sur les haut-parleurs de l'ordinateur. **Commence avec le volume de l'ordinateur au tiers.**

Lance `npm run dev`, ouvre http://localhost:5173/?tel, nouvelle partie, sors de la planque. Ouvre la console (Cmd + Option + J) et colle ceci :

```js
s = clan.sim().state; homme = s.phone.contacts.find((c) => c.ref.type === 'homme');
regle = (r) => clan.api.dispatch({ type: 'phone_settings', settings: r });
sonne = () => { s.phone.callbacks = [{ contactId: homme.id, at: 0, text: null }]; };
message = () => { s.phone.memo['suite:' + homme.id] = JSON.stringify({ at: 0, text: { key: 'reponse/nouvelles', variant: 0, params: {} } }); };
temps = (t) => Object.assign(s.city.weather, { next: t, changesAt: s.time.now });
```

## Les yeux fermés
Après chaque geste, dis ce qui se passe avant de regarder.

| | À faire | Ce que tu dois entendre |
|---|---|---|
| 1 | `sonne()`, téléphone rangé | Quatre bips ronds, deux par deux, puis un silence |
| 2 | Sors le téléphone, puis `regle({ ringtone: 1 })`, `2`, `3`, `0` | Chaque sonnerie une fois. 1 : verre, deux coups qui résonnent. 2 : bois, des coups secs qui se resserrent. 3 : souffle, deux sifflements qui montent |
| 3 | `sonne()`, puis décroche. Encore une fois, puis refuse. Encore, puis range | La sonnerie se coupe net à chaque fois. Rangé, elle ne revient pas pour cet appel |
| 4 | `regle({ silent: true })`, puis `sonne()` et `message()` | Un vibreur : deux secousses qui reviennent pour un appel, une seule pour un message. Puis `regle({ silent: false })` |
| 5 | Appelle un de tes hommes | Trois petits points, une note longue qui revient, puis un déclic quand il décroche. S'il ne répond pas : trois notes égales |
| 6 | Raccroche | Un déclic et deux notes courtes |
| 7 | `message()`, puis réponds | Reçu : deux gouttes, la seconde plus basse. Envoyé : un petit souffle qui monte |
| 8 | Sors, touche l'écran, range | Tissu et note claire ; un petit choc mat ; tissu et choc sourd |
| 9 | `s.phone.main.signs = ['gresillement']`, puis appelle et reste en ligne | La ligne craque un peu, de temps en temps |

## Dans la rue
| | À faire | Ce que tu dois entendre |
|---|---|---|
| 10 | `temps('orage')`, attends 30 s, puis `sonne()` | Elle s'entend encore, sans crier |
| 11 | `sonne()` au bord d'une avenue chargée | Pareil |
| 12 | `sonne()`, puis tire plusieurs coups | Les tirs passent devant, la sonnerie recule. Elle revient peu à peu |
| 13 | `sonne()`, puis pause ; ensuite `sonne()`, puis retour au menu | Plus rien tout de suite. À la reprise, elle recommence |

## Ce que tu me réponds
Le numéro, puis un mot : trop fort, trop faible, agaçant, pas reconnu. Et trois questions :
- Quelle sonnerie gardes-tu, laquelle jettes-tu ?
- L'une d'elles te rappelle-t-elle un vrai téléphone ou un air connu ?
- Après une demi-heure de jeu, qu'est-ce qui fatigue en premier ?
