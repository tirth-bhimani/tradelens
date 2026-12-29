#!/usr/bin/env bash
set -euo pipefail
export NEXT_PUBLIC_APP_URL="${RENDER_EXTERNAL_URL:?Missing Render origin}"
export ANALYTICS_SERVICE_URL=http://127.0.0.1:8000
export ANALYTICS_SERVICE_KEY="$(python -c 'import secrets; print(secrets.token_hex(32))')"
if [[ -z "${WORKER_DATABASE_URL:-}" ]]; then
  echo "CSV import and deletion unavailable. Set WORKER_DATABASE_URL per deploy/RENDER.md." >&2
fi
children=()
cleanup() {
  for pid in "${children[@]}"; do kill -TERM "$pid" 2>/dev/null || true; done
  wait || true
}
trap cleanup EXIT
trap 'exit 0' TERM INT
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-access-log &
children+=("$!")
python - <<'PY'
import time
from urllib.request import urlopen
for _ in range(60):
    try:
        with urlopen("http://127.0.0.1:8000/healthz", timeout=1) as response:
            if response.status == 200:
                break
    except OSError:
        pass
    time.sleep(0.5)
else:
    raise SystemExit("Analytics did not become ready")
PY
unset WORKER_DATABASE_URL RESEND_API_KEY
node node_modules/next/dist/bin/next start apps/web --hostname 0.0.0.0 --port "${PORT:-10000}" &
children+=("$!")
wait -n
exit 1
