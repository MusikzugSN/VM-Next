#!/usr/bin/env bash
set -euo pipefail

base=$1

curl -fsS -o /dev/null "$base/"

for path in / /members/unknown /favicon.ico /chunk-aa_bb-c1.js; do
  headers=$(curl -sS -o /dev/null -D - "$base$path")
  grep -qi "^content-security-policy: default-src 'self'" <<<"$headers" || { echo "$path: no policy"; exit 1; }
  grep -qi "^x-frame-options: DENY" <<<"$headers" || { echo "$path: can be embedded"; exit 1; }
done

status=$(curl -sS -o /dev/null -w '%{http_code}' "$base/chunk-aa_bb-c1.js")
test "$status" = 404 || { echo "missing bundle answers $status"; exit 1; }
