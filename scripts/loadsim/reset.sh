#!/usr/bin/env bash
# Deja el Supabase local con las migraciones + la empresa simulada (sin histórico).
# BORRA todo lo que haya en esa base (se niega si hay cuentas que no son de prueba).
# Uso: scripts/loadsim/reset.sh [orchards] [tls_por_huerto] [runners_por_huerto] [pickers_por_tl]
set -euo pipefail
cd "$(dirname "$0")/../.."
export PGPASSWORD=postgres
P="psql -h 127.0.0.1 -p 54322 -U postgres -d postgres -X -q -v ON_ERROR_STOP=1"
# Esto BORRA la base local entera: solo si dentro no hay más que cuentas de prueba
if [ "${LOADSIM_WIPE:-}" != yes ]; then
  real=$($P -tAc "SELECT count(*) FROM auth.users WHERE email !~* '@(harvestpro\.nz|loadsim\.nz|centralpac\.sim)$'") || {
    echo "No he podido mirar qué hay en la base local: no la borro. ¿Está arrancado Supabase?" >&2; exit 1; }
  if [ "$real" != 0 ]; then
    echo "La base local tiene $real cuentas que no son de prueba y esto la borra entera." >&2
    echo "Haz una copia (scripts/backup-local.sh) y, si de verdad quieres borrarla: LOADSIM_WIPE=yes $0" >&2
    exit 1
  fi
fi
npx supabase db reset --no-seed >/dev/null 2>&1
$P -v orchards="${1:-3}" -v tls="${2:-4}" -v runners="${3:-3}" -v pickers_per_tl="${4:-20}" -f scripts/loadsim/sql/01_company.sql >/dev/null
cp /tmp/loadsim_accounts.csv scripts/loadsim/accounts.csv
$P -f scripts/loadsim/sql/02_history_generator.sql >/dev/null
echo "loadsim: empresa lista ($(($(wc -l < scripts/loadsim/accounts.csv) - 1)) cuentas)"
