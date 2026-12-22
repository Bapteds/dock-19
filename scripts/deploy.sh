#!/usr/bin/env bash
# Déploie le dernier commit sur le serveur. Voir docs/DEPLOIEMENT.md.
set -euo pipefail

usage() {
  cat <<'EOF'
Usage : scripts/deploy.sh [--rollback] [--dry-run]
  (sans option)  vérifie, envoie le dernier commit, construit l'image sur le serveur et la démarre
  --rollback     revient à la version précédente
  --dry-run      montre les étapes sans rien lancer, sans connexion
EOF
}
die() { echo "Erreur : $*" >&2; exit 1; }

ACTION=deploy
DRY=0
for arg in "$@"; do
  case "$arg" in
    --rollback) ACTION=rollback ;;
    --dry-run) DRY=1 ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "option inconnue : $arg" ;;
  esac
done

cd "$(dirname "${BASH_SOURCE[0]}")/.."

# --- Configuration : le fichier est lu, jamais exécuté ---
if [ -f .env.deploy ]; then
  while IFS='=' read -r key value || [ -n "$key" ]; do
    case "$key" in
      DEPLOY_HOST|DEPLOY_USER|DEPLOY_DIR|DEPLOY_PORT|DEPLOY_SSH_PORT)
        value="${value%$'\r'}"
        [ -n "${!key:-}" ] || printf -v "$key" '%s' "$value" ;;
    esac
  done < .env.deploy
fi

missing=''
for key in DEPLOY_HOST DEPLOY_USER DEPLOY_DIR DEPLOY_PORT; do
  [ -n "${!key:-}" ] || missing="$missing $key"
done
[ -z "$missing" ] || die "variables manquantes :$missing (modèle : deploy/.env.deploy.example)"
SSH_PORT="${DEPLOY_SSH_PORT:-22}"

# Ces valeurs partent dans une commande distante : caractères simples seulement.
is_port() { [[ "$1" =~ ^[1-9][0-9]{0,4}$ ]] && [ "$1" -le 65535 ]; }
[[ "$DEPLOY_HOST" =~ ^[A-Za-z0-9][A-Za-z0-9.:-]*$ ]] || die "DEPLOY_HOST invalide"
[[ "$DEPLOY_USER" =~ ^[A-Za-z_][A-Za-z0-9_.-]*$ ]] || die "DEPLOY_USER invalide"
[[ "$DEPLOY_DIR" =~ ^(/[A-Za-z0-9_-][A-Za-z0-9._-]*){2,}$ ]] || die "DEPLOY_DIR invalide : chemin absolu, au moins deux niveaux, sans espace ni / final"
is_port "$DEPLOY_PORT" && [ "$DEPLOY_PORT" -ge 1024 ] || die "DEPLOY_PORT invalide (1024 à 65535)"
is_port "$SSH_PORT" || die "DEPLOY_SSH_PORT invalide"

SSH=(ssh -p "$SSH_PORT" -l "$DEPLOY_USER" "$DEPLOY_HOST")
# Seuls ces chemins quittent le Mac.
SOURCES=(Dockerfile .dockerignore package.json package-lock.json tsconfig.json vite.config.ts index.html deploy public src)

