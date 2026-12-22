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
