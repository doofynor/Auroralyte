# Auroralyte

A Raspberry Pi 4/5 touchscreen audio endpoint: **Roon Bridge** with a Now Playing display for the **official 7" Pi screen**
(800×480), selectable level meters, themes, a clock/date screensaver and a DAC selector (USB or I2S).

This is a first working skeleton, not a finished product. See "Status" for what is and isn't verified.

## What's in the box

| Path | Purpose |
|---|---|
| `build.sh`, `config`, `stage-auroralyte/` | Builds a flashable `.img.xz` with Raspberry Pi's official **pi-gen** (Docker) |
| `app/` | Node.js server: touchscreen UI, Roon extension, settings, DAC switching, meter levels |
| `app/public/` | The kiosk UI (plain HTML/CSS/JS, fonts bundled, works offline) |
| `system/` | systemd units, sudoers rule, DAC boot-config script, Roon Bridge installer |
| `tools/meter-experiment.sh` | Run on your current Pi to test the meter tap before relying on it |
| `.github/workflows/build-image.yml` | Build the image in GitHub Actions (works from Windows) |
| `build-windows.ps1` | Build on a Windows PC through WSL2 + Docker Desktop |

## Build the image

You need a Linux machine (x86-64 or arm64) with Docker and git. It takes about 30 to 90 minutes.

```bash
./build.sh
# result: pi-gen/deploy/*.img.xz
```

Flash it with Raspberry Pi Imager ("Use custom"), or `xzcat image.img.xz | sudo dd of=/dev/sdX bs=4M status=progress`.
The script clones pi-gen branch `bookworm-arm64`. If that branch has moved, set `PIGEN_BRANCH=...` (Bookworm, 64-bit).

## Flash with Raspberry Pi Imager (Windows)

Raspberry Pi Imager flashes the build output directly: **Choose OS › Use custom › pick the `.img.xz`** (no unpacking needed), choose the SD card, Write.
Windows can't run the build natively, so pick one of these:

**A. GitHub Actions (no local setup).** Put this folder in a GitHub repository (private is fine; the image contains no Roon software), open **Actions › Build image › Run workflow**, and leave "release" ticked. After the build, download the `.img.xz` from the repository's **Releases** page. (The Artifacts download is a `.zip` wrapping the `.img.xz`: unzip it first.)

**B. Your own PC with WSL2.** Install WSL2 (`wsl --install -d Ubuntu`) and Docker Desktop with WSL integration, then run `powershell -ExecutionPolicy Bypass -File .\build-windows.ps1`. The image lands in your Downloads folder.

Imager tips:
- Don't change the username in Imager's "Edit settings". The services expect the user `auroralyte`; renaming it breaks the kiosk and sudo rules. Hostname, Wi-Fi and locale are safe to set. (Whether Imager's customisation applies to this custom image is untested.)
- Unpack the project tarball with `tar -xf auroralyte.tar.gz` in PowerShell, or 7-Zip. Keep Linux line endings; the included `.gitattributes` handles this for Git.
- balenaEtcher also accepts the `.img.xz`.

## First boot

1. Connect Ethernet (needed once: Roon Bridge is downloaded from Roon Labs on first boot, not bundled).
2. Wait a few minutes. The 7" screen shows "Waiting for Roon Core".
3. In Roon: **Settings › Extensions**, enable **Auroralyte Display**. Then **Settings › Audio**, find the Pi, enable its output.
4. Default login is `auroralyte` / `auroralyte` (SSH is on). **Change the password** with `passwd`.
5. Open `http://auroralyte.local:8080` from a phone or computer to use the same settings page, and to upload background pictures.

## Using it

- **Settings** (gear icon): source, Roon zone, DAC, fonts, accent/text/background colours, blurred album art or your own picture as background, meter style and placement, screensaver options (timeout, 24 h/12 h, seconds, date, language, brightness).
- **DAC selector**: choose *USB DAC* for your Canor amplifier or an I2S entry such as the ProtoDAC. Changing it edits a managed block in `/boot/firmware/config.txt` and asks for a restart. To add a HAT, add a line to `app/lib/dacs.json`.
- **Screensaver**: clock, weekday + day + month, optional current track. Touch to wake. Dims the official display's backlight.

## Level meters (experimental)

Meters need to read the audio stream. The plan is an ALSA loopback card. Whether Roon Bridge can play into it **while still reaching your DAC** is unverified, so test first on your current Pi:

```bash
tools/meter-experiment.sh setup     # then pick "Loopback" for this Pi in Roon's audio settings and play music
tools/meter-experiment.sh watch     # bars should move
tools/meter-experiment.sh teardown
```

Known limits: playing into the loopback and out to the DAC adds a hop (`alsaloop`), so it is not guaranteed bit-perfect. Meters are therefore off by default. If the test works, the next step is a proper tap (dsnoop/alsaloop service) built into the image.

Three original meter styles ship (analog needles, LED bars, LED columns). Volumio's PeppyMeter skins are not included; check their licences before reusing any assets. New styles are one function in `app/public/meters.js`.

## Status

**Checked in a sandbox:** all JavaScript parses; the server runs in demo mode (`npm run demo`); settings validation rejects bad values; API endpoints, uploads, fonts and WebSocket work; the UI scripts run against the server in a simulated browser without errors; shell scripts pass `bash -n`; Roon API packages install from GitHub.

**Not verified (needs your hardware):**
- The image build itself (pi-gen, package names, branch) and booting on a Pi 5.
- Cage + Chromium kiosk start-up under systemd, touch input, and how the UI actually looks on the 7" panel. I couldn't render it here, so expect visual tweaks.
- The Roon extension against a real Core (written from Roon's API; not run against one).
- The ProtoDAC overlay (`hifiberry-dac` is a guess; `rpi-dac` is the fallback) and every other I2S overlay in the list.
- Backlight dimming, and the Roon Bridge download URL (`RoonBridge_linuxarmv8.tar.bz2` from download.roonlabs.net, taken from Roon's Linux install docs).
- The meter tap (see above).

## Plex

**Plexamp headless is deprecated; Plex's replacement is Caldera Music (headless).** The source switcher already has a Plex slot, disabled for now. Wiring it up needs Caldera's official install method and a control/metadata interface, which I haven't confirmed. That is the next milestone, after Roon works on your Pi.

## Roadmap

1. Get image booting; fix whatever the first hardware run shows.
2. Meter tap that coexists with a direct DAC path.
3. Caldera Music source with Now Playing and controls.
4. More meter styles, DAC list entries verified on hardware, rotation/other display options.