# --- Scripts exécutés sur le serveur, reçus par l'entrée standard de ssh ---
# versions/<tag>/{compose.yml,.env} : une par version. actuelle, precedente : tags.
remote_common() {
  cat <<'EOF'
set -euo pipefail
dir=$1
# Ce script arrive par l'entrée standard : docker ne doit pas la consommer.
docker() { command docker "$@" </dev/null; }
start() { docker compose -f "$dir/versions/$1/compose.yml" --env-file "$dir/versions/$1/.env" up -d --wait --wait-timeout 60; }
read_tag() { if [ -f "$dir/$1" ]; then cat "$dir/$1"; fi; }
current=$(read_tag actuelle)
previous=$(read_tag precedente)
EOF
}
remote_deploy() {
  remote_common
  cat <<'EOF'
tag=$2 port=$3
source="$dir/source-$tag"
trap 'rm -rf "$source"' EXIT
docker compose version >/dev/null
docker build -t "clan-web:$tag" "$source"
mkdir -p "$dir/versions/$tag"
cp "$source/deploy/compose.yml" "$dir/versions/$tag/compose.yml"
printf 'CLAN_TAG=%s\nCLAN_PORT=%s\n' "$tag" "$port" > "$dir/versions/$tag/.env"
if ! start "$tag"; then
  echo "La version $tag ne démarre pas." >&2
  docker compose -f "$dir/versions/$tag/compose.yml" --env-file "$dir/versions/$tag/.env" logs --tail 30 >&2 || true
  if [ -n "$current" ] && [ "$current" != "$tag" ]; then
    echo "Remise en route de $current." >&2
    start "$current"
  fi
  exit 1
fi
if [ -n "$current" ] && [ "$current" != "$tag" ]; then
  previous=$current
  echo "$previous" > "$dir/precedente"
fi
echo "$tag" > "$dir/actuelle"
# On garde la version en ligne et la précédente.
for path in "$dir"/versions/*/; do
  old=$(basename "$path")
  if [ "$old" != "$tag" ] && [ "$old" != "$previous" ]; then
    docker image rm "clan-web:$old" >/dev/null 2>&1 || true
    rm -rf "$dir/versions/$old"
  fi
done
echo "En ligne : $tag. Précédente : ${previous:-aucune}."
EOF
}
remote_rollback() {
  remote_common
  cat <<'EOF'
[ -n "$previous" ] || { echo "Aucune version précédente." >&2; exit 1; }
if ! start "$previous"; then
  echo "La version $previous ne démarre pas, remise en route de $current." >&2
  start "$current"
  exit 1
fi
echo "$previous" > "$dir/actuelle"
echo "$current" > "$dir/precedente"
echo "En ligne : $previous. Précédente : $current."
EOF
}

show_target() {
  echo "Cible    : $DEPLOY_USER@$DEPLOY_HOST (SSH $SSH_PORT)"
  echo "Dossier  : $DEPLOY_DIR"
  echo "Port     : 127.0.0.1:$DEPLOY_PORT sur le serveur"
}
confirm() {
  [ -t 0 ] || die "confirmation impossible sans terminal"
  local answer
  read -r -p "Continuer ? Taper oui : " answer
  [ "$answer" = oui ] || die "annulé"
}
indent() { sed 's/^/    /'; }

# --- Retour arrière ---
if [ "$ACTION" = rollback ]; then
  echo "Retour à la version précédente"
  show_target
  echo "Commande : ${SSH[*]} bash -s -- $DEPLOY_DIR"
  if [ "$DRY" = 1 ]; then
    echo "Script distant :"; remote_rollback | indent
    echo "Essai à blanc : rien n'a été lancé."
    exit 0
  fi
  confirm
  remote_rollback | "${SSH[@]}" "bash -s -- $DEPLOY_DIR"
  exit 0
fi

# --- Déploiement ---
TAG="$(git rev-parse --short=12 HEAD)"
UNPACK="mkdir -p $DEPLOY_DIR/source-$TAG && tar -xf - -C $DEPLOY_DIR/source-$TAG"
RUN="bash -s -- $DEPLOY_DIR $TAG $DEPLOY_PORT"

blockers=''
[ -z "$(git status --porcelain)" ] || blockers="le dépôt a des changements non commités"
for path in "${SOURCES[@]}"; do
  git cat-file -e "HEAD:$path" 2>/dev/null || blockers="${blockers:+$blockers ; }$path absent du dernier commit"
done
if [ -n "$blockers" ]; then
  [ "$DRY" = 1 ] || die "$blockers"
  echo "Bloquerait un vrai déploiement : $blockers"
fi

echo "Déploiement de $TAG ($(git log -1 --format=%s))"
show_target
echo "Étapes   :"
echo "  1. npm run check"
echo "  2. git archive HEAD ${SOURCES[*]} | ${SSH[*]} \"$UNPACK\""
echo "  3. ${SSH[*]} \"$RUN\""
if [ "$DRY" = 1 ]; then
  echo "Script distant de l'étape 3 :"; remote_deploy | indent
  echo "Essai à blanc : rien n'a été lancé."
  exit 0
fi

npm run check || die "npm run check a échoué, rien n'a été envoyé"
[ "$(git rev-parse --short=12 HEAD)" = "$TAG" ] && [ -z "$(git status --porcelain)" ] || die "le dépôt a changé pendant la vérification"
show_target
confirm
git archive --format=tar HEAD "${SOURCES[@]}" | "${SSH[@]}" "$UNPACK"
remote_deploy | "${SSH[@]}" "$RUN"
