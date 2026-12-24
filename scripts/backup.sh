#!/usr/bin/env bash
# =============================================================================
# backup.sh — Manual database backup script for HarvestPro NZ
#
# Usage:
#   ./scripts/backup.sh                    # Backup production DB
#   ./scripts/backup.sh --list FILE        # List contents of a backup
#
# No restaura. Restaurar encima de una base de Supabase con datos
# (pg_restore --clean) borra los REVOKE de las migraciones: en una prueba, anon
# pasó de poder ejecutar 36 funciones a 128 (24 dic 2026). La forma segura es la
# de scripts/restore-local.sh --fresh-stack: base nueva, las migraciones ponen el
# esquema y los permisos, y de la copia solo se cargan los datos.
# Guía: docs/backups-local.md
#
# Prerequisites:
#   - pg_dump of the same major version as the server, or newer
#   - PostgreSQL client installed (sudo apt install postgresql-client)
#   - DATABASE_URL environment variable set
#     OR individual vars: DATABASE_HOST, DATABASE_USER, DATABASE_PASSWORD, DATABASE_NAME
#
# To get your Supabase direct connection string:
#   Supabase Dashboard → Project Settings → Database → Connection string (URI mode)
#   Use the "Direct connection" URL, NOT the pooler URL for pg_dump
# =============================================================================

set -euo pipefail
# La copia lleva nóminas, teléfonos y contraseñas cifradas: solo para quien la hace
umask 077

TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_DIR="${BACKUP_DIR:-./backups}"
BACKUP_FILE="${BACKUP_DIR}/harvestpro_${TIMESTAMP}.dump"

# ── Colours ──────────────────────────────────────────────
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; NC='\033[0m'

info()    { echo -e "${GREEN}[INFO]${NC} $1"; }
warn()    { echo -e "${YELLOW}[WARN]${NC} $1"; }
error()   { echo -e "${RED}[ERROR]${NC} $1" >&2; exit 1; }

# ── Parse args ───────────────────────────────────────────
ACTION="backup"
TARGET_FILE=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --restore) error "This script does not restore: on top of a database with data it would open internal functions to everyone. Load the data into a new, empty database instead, as scripts/restore-local.sh --fresh-stack does (docs/backups-local.md)." ;;
    --list)    ACTION="list";    TARGET_FILE="$2"; shift 2 ;;
    *) error "Unknown argument: $1. Use --list FILE" ;;
  esac
done

# ── Connection config ─────────────────────────────────────
if [[ -n "${DATABASE_URL:-}" ]]; then
  info "Using DATABASE_URL connection"
  CONN_ARGS="$DATABASE_URL"
else
  : "${DATABASE_HOST:?DATABASE_HOST not set}"
  : "${DATABASE_USER:?DATABASE_USER not set}"
  : "${DATABASE_PASSWORD:?DATABASE_PASSWORD not set}"
  : "${DATABASE_NAME:?DATABASE_NAME not set}"
  export PGPASSWORD="$DATABASE_PASSWORD"
  CONN_ARGS="--host=$DATABASE_HOST --port=5432 --username=$DATABASE_USER --dbname=$DATABASE_NAME"
fi

# ── Actions ───────────────────────────────────────────────

do_backup() {
  mkdir -p "$BACKUP_DIR"
  info "Starting backup → $BACKUP_FILE"

  # Con otro nombre hasta saber que está entera: un pg_dump que falla deja un
  # archivo vacío que parecía una copia buena
  local partial="$BACKUP_FILE.partial"
  trap 'rm -f -- "$BACKUP_FILE.partial"' EXIT

  # Con dueños y permisos (sin --no-owner ni --no-acl): una copia sin ellos
  # restaura las funciones internas abiertas a todo el mundo
  if [[ -n "${DATABASE_URL:-}" ]]; then
    pg_dump "$DATABASE_URL" --format=custom --compress=9 --file="$partial"
  else
    # shellcheck disable=SC2086
    pg_dump $CONN_ARGS --format=custom --compress=9 --file="$partial"
  fi

  # Verify integrity
  [[ -s "$partial" ]] || error "pg_dump wrote an empty file"
  pg_restore --list "$partial" > /dev/null
  mv -- "$partial" "$BACKUP_FILE"

  SIZE=$(ls -lh "$BACKUP_FILE" | awk '{print $5}')
  info "✅ Backup complete: $BACKUP_FILE ($SIZE)"
  info "   Integrity: verified (pg_restore --list passed)"
}

do_list() {
  [[ -f "$TARGET_FILE" ]] || error "File not found: $TARGET_FILE"
  info "Contents of $TARGET_FILE:"
  pg_restore --list "$TARGET_FILE"
}

case "$ACTION" in
  backup)  do_backup ;;
  list)    do_list ;;
esac
