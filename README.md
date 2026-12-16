# Food Kiosk frontend

React and Vite serve the kiosk, kitchen display, token display and staff portals.
The hosted demo and paired kiosk builds both use `/foodkiosk/`. The API deploys from the sibling
`Smartbuddy1/foodkiosk_backend` repository. This repo includes the shared
TypeScript package used by this frontend version.

## Browser demo at /foodkiosk/

Deploy the matching Food API with its photo and session migrations first.
Open the client account's **Products** page to manage categories, upload
photos, change prices and set availability. In the demo build, **Preview
kiosk** opens that restaurant's published menu with simulated checkout.
Opening the base demo URL still shows the sample menu. The paired kiosk
build uses the restaurant assigned to the device and ignores preview links.

Use the existing Food Kiosk checkout and Nginx route. This publishes the
demo for every browser or kiosk that opens this URL. Admin and Super Admin
both sign in at `/foodkiosk/admin` with real Food accounts. The server role
determines which dashboard opens. Bookmarks for `/foodkiosk/super-admin` and
`/foodkiosk/login` redirect to the shared sign-in. Kitchen staff use
`/foodkiosk/kds`. Both builds require a working Food API for staff access.

```bash
cd ~/foodkiosk_frontend &&
git pull --ff-only &&
npm ci --include=dev &&
npm run build:demo &&
sudo cp -a client/dist-demo/assets/. /var/www/foodkiosk/assets/ &&
sudo install -m 0644 client/dist-demo/index.html /var/www/foodkiosk/index.html
```

Open `/foodkiosk/`, add a sample item, continue to payment and choose
**Simulate test payment** for a test receipt. The demo uses a bundled menu
and simulates checkout entirely in the browser. To switch the same URL back
to paired checkout, publish the regular build below.

## Paired kiosk deployment on the frontend EC2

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
web_dir=/var/www/foodkiosk
sudo mkdir -p "$web_dir" &&
  sudo rsync -a --exclude='/food-config.js' --exclude='/index.html' client/dist/ "$web_dir/" &&
  sudo cp -n client/dist/food-config.js "$web_dir/food-config.js" &&
  sudo rsync -a client/dist/index.html "$web_dir/index.html"
```

## Connecting either build to the Food API

With `window.FOOD_API_ORIGIN = ""` and no build-time URL overrides, proxy
`/foodkiosk/api/` to the Food service's `/api/` and `/foodkiosk/socket.io/`
to its `/socket.io/` with WebSocket upgrade support. Use dedicated Nginx
locations above the SPA fallback. Leave other applications' root routes
alone. Check `/foodkiosk/api/health` for JSON containing `"ok":true` and
`"service":"food-kiosk-api"`. The login form checks this before sending
credentials. An HTML response means the SPA fallback handled the request.

For the separate EC2 hosts, run the backend's `setup-private-api.sh` first.
From this repository root run the command it prints. It uses the backend
certificate fingerprint, checks the private HTTPS health response, and
installs the trusted certificate and Food locations under `/etc/nginx`.
It leaves your shared website configuration unchanged. Back up that file
outside `conf.d`. Add this line once inside the existing HTTPS server above
the Food static location, replacing any previous Food API proxy locations.

```nginx
include /etc/nginx/foodkiosk-api.inc;
```

Run `sudo nginx -t && sudo systemctl reload nginx` and check
`/foodkiosk/api/health`. To roll back, remove that include and repeat the
Nginx test and reload. Renew the backend certificate and update the trusted
copy before its expiration.

For a dedicated API domain, edit the published `food-config.js` and set
the HTTPS origin without a path. This uses that origin's `/api/` and
`/socket.io/`. The example hostname is a placeholder.

```js
window.FOOD_API_ORIGIN = "https://food-api.example.com";
```

Inside the existing website's HTTPS Nginx server block, set the root to
the same parent directory used above:

```nginx
location = /foodkiosk { return 308 /foodkiosk/$is_args$args; }
location ^~ /foodkiosk/assets/ {
    root /var/www;
    try_files $uri =404;
}
location ^~ /foodkiosk/updates/ {
    root /var/www;
    add_header Cache-Control "no-store";
    try_files $uri =404;
}
location ^~ /foodkiosk/ {
    root /var/www;
    index index.html;
    add_header Cache-Control "no-cache";
    try_files $uri $uri/ /foodkiosk/index.html;
}
```

Run `sudo nginx -t` before reloading changed Nginx configuration. Open
`/foodkiosk/` and refresh `/foodkiosk/admin` directly. Other screens
include `/foodkiosk/kds` and `/foodkiosk/display`.

For updates, run `git pull --ff-only` in this checkout, repeat the install
and build commands, then publish `client/dist/` as above. For local development
use `npm ci --include=dev` and `npm run dev`. The development URL defaults to
http://localhost:5173 and the local API to http://localhost:4000/api.


## Project management

Deploy the Food API through migration `202612160004_projects` before this UI.
Sign in at `/foodkiosk/admin`. The server determines the account role.

1. Create the client login in Clients. Set the welcome heading and description for the paired kiosk.
2. Assign a project to that client in Projects. In Kiosks choose Assign Kiosk, select the client and active project, and save the one-time device key privately.
3. Open Clients, click the restaurant name and select Products to edit the shared catalog. Client admins can manage the same prices and photos under Products.
4. Open Service to see the selected machine's status, request an update check or disable it. The bell opens active alerts.
5. Use Report or Analytics to apply client, machine and date filters. The financial year starts in April. Use the browser's Save as PDF option for PDF export.

Kiosk Updates queues checks of the Windows agent's existing release feed. See the backend README for signed release notices. The demo build retains real admin authentication and simulated customer checkout.
