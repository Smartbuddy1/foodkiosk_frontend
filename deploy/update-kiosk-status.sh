#!/usr/bin/env bash
# One-time update for the live Checkout-based build. Keep the existing payments and prices.
set -euo pipefail
cd "$(dirname "$0")/.."
web=$(realpath -e -- "${1:?Usage: bash deploy/update-kiosk-status.sh /var/www/foodkiosk}")
if ! grep -Eq '/foodkiosk/assets/index-(CsgavipI|BLGz3QNf|Af0G8gOq|CXqyDgz7|BAJxAPBw)\.js' "$web/index.html"; then
  echo "This site is not on a supported Checkout release. Nothing changed."
  exit 1
fi
stage=$(mktemp -d "$HOME/food-status-XXXXXXXX")
echo "Temporary build directory: $stage"
git archive ed982640d1a189dbf196a839391820db202b2252 client shared package.json package-lock.json | tar -xf - -C "$stage"
git show --format= 40b6d1009ccd0442fcfdb30fb0ff9643495f2bed -- client/src |
  git -C "$stage" apply --ignore-space-change -
node deploy/prepare-kiosk-status.cjs "$stage"
(
  cd "$stage"
  npm ci --include=dev --no-fund --no-audit
  npm run build
)
if [[ -w "$web" && -w "$web/assets" ]]; then
  bash deploy/publish-kiosk-status.sh "$web" "$stage/client/dist"
else
  sudo bash deploy/publish-kiosk-status.sh "$web" "$stage/client/dist"
fi
