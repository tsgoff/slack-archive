#!/usr/bin/env bash
set -euo pipefail

# ------------------------------------------------------------
# Konfiguration
# ------------------------------------------------------------
IMAGE_NAME="slack-archive:dev"
CONTAINER_NAME="slack-archiver"
ARCHIVE_SUBDIR="slack-archive_USERDATA"

# ------------------------------------------------------------
# Pfade robust ermitteln (egal von wo gestartet)
# ------------------------------------------------------------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ARCHIVE_DIR="$SCRIPT_DIR/$ARCHIVE_SUBDIR"

# ------------------------------------------------------------
# Vorbereitung
# ------------------------------------------------------------
mkdir -p "$ARCHIVE_DIR"

echo "Baue Docker Image..."
docker build --no-cache -t "$IMAGE_NAME" .

# ------------------------------------------------------------
# TTY-Erkennung
# ------------------------------------------------------------
DOCKER_TTY=""
if [ -t 1 ]; then
  DOCKER_TTY="-it"
fi

# ------------------------------------------------------------
# Alten Container entfernen (falls vorhanden)
# ------------------------------------------------------------
docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true

# ------------------------------------------------------------
# Container starten
# ------------------------------------------------------------
echo "Starte Container..."
docker run \
  --name "$CONTAINER_NAME" \
  --mount type=bind,source="$ARCHIVE_DIR",target=/slack-archive/slack-archive \
  $DOCKER_TTY \
  "$IMAGE_NAME" \
  "$@"

# ------------------------------------------------------------
# Alte Backups löschen (alle bis auf das neueste)
# ------------------------------------------------------------
echo "Räume alte Backups auf..."

cd "$ARCHIVE_DIR" || exit 1

mapfile -t BACKUPS < <(ls -1d data_backup_* 2>/dev/null | sort)

if (( ${#BACKUPS[@]} > 1 )); then
  echo "Lösche alte Backups:"
  printf '%s\n' "${BACKUPS[@]:0:${#BACKUPS[@]}-1}" | xargs rm -rf --
else
  echo "Nichts zu löschen (0 oder 1 Backup vorhanden)."
fi

echo "Fertig."
