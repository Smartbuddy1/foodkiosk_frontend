#!/usr/bin/env bash
# Apply the photo styles to an existing Food deployment without replacing its JS or API configuration.
set -euo pipefail
dir=$(cd "$(dirname "$0")" && pwd)
web=$(cd "${1:?Usage: bash deploy/apply-product-photos.sh /var/www/foodkiosk}" && pwd)
index="$web/index.html"
style="$dir/product-photos.css"
[[ -f "$index" && ! -L "$index" && -d "$web/assets" && -s "$style" ]] || { echo 'Check the Food web directory and stylesheet.'; exit 1; }
revision=$(sha256sum "$style" | cut -c1-12)
asset="food-photos-$revision.css"
link="<link rel=\"stylesheet\" href=\"/foodkiosk/assets/$asset\">"
if grep -Fq "$link" "$index" && cmp -s "$style" "$web/assets/$asset"; then
  echo 'Product photo styles are already installed.'
  exit 0
fi
bundle=$(sed -n 's|.*src="/foodkiosk/assets/\(index-[A-Za-z0-9_-]*\.js\)".*|\1|p' "$index")
if [[ -z "$bundle" ]] || ! grep -Fq 'kiosk-product-photo w-full object-cover' "$web/assets/$bundle" ||
   ! grep -Fq '</head>' "$index" || grep -Fq '/assets/food-photos-' "$index"; then
  echo 'This patch is only for the older Food Kiosk layout. No files changed.'
  exit 1
fi
backup=$(mktemp -d "$HOME/food-photos-XXXXXXXX")
cp -p "$index" "$backup/index.html"
echo "Previous entry saved in $backup"
tmp=$(mktemp "$web/.product-photos.XXXXXXXX")
trap 'rm -f -- "$tmp"' EXIT
sed "s|</head>|$link</head>|" "$backup/index.html" > "$tmp"
grep -Fq "$link" "$tmp"
chmod 0644 "$tmp"
install -m 0644 "$style" "$web/assets/$asset"
cmp -s "$style" "$web/assets/$asset"
cmp -s "$index" "$backup/index.html" || { echo 'The site changed during setup. Please retry.'; exit 1; }
mv -f -- "$tmp" "$index"
echo 'Product photos updated. Restart the kiosk app while idle. Refresh Admin with Ctrl+F5.'
