# Food Kiosk frontend

React and Vite serve the kiosk, kitchen display, token display and staff portals.
The production build uses `/foodkiosk/`. The API deploys from the sibling
`Smartbuddy1/foodkiosk_backend` repository. This repo includes the shared
TypeScript package used by this frontend version.

## First deploy on the frontend EC2

Use Node 24, npm and rsync. Run from the deployment account:

```bash
git clone https://github.com/Smartbuddy1/foodkiosk_frontend.git ~/foodkiosk_frontend
cd ~/foodkiosk_frontend
npm ci --include=dev && npm run build
```

After a successful build, set the actual Nginx document root below. Publish
assets before the HTML entry point. The commands preserve the site's public
API configuration on subsequent deployments.

```bash
web_dir=/var/www/site/foodkiosk
sudo mkdir -p "$web_dir" &&
  sudo rsync -a --exclude='/food-config.js' --exclude='/index.html' client/dist/ "$web_dir/" &&
  sudo cp -n client/dist/food-config.js "$web_dir/food-config.js" &&
  sudo rsync -a client/dist/index.html "$web_dir/index.html"
```

On first deploy, edit the published `food-config.js` and put the Food API's
actual HTTPS origin in this public setting. REST uses its `/api` path and
Socket.IO uses the same origin. The example hostname is a placeholder.

```js
window.FOOD_API_ORIGIN = "https://food-api.example.com";
```

Inside the existing website's HTTPS Nginx server block, set the root to
the same parent directory used above:

```nginx
location = /foodkiosk { return 308 /foodkiosk/$is_args$args; }
location ^~ /foodkiosk/assets/ {
    root /var/www/site;
    try_files $uri =404;
}
location ^~ /foodkiosk/updates/ {
    root /var/www/site;
    add_header Cache-Control "no-store";
    try_files $uri =404;
}
location ^~ /foodkiosk/ {
    root /var/www/site;
    index index.html;
    add_header Cache-Control "no-cache";
    try_files $uri $uri/ /foodkiosk/index.html;
}
```

Run `sudo nginx -t` before reloading changed Nginx configuration. Open
`/foodkiosk/` and refresh `/foodkiosk/super-admin` directly. Other screens
include `/foodkiosk/admin`, `/foodkiosk/kds` and `/foodkiosk/display`.

For updates, run `git pull --ff-only` in this checkout, repeat the install
and build commands, then publish `client/dist/` as above. For local development
use `npm ci --include=dev` and `npm run dev`. The development URL defaults to
http://localhost:5173 and the local API to http://localhost:4000/api.

## Browser demo at /frontend/

From the frontend checkout, build and publish the standalone demo:

```bash
git pull --ff-only &&
npm ci --include=dev &&
npm run build:demo &&
sudo mkdir -p /var/www/foodkiosk-demo/frontend &&
sudo rsync -a --delay-updates client/dist-demo/ /var/www/foodkiosk-demo/frontend/
```

Add this section once inside the existing website's HTTPS server block:

```nginx
# ==========================================
# FOOD KIOSK BROWSER DEMO
# ==========================================
location = /frontend {
    return 308 /frontend/$is_args$args;
}

location ^~ /frontend/ {
    root /var/www/foodkiosk-demo;
    index index.html;
    add_header Cache-Control "no-cache";
    try_files $uri $uri/ =404;
}
```

Run `sudo nginx -t && sudo systemctl reload nginx` after editing Nginx.
Open `/frontend/`, add a sample item, continue to payment and choose
**Simulate test payment** to see a test receipt. Menu, cart and simulated
payment run in the browser independently of API, device and printer status.
Keep using `npm run build` and `client/dist/` for the paired production kiosk.
