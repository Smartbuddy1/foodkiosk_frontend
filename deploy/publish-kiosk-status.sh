#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
web=$(realpath -e -- "${1:?Specify the existing Food kiosk web directory}")
site=$(realpath -e -- "${2:-site}")
index="$web/index.html"
[[ "$web" == */foodkiosk && -d "$web/assets" && -f "$web/food-config.js" && ! -L "$index" ]]
grep -Fq 'name="food-kiosk-mode" content="production"' "$site/index.html"
if cmp -s "$index" "$site/index.html"; then echo 'Kiosk touch controls and client dashboard already installed.'; exit 0; fi
if ! grep -Eq '/foodkiosk/assets/index-(CsgavipI|BLGz3QNf|Af0G8gOq|CXqyDgz7)\.js' "$index"; then
  echo "Unexpected site version. Refusing to replace another release."
  exit 1
fi
js=$(grep -oE 'index-[A-Za-z0-9_-]+\.js' "$site/index.html")
css=$(grep -oE 'index-[A-Za-z0-9_-]+\.css' "$site/index.html")
grep -Fq 'food-kiosk/sequence-v1' "$site/assets/$js"
grep -Fq 'store-best-sellers' "$site/assets/$js"
grep -Fq 'data-kiosk-status' "$site/assets/$js"
grep -Fq 'checkout.razorpay.com' "$site/assets/$js"
grep -Fq 'kiosk-fade' "$site/assets/$css"
grep -Fq 'kiosk-product-photo' "$site/assets/$css"
backup=$(mktemp -d "$HOME/food-status-previous-XXXXXXXX")
cp -p -- "$index" "$backup/index.html"
echo "Web entry backup: $backup/index.html"
for file in "$js" "$css"; do
  install -m 0644 "$site/assets/$file" "$web/assets/$file"
  cmp -s "$site/assets/$file" "$web/assets/$file"
done
temp=$(mktemp "$web/.food-entry.XXXXXXXX")
trap 'rm -f -- "$temp"' EXIT
install -m 0644 "$site/index.html" "$temp"
cmp -s "$index" "$backup/index.html" || { echo 'Deployment changed. Check the site before retrying.'; exit 1; }
mv -f -- "$temp" "$index"
echo 'Kiosk touch controls and client dashboard updated. Restart the kiosk app when idle.'
