# Déploiement

Le jeu est un site statique servi par nginx dans un conteneur, derrière le proxy HTTPS du serveur.
L'image est construite sur le serveur à partir du dernier commit : Docker n'est pas nécessaire sur le Mac.
Les parties sont dans le navigateur de chaque joueur, liées au nom de domaine : changer de domaine les fait perdre, sauf export.

## Préparer le serveur (une fois)
1. Installer Docker 25 ou plus et Docker Compose 2.17 ou plus. Prévoir 1 Go de mémoire libre et 2 Go de disque pour la construction.
2. Choisir un utilisateur SSH avec une clé, membre du groupe `docker`. Ce groupe donne l'équivalent des droits root : réserver ce compte au déploiement.
3. Créer un dossier réservé au jeu, qui appartient à cet utilisateur.
4. Choisir un port libre. Le conteneur n'écoute que sur 127.0.0.1.
5. Faire pointer le domaine vers le serveur et ajouter le site au proxy, avec HTTPS. Exemples, à adapter :
```
# Caddy
jeu.example.com {
  reverse_proxy 127.0.0.1:PORT
}
# nginx, dans le bloc server HTTPS du domaine
location / {
  proxy_pass http://127.0.0.1:PORT;
  proxy_set_header Host $host;
}
```
Si le proxy tourne lui-même dans un conteneur, il ne voit pas ce 127.0.0.1 : il faudra adapter `deploy/compose.yml` à son réseau.

## Configurer le Mac (une fois)
```
cp deploy/.env.deploy.example .env.deploy
```
Remplir `.env.deploy`. Git l'ignore : ne jamais le commiter. Se connecter une première fois en SSH à la main pour vérifier l'empreinte du serveur.

## Premier déploiement et mises à jour
```
scripts/deploy.sh --dry-run   # montre tout, sans connexion
scripts/deploy.sh
```
Le script refuse de partir s'il manque une variable, si le dépôt a des changements non commités ou si `npm run check` échoue. Il affiche la cible et attend `oui`.
Si la nouvelle version ne démarre pas, il remet l'ancienne en route. La mise à jour coupe le site quelques secondes.
Contrôle sur le serveur : `curl http://127.0.0.1:PORT/healthz` répond `ok`.

## Retour arrière
```
scripts/deploy.sh --rollback
```
Il échange la version en ligne et la précédente, sans reconstruire. Relancé, il revient à la plus récente. Seules ces deux versions sont gardées.
Attention : si `SAVE_VERSION` a augmenté entre les deux, l'ancienne version peut refuser les parties déjà converties.

## Réglages
- Cache, en-têtes de sécurité, compression : `deploy/nginx.conf`. Tout nouveau domaine externe appelé par le jeu doit être ajouté à la `Content-Security-Policy`.
- Mémoire et processeur : `deploy/compose.yml`.
- Forcer HTTPS (HSTS) se règle dans le proxy, pas ici.
