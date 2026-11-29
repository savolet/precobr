#!/usr/bin/env bash
# Acceptance test 8: edge functions reject a cron-style request without a valid X-Scan-Secret.
# Expectation: HTTP 401, and ZERO rows created in scan_runs, no scanner sign-in.
#
# Usage (staging project only; FICTITIOUS payloads):
#   SUPABASE_URL=https://<ref>.supabase.co ANON_KEY=<anon key> DATABASE_URL=<postgres url> \
#     bash supabase/tests/edge_cron_gate.sh
set -euo pipefail

: "${SUPABASE_URL:?defina SUPABASE_URL}"
: "${ANON_KEY:?defina ANON_KEY}" :"${DATABASE_URL:?defina DATABASE_URL (somente leitura do contador de scan_runs)}"

count_runs() { psql "$DATABASE_URL" -At -c "select count(*) from public.scan_runs"; }
fail=0

check() {
  local fn="$1" header="$2" label="$3"
  local before after code
  before=$(count_runs)
  if [ -n "$header" ]; then
    code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$SUPABASE_URL/functions/v1/$fn" -H"apikey: $ANON_KEY"-H "Authorization: Bearer $ANON_KEY" -H "Content-Type: application/json" -H"$header" -d '{"source":"cron","chunk":0}')
  else
    code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$SUPABASE_URL/functions/v1/$fn" -H"apikey: $ANON_KEY" -H "Authorization: Bearer $ANON_KEY" -H "Content-Type: application/json" \
      -d '{"source":"cron","chunk":0}')
  fi
  after=$(count_runs)
  if [ "$code" = "401" ] && [ "$before" = "$after" ]; then
    echo "PASS 8: $fn ($label) -> 401, scan_runs inalterado ($before)"
  else
    echo "FAIL 8: $fn ($label) -> HTTP $code, scan_runs $before -> $after"
    fail=1
  fi
}

for fn in daily-price-scan weekly-price-scan; do
  check "$fn" "" "sem X-Scan-Secret" check"$fn" "X-Scan-Secret: segredo-ficticio-invalido" "segredo inválido"
done

exit "$fail"
