# Food Kiosk application releases

## First installation

Use the existing Food API, PostgreSQL database and web host. Deploy the backend
migration and frontend before installing the 1.2.3 pilot on a Mini PC.
For pilots up to 1.2.2, install RC1 once under the same Windows account. A
1.2.2 profile already contains the exit verifier. On older machines, close
the app while idle and reissue the same ID and passcode after 30 seconds
offline. Pair again. Never reuse another kiosk's device profile.

Wait for the Mini PC to report `1.2.3-rc.1` and its file digest. In
**Super Admin > Kiosk Updates**, choose `Food-Kiosk-rc2.foodrelease`,
select just one test kiosk, and publish. A matching offline device can
receive a pending offer later. A new installation must receive all intermediate
RCs in sequence. Each file is a signed snapshot of the approved application
files, capped at 512 KiB. Printing Kiosk files use a different product key.

Keep the printer ready, allow receipts to finish, and leave the welcome
screen idle. The client polls approximately every 30 seconds. Pause, resume
or cancel before Applying. Ready means downloaded and verified. Applying
starts only after the API authorizes the idle kiosk again. Installed requires
the new agent version, matching hash, heartbeat and a call from the kiosk UI.
On RC2, Ctrl + Shift + X shows how many passcode digits were entered.
Test one device before publishing the same file to additional devices.

### Reconnecting the same Mini PC

An existing paired profile normally starts automatically after an update.
Keep the same Windows user. If the setup window rejects a previously used
or expired code on RC1 or RC2, keep the existing kiosk in Super Admin.
Complete outstanding payments and receipts, close the old kiosk and wait
30 seconds. In Kiosks > Service > Reconnect Mini PC, enter the same ten
digits and choose Renew setup. This revokes the previous device key.
Use the same ID and digits in the setup window within 24 hours. If needed,
open Configure kiosk from Windows Start. The setup code works once.

Deploy the API with POST /api/devices/resume before publishing RC3.
An online kiosk on RC2 can receive Food-Kiosk-rc3.foodrelease. In RC3,
Configure kiosk checks the saved Windows profile against the active kiosk
ID and verifies the exit passcode locally. A deleted or unreadable profile,
revoked device or new Windows user requires Super Admin renewal. An
unpaired kiosk must be connected before it can receive a remote update.

The rc3 folder contains only the changed app files and their regression test.
For RC3, extract the signed RC2 as described below, then copy setup.cjs
and setup.js from release-tools/rc3 into the extracted directory before
signing. Keep the original desktop files intact to preserve the RC1 digest.
Run node --test release-tools/rc3/reconnect.test.cjs from windows-agent.
Start any future RC4 work by extracting the actual signed RC3 file.

### Recovery

The previous version stays on disk. If startup throws or fails to confirm
within 90 seconds, the launcher restores the previous version and restarts.
If the process or machine dies mid-trial, recovery runs at next launch.
The launcher, trust key, Electron, dependencies, drivers and Windows
executables require a separate installation. Payment credentials, kiosk ID,
encrypted profile and printer journal are outside application updates.

## Release workstation

The public verification key is pinned in `desktop/rc-protocol.cjs` and its
matching backend copy. The private key for this pilot is Windows DPAPI
protected for the issuing Windows user under
`%LOCALAPPDATA%\Aarya Innovtech\Food Kiosk Release\signer.dpapi`.
Keep a protected, recoverable backup of that Windows profile and signing
identity. A copy of the encrypted file alone on a different computer is
insufficient. Losing the key requires a new trusted baseline on each kiosk.
Do not run New-FoodSigner.ps1 again for this fleet. A new key belongs only
to a separately provisioned fleet with a new trust pin on both ends.
Never upload private signing material to Git, the API, the portal or a kiosk.

Run from `windows-agent` in the frontend repo, on the same release PC,
with Node 24. Start from the latest signed source to retain earlier changes.
Use a new working folder each time. Review and test all changes before signing.

```powershell
$previous = "$env:USERPROFILE\Desktop\Food-Kiosk-RC\Food-Kiosk-rc2.foodrelease"
node .\release-tools\Extract-FoodRC.cjs $previous .\release\rc3
# Edit only the approved files in .\release\rc3 and test this version.
.\release-tools\Build-FoodRC.ps1 -Previous $previous -Next .\release\rc3 -OutputFile .\release\Food-Kiosk-rc3.foodrelease -Notes "Describe the reviewed change"
```

If needed, create the parent `release` folder before extraction. For the
first RC2 only, the previous argument can be the exact RC1 source directory
extracted from the installer. For RC3 onward, provide the previous signed
file. The builder increments the RC number, signs the file, verifies it with
the pinned key and refuses overwrites. It does not deploy anything. Only
filenames in the protocol list are included. Keep each published file.
Reusing a version with different content is rejected by the API.

Run receiver regression tests with `TEST_RC_FILE` set to the RC2 path
and `node --test desktop/*.test.cjs`. The backend test suite takes the same
variable along with `TEST_DATABASE_URL` pointing at disposable PostgreSQL.

## RC4 connection update

