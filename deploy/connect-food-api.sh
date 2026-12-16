#!/usr/bin/env bash
# Prepare the Food-only include without editing the shared site.
set -euo pipefail
cd "$(dirname "$0")"
api=${1:?Usage: bash deploy/connect-food-api.sh API_PRIVATE_IP CERT_SHA256}
pin=${2:?Use the SHA256 fingerprint from the Food API host}
[[ $api =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ && $pin =~ ^[a-fA-F0-9]{64}$ ]] || {
    echo "Invalid IP or certificate fingerprint."
    exit 1
}
tmp=$(mktemp -d)
trap 'rm -f "$tmp/backend.crt" "$tmp/foodkiosk-api.inc"; rmdir "$tmp"' EXIT
timeout 10 openssl s_client -connect "$api:4011" -servername food-api.internal </dev/null 2>/dev/null |
    openssl x509 -out "$tmp/backend.crt" || {
        echo "No backend certificate. Check the private route and inbound TCP 4011 from this frontend."
        exit 1
    }
actual=$(openssl x509 -in "$tmp/backend.crt" -outform DER | sha256sum | cut -d ' ' -f1)
[[ "$actual" == "${pin,,}" ]] || { echo "Backend certificate fingerprint mismatch."; exit 1; }
curl --noproxy '*' -fsS --max-time 10 --cacert "$tmp/backend.crt" \
    --resolve "food-api.internal:4011:$api" https://food-api.internal:4011/api/health |
    python3 -c 'import sys,json; h=json.load(sys.stdin); sys.exit(0 if h.get("ok") and h.get("service")=="food-kiosk-api" else "Food API health check failed")'
sed "s/@API_IP@/$api/g" foodkiosk-api.inc.in > "$tmp/foodkiosk-api.inc"
install_food_file() {
    if sudo test -e "$2"; then
        sudo cmp -s "$1" "$2" || { echo "Existing $2 differs. Review it first."; exit 1; }
    else
        sudo install -m 0644 "$1" "$2"
    fi
}
install_food_file "$tmp/backend.crt" /etc/nginx/foodkiosk-backend.crt
install_food_file "$tmp/foodkiosk-api.inc" /etc/nginx/foodkiosk-api.inc
echo "Verified food-kiosk-api over private HTTPS."
echo "Inside the website HTTPS server, include this line once:"
echo "include /etc/nginx/foodkiosk-api.inc;"
