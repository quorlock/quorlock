#!/usr/bin/env sh
# Build the site and publish it to the VPS that serves quorlock.xyz (nginx, /var/www/quorlock.xyz).
# Usage (from web/):  sh scripts/deploy-vps.sh
# SSH asks for the password, or uses your SSH key. Nothing secret is stored here.
#   DEPLOY_HOST  required, e.g. root@your-server
#   DEPLOY_PORT  SSH port, default 22
#   SKIP_BUILD=1 upload the existing out/ without rebuilding
set -eu
HOST="${DEPLOY_HOST:?set DEPLOY_HOST, e.g. root@your-server}"
PORT="${DEPLOY_PORT:-22}"
cd "$(dirname "$0")/.."

[ "${SKIP_BUILD:-}" = 1 ] || npm run build
[ -f out/index.html ] || { echo "out/index.html missing: run npm run build" >&2; exit 1; }

# One connection: stream the build, unpack next to the live copy, then swap (previous copy kept as .prev).
tar -czf - -C out --exclude=_headers . | ssh -p "$PORT" "$HOST" '
  set -e
  D=/var/www/quorlock.xyz
  rm -rf "$D.new" && mkdir -p "$D.new" && tar -xzf - -C "$D.new"
  chown -R www-data:www-data "$D.new"
  find "$D.new" -type d -exec chmod 755 {} + && find "$D.new" -type f -exec chmod 644 {} +
  if [ -d "$D" ]; then rm -rf "$D.prev" && mv "$D" "$D.prev"; fi
  mv "$D.new" "$D"
  echo "deployed: $(find "$D" -type f | wc -l) files"
'
echo "check: https://quorlock.xyz/"
# Roll back: ssh -p PORT HOST 'D=/var/www/quorlock.xyz; mv $D $D.bad && mv $D.prev $D'