Use the signed 1.2.3-rc.3 file as the previous release. Extract it into a
new directory and copy only `release-tools/rc4/main.cjs` over its `main.cjs`.
Keep the signed RC3 pairing and printer files. Run the tests below from
`windows-agent` with `TEST_RC_FILE` set to the signed RC2 file.

```powershell
node --test desktop/*.test.cjs release-tools/rc3/reconnect.test.cjs release-tools/rc4/connection.test.cjs
```

Sign with the existing builder using the signed RC3 file as -Previous and
the reviewed extracted folder as -Next. Roll out RC4 to one idle RC3 device
first. Verify the heartbeat, pairing and printer, then test reconnecting
after a short network interruption. New payments wait for a fresh check-in.
A direct UPI payment requires the matching server and web deployments.

## RC5 kiosk shortcuts

Extract the signed RC4 file into a clean folder. Copy only the two files
`operator.cjs` and `exit-guard.cjs` from `release-tools/rc5` over the extracted
versions. Preserve the RC4 network code and pairing files. Test from `windows-agent`
with `TEST_RC_FILE` pointing at the signed RC2 file.

```powershell
node --test desktop/*.test.cjs release-tools/rc3/reconnect.test.cjs release-tools/rc4/connection.test.cjs release-tools/rc5/lock.test.cjs
.\keyboard-filter\Filter.Tests.ps1
```

Sign the extracted folder with `Build-FoodRC.ps1` and the signed RC4 as
`-Previous`. Test one idle kiosk first. Confirm a valid operator exit with
the existing passcode before applying a Windows policy. This release
does not change Windows policy or require new server code.

See [Mini PC setup](../keyboard-filter/READ-ME.txt) for the separate local
administrator step. Microsoft [Keyboard Filter](https://learn.microsoft.com/en-us/windows/configuration/keyboard-filter/)
is for supported editions on dedicated devices. Its [predefined keys](https://learn.microsoft.com/en-us/windows/configuration/keyboard-filter/predefined-key-combinations)
cover Windows shortcuts. The [breakout and administrator settings](https://learn.microsoft.com/en-us/windows/configuration/keyboard-filter/wekf-settings)
apply across the device. Keep administrators exempt. A keyboard policy
cannot prevent shutdown, forced process termination or all touch gestures.

## RC6 single-touch input

Start with an extract of signed RC5. Copy only `release-tools/rc6/preload.cjs`
over the extracted preload. Do not replace the original desktop preload used
to calculate the RC1 baseline. The kiosk uses native click activation, with
no matching click ID or global timer. The browser cancels a scroll and the
preload filters multi-finger taps. Quantity and search accept rapid repeats.

From the frontend repository, run `npm run build` and
`node client/tests/kiosk-touch.e2e.cjs` with Playwright and the Windows
agent's Electron installed. The test uses a hidden window and local fixtures.
Set `TOUCH_PRELOAD` to the full extracted preload path to verify a candidate.
Then sign with `Build-FoodRC.ps1`, passing signed RC5 as `-Previous`.

Publish the website update for the larger menu and welcome touch targets.
In Super Admin > Kiosk Updates, select one paired RC5 kiosk and upload
`Food-Kiosk-rc6.foodrelease`. Let receipts finish and keep the kiosk idle at
welcome with the printer online. Check for Installed and version 1.2.3-rc.6.
Check the physical screen before publishing to other kiosks. Test a slow swipe,
one tap on a photo, quick repeats on quantity and search, and remove the test
item. The operator shortcut, printer settings and existing pairing are preserved.

## RC7 welcome screen and updating from a fresh RC1 install

Extract the signed RC6, replace only its preload with `rc7/preload.cjs`,
and sign with RC6 as the previous release. The new touch handler applies
only to welcome and idle media. It accepts small finger movement and consumes
the compatibility click before the language screen opens. Leave the installed
RC1 baseline and previous signed releases unchanged.

From the frontend checkout, package the original signed files using Node 24.
The input folder contains Food-Kiosk-rc2.foodrelease through Food-Kiosk-rc7.foodrelease.

```powershell
node windows-agent/release-tools/Pack-FoodRC.cjs $folder 7 "$folder/Food-Kiosk-Update-to-RC7.foodrelease"
$env:FOOD_SEQUENCE = "$folder/Food-Kiosk-Update-to-RC7.foodrelease"
npm run build
node client/tests/release-sequence.e2e.cjs
node client/tests/kiosk-touch.e2e.cjs
```

Deploy the updated frontend and open Super Admin > Kiosk Updates. Choose the
combined package, select one kiosk and confirm. Each step goes through the
existing publish, idle, claim, restart and confirmation checks. The package
is a container. Each release inside it has its own signature. The server and
agent continue to accept only the next signed build. A standalone RC7 file
is for RC6 only.

Keep the admin tab visible throughout. Progress refreshes every 30 seconds.
Pausing a pending step holds the sequence. Cancelling it or a reported failure
stops the sequence. Closing the tab or navigating away stops future submissions.
A release already offered can still install. Wait for its terminal status,
then reselect the same package to continue from the verified version.
