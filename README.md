# Food Kiosk frontend

The same React and Vite build serves the kiosk, kitchen and token displays, Admin and Super Admin.
The hosted demo and paired kiosk builds both use `/foodkiosk/`. The API deploys from the sibling
`Smartbuddy1/foodkiosk_backend` repository. This repo includes the shared
TypeScript package used by this frontend version.

## Browser demo at /foodkiosk/

Deploy the matching Food API with its photo and session migrations first.
Open the client account's **Products** page to manage categories, upload
photos, change prices and set availability. In a browser, **Preview kiosk**
opens the restaurant's published menu with simulated checkout in both builds.
The regular build serves a sample menu and simulated checkout in a browser
at /foodkiosk/ without requiring a Windows agent. A Windows kiosk on the
same URL ignores preview links, uses its assigned restaurant and blocks
ordering when its agent is offline. Use the regular build for this setup.

Select **मराठी** after **Tap to Order** for Marathi controls, search,
order review, UPI instructions and the on-screen token. The on-screen
keyboard also switches to English. Category, product, size and add-on names
always match the catalog. Only sample descriptions and allergen details
are translated within the catalog. **Back** on the language screen returns
to the welcome screen and clears the language selection. Kiosk checkout
goes directly from order review to payment without asking for a coupon.

Dashboard charts use the last seven Indian calendar days and the latest
device check-in. Analytics groups paid orders by day or month through
the current day. Run `node --test client/tests/*.test.mjs` with Node 24
for kiosk mode, chart and translation checks.

For a dedicated demo site, use the demo build below.
It simulates browser checkout and blocks installed kiosks. Admin and Super Admin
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

## Shared browser demo and paired kiosk deployment on the frontend EC2

Use the regular build below for Windows devices. The paired agent requests a
payment session from the Food API and waits for server-confirmed capture.
Enable and verify `direct_qr` on the API host before publishing this site.
The customer scans the fixed-amount image in a UPI app. The kiosk collects
no phone number or email. Dine-in and takeaway both use final menu prices,
including chosen variants and add-ons. Refresh the website on each idle kiosk.

The same URL in an ordinary browser uses sample items and simulated payments.
Keep Razorpay credentials on the backend EC2.
Follow the [backend activation guide](https://github.com/Smartbuddy1/foodkiosk_backend/blob/main/deploy/backend/RAZORPAY.md)
for the webhook and supervised scan before accepting payments.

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

Deploy the Food API through migration `202612210001_kiosk_profiles` before this UI.
Sign in at `/foodkiosk/admin`. The server determines the account role.

1. Create the client login in Clients. Set the welcome heading and description for the paired kiosk.
2. Assign a project to that client in Projects. In Kiosks choose Assign Kiosk, select the client and active project, then enter the name, a unique Kiosk ID and your own 10-digit Kiosk Passcode. The passcode is masked and cannot be displayed again.
3. Open Clients, click the restaurant name and select Products to edit the shared catalog. Client admins can manage the same prices and photos under Products.
4. Open Service to see the selected machine's status, request an update check or disable it.
5. Use Report or Analytics to apply client, machine and date filters. The financial year starts in April. Use the browser's Save as PDF option for PDF export.

## Food Kiosk 1.2.3-rc.1

Deploy the matching API first. Install Food Kiosk Pilot 1.2.3 under the
operating Windows account. The only fields on a new installation are
**Kiosk ID** and **Kiosk Passcode**. Choose **Connect kiosk** to pair.
The agent checks the existing Food website and API proxy, encrypts the
device profile and starts automatically at Windows sign-in.

Staff press **Ctrl + Shift + X**, enter the same 10 digits and choose
**Unlock & exit**. Pairing is still single-use on the server. A salted
verifier in the encrypted Windows profile allows local exit offline.
Resetting credentials on the server revokes the device key. The local
exit code changes when the device pairs again. On RC5 the kiosk protects
its own window and staff keypad. For Windows keys and Ctrl + Alt + Delete,
see [the separate Windows setup](windows-agent/keyboard-filter/READ-ME.txt).
The setup checks the edition and needs administrator access to change rules
for all standard users on a dedicated Mini PC. Home and Pro lack Keyboard Filter.

The Windows driver must be installed for printing. A unique receipt queue
is selected automatically. Set the intended thermal printer as the Windows
default for ambiguous or unrecognized queues. Verify a Windows test print.
Pairing works while a printer is unavailable. Payments require a ready printer.

To replace an exposed key or lost passcode, use **Kiosks > Service > Set ID
and passcode**. Saving disconnects the previous device immediately and
preserves order history. Open Configure kiosk from Windows Start to pair again.


- Super Admin can edit the client logo, heading and description in Clients.
  A client admin can also use Kiosks > Shop branding & inactivity.
  The existing welcome icon and heading show the logo and heading, with the
  shop name used when the heading is blank. Customer pages keep the existing layout.
- Set a 30 to 600 second timeout for unattended shopping. A session resets
  automatically while payment and the 15-second receipt keep independent timers.
  The optional screensaver is off by default. Select up to ten public slides
  or a direct HTTPS video and choose a 15 to 600 second welcome delay.
- In Kiosks > Edit kiosk, set the name, branch, and all or selected products.
  Products manages shared prices, photos and stock. Only the selected items
  show on that device. An empty selection hides all products. Use Preview saved
  kiosk for a simulated browser session. Super Admin controls the ID and project.
- When upgrading from before 1.2.2, finish pending payments and print all
  tickets, close the old kiosk and install under the same Windows account.
  Older profiles and key-only installations need one new pairing for local
  exit. After 30 seconds offline, reissue the same ID and passcode in Service
  and enter them in the new app. Pairing expires after one use or 24 hours.
- The Windows agent source is in windows-agent. On the Windows build machine,
  run npm ci --include=dev there, then node --test desktop/*.test.cjs.
  The pilot build script takes -MakeNSIS with the path to makensis.exe.
  The unsigned pilot and signed production build use separate app identities.

To package a completed Windows pilot for an operator, run this from
`windows-agent` in PowerShell. Choose an empty output location.

```powershell
.\mini-pc\New-MiniPCkit.ps1 -PilotDirectory .\release\pilot -Destination ([Environment]::GetFolderPath('Desktop'))
```

Copy the entire Mini PC ZIP and extract it under the kiosk operator's
Windows account. Open `SETUP.bat` and choose 1. The menu checks the original
installer's SHA-256 and looks for recent Windows Code Integrity blocks.
`VERIFY-SETUP.bat` performs only those checks. A checksum verifies the copy,
not the publisher. If Windows blocks the unsigned pilot, leave protection
on and use a trusted signed release. The operator enters the Kiosk ID and
passcode in the app after setup. No credentials go into the ZIP.

On a Windows pilot, **Kiosks > Service > Check website update** requests a
refresh of the deployed web app. The kiosk checks for requests every 30
seconds on the welcome screen and looks for a new web build every five
minutes while idle. An active checkout stays open.

In **Super Admin > Kiosk Updates**, choose a signed application
`.foodrelease` and select matching RC kiosks. The 1.2.3 pilot includes the
RC1 receiver. Earlier pilots need the new installer once. Read the
[release guide](windows-agent/release-tools/README.md) for building the
next RC, testing one device first, pause and startup recovery.
Windows executable updates use the separate signed Windows channel.
The demo build retains real admin authentication and simulated customer checkout.
