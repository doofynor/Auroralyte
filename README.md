<img width="950" height="490" alt="Player" src="https://github.com/user-attachments/assets/2bb46a4c-6d4d-4c9b-8f17-d6af86462d2b" />
<img width="943" height="488" alt="Screensaver" src="https://github.com/user-attachments/assets/e43c3ddd-5a69-41c7-b291-7e69bf932bf3" />
<img width="1909" height="1064" alt="Settings 1" src="https://github.com/user-attachments/assets/adfd537a-aa7c-499f-9323-3a3e3272e58f" />
<img width="1904" height="1064" alt="Settings2" src="https://github.com/user-attachments/assets/4e6a30de-ba5a-43e9-94d5-d9609b14720f" />
<img width="1908" height="1067" alt="Settings3" src="https://github.com/user-attachments/assets/d9c83fb7-8b78-49ab-8d0e-771d6cd50a33" />
<img width="1900" height="1063" alt="Settings4" src="https://github.com/user-attachments/assets/7cb31e12-8b99-4960-8f2a-1ffca765aac4" />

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

## Bit-perfect, DSD and the level meters

There are two ways to play, chosen in Roon by the player's output device:

| | Direct | Metered (tap) |
|---|---|---|
| Roon output | your DAC | **Loopback** |
| Path | Roon straight to the DAC (bit-perfect, DSD native or DoP) | Roon, loopback, patched `alsaloop`, DAC |
| Level meters | not possible | yes, left and right separately |
| Formats | whatever Roon and the DAC negotiate | PCM only, up to 192 kHz (the loopback card's limit); no DSD |

Nothing can measure a stream that goes straight to the DAC, so meters and the direct path exclude each other. The line under the source name on the screen shows the path ALSA is really using (for example `DIRECT · DSD512 native` or `METERED · 96 kHz · S32 · via tap`), so you can verify it. Set Roon to convert DSD to PCM for the Loopback output.

The tap is `alsaloop` from alsa-utils 1.2.8 plus a small patch (`system/tap/alsaloop-levels.patch`) that sends levels to the app over local UDP. It is built in the image by `system/scripts/build-tap.sh`.

## Updating a running Pi without re-flashing

```bash
scp auroralyte.tar.gz auroralyte@auroralyte.local:~/
ssh auroralyte@auroralyte.local
tar -xzf auroralyte.tar.gz && sudo bash auroralyte/tools/update-pi.sh
```

## Boot screen, static IP, restart

- **Boot splash:** your logo is shown while the Pi boots (a Plymouth theme in `system/splash/`, installed by `system/scripts/setup-splash.sh`), then again by the interface until the first data arrives. The firmware rainbow splash and boot text are hidden through `config.txt` and `cmdline.txt`; the original `cmdline.txt` is saved as `cmdline.txt.auroralyte-backup`. To change the picture, replace `system/splash/logo.png` and `app/public/logo.png`.
- **Static IP:** Settings > Network > IP address. Choose the connection (cable or Wi-Fi), Automatic or Static, then address, prefix, gateway and DNS. The gateway must be inside the same network. After applying, press **Keep** within 90 seconds or the Pi returns to automatic, so a typo can't lock you out. Keep can be pressed on the touchscreen or on the page at the new address.
- **Restart / Shut down:** Settings > System. Both need a second tap to confirm.

## Appliance hardening

What makes it behave like a dedicated device (`system/scripts/harden.sh`, applied to the image and by `tools/update-pi.sh`):

- **Self-healing.** Every service restarts forever (no "too many restarts" give-up). The app reports to the systemd watchdog every 10 s only after answering its own HTTP check, so a hung app is killed and restarted. The touchscreen page sends a heartbeat; if the browser freezes, the app restarts it (never more than 5 times an hour).
- **Locked down.** No virtual-terminal switching, no spare text consoles, Chromium locked down by policy (no developer tools, no extensions, no sign-in, no password manager, no printing). The web API refuses cross-site writes, is rate-limited and sends safe headers. SSH can be switched off and the password changed from Settings > System.
- **Gentle on the SD card.** Settings are written crash-safely (fsync, backup copy, automatic recovery from a damaged file), logs are capped at 40 MB, swap is off, and a file-system check repairs itself at boot.
- **Steady audio.** USB autosuspend off, Wi-Fi power saving off, onboard analogue audio off, Roon Bridge at raised priority, and the screen redraws at only 4 Hz unless the meters are running.

Deliberately **not** enabled, because they change how the Pi boots or raise its power draw and have not been proven on real hardware: a hardware watchdog, reboot-on-kernel-error, and a fixed (maximum) CPU speed. A read-only root file system is also still to do: it needs a separate writable data partition.

## AirPlay 2

Built from source into the image (Shairport Sync 5.6.3 with `--with-airplay-2`, plus NQPTP for timing), so the Pi shows up as **Auroralyte** on iPhones and Macs. Apps such as Qobuz, Apple Music and Spotify can send to it. Settings > Source > AirPlay 2 chooses the DAC and whether the phone's volume slider is honoured (default: ignored, the music is sent unchanged to your amplifier). AirPlay is limited to 16-bit / 44.1 kHz. Shairport Sync needs the DAC to itself, so Roon Bridge steps aside when an AirPlay session starts and returns when it ends. While AirPlay plays the screen shows the track and cover art; control it from the sending device. If AirPlay 2 fails to build, the image is still produced without it.

## Qobuz

Roon plays Qobuz natively, so with Roon as the source Qobuz already works through Auroralyte, with the cover art on screen. The Qobuz app can also AirPlay to it (see above). **Qobuz Connect** is licensed by Qobuz to partner manufacturers and is not available for a home-built player.

## First-time setup screen

While Roon is not connected, the screen shows the Pi's IP address, a QR code for the settings page, and the three steps to pair with Roon (open the web page, enable the **Auroralyte Display** extension, enable the audio output). Settings > System > About shows the address and version at any time.

## Recovery: the Pi will not boot after an update

The boot partition is readable on Windows. Put the SD card in a PC and open the drive called `bootfs`:

1. Copy `cmdline.txt.auroralyte-backup` over `cmdline.txt` (this restores the original kernel command line and makes boot messages visible again).
2. Add ` systemd.mask=systemd-sysctl.service` to the end of the single line in `cmdline.txt` (a space, then the text, all on the same line). This switches off the extra system settings for one boot.
3. In `config.txt`, delete any lines that mention `watchdog`, `disable_splash` or `Auroralyte`, and put a `#` in front of `auto_initramfs=1` if it is there.
4. Put the card back in the Pi. Once it boots, run the update again (`tools/update-pi.sh`), then remove the extra text from step 2:
   `sudo sed -i 's/ systemd.mask=systemd-sysctl.service//' /boot/firmware/cmdline.txt`

If it still stops, reflash the card, and note the last lines shown on the screen.

## Booting from an NVMe SSD (Raspberry Pi 5)

An NVMe drive is far more durable than an SD card. You need an M.2 board for the Pi 5 (the official **M.2 HAT+** takes 2230/2242 drives; many third-party boards also take 2280), and the official 27 W power supply.

1. **Boot from a working SD card** and copy `tools/enable-nvme-boot.sh` and `tools/flash-nvme.sh` to the Pi.
2. **Run `sudo bash enable-nvme-boot.sh`** (add `--third-party-hat` if the board is not the official HAT+), then `sudo reboot`. This updates the bootloader and sets the boot order to **NVMe, then SD card, then USB**. The SD card stays second, so a Pi with an empty or failed NVMe still boots from the card. Gen 3 speed is deliberately left off: it is not certified for the Pi 5 and can be unstable.
3. **Power off, fit the NVMe drive, power on from the SD card**, and check that `lsblk` lists `nvme0n1`. If it does not, use `--third-party-hat` in step 2.
4. **Put Auroralyte on the drive**, either way:
   - **Fresh install (clean):** `sudo bash flash-nvme.sh /path/to/auroralyte-xxxx.img.xz`. It checks the archive, refuses to write to the drive you are running from, and asks you to type ERASE first. Alternatively put the NVMe in a USB enclosure on your PC and write it with Raspberry Pi Imager. A fresh install means setting up again (enable the Roon extension, Wi-Fi, DAC).
   - **Keep everything you have set up:** clone the running SD card: `git clone https://github.com/geerlingguy/rpi-clone.git && cd rpi-clone && sudo cp rpi-clone rpi-clone-setup /usr/local/sbin && sudo rpi-clone nvme0n1`.
5. **Shut down, and power on.** It boots from the NVMe. You can leave the SD card in as a spare, or remove it.

A USB SSD works the same way, without the PCIe steps: the boot order above already includes USB.

## Which outputs Roon sees

- **Your DAC** (the direct, bit-perfect path).
- **HDMI audio is switched off** (`noaudio` is added to the `vc4-kms-v3d` line in `config.txt`; the original is saved as `config.txt.auroralyte-backup`). The touchscreen is DSI, so nothing is lost. To get HDMI audio back, delete `,noaudio` from that line.
- **The meter loopback appears only while the meters are on.** Switching the meters on loads it and starts the tap; switching them off removes it again (if Roon is still playing into it the card disappears after the next restart, so set the player back to your DAC in Roon first). The Linux loopback driver always has two ends, and Roon lists both; use the first one (it ends in 0,0).

## Screensaver clock and weather

The clock can be **large digits** or a **dot-matrix** LED panel (round or square dots, with the clock colour and size settings, 12 or 24 hour, optional seconds, blinking colon). Weather icons are animated (rotating sun rays, falling rain and snow, flashing lightning, drifting clouds and fog, twinkling stars, and a gentle float). The touchscreen always plays the animations; "Animate the weather icons" in Settings > Weather switches them off.

## Streaming services beyond Roon and AirPlay

**StreamSDK Lite** (StreamUnlimited) is a commercial streaming package delivered as a Linux container for device manufacturers, and StreamUnlimited is one of the partner brands Qobuz lists for Qobuz Connect. It needs a licence agreement and its own documentation, neither of which is public, so it is not included. If you obtain it, it would be added as another source next to Roon and AirPlay (own service, the DAC chosen in Settings, now-playing on the screen).

## Over-the-air updates

Settings > System > Software update checks your GitHub releases (default `doofynor/HiFiStreamer`, changeable) for a newer `auroralyte-update-X.Y.Z.tar.gz`, once a day and on demand. A dot appears on the gear when one is available. **Install update** downloads it, checks its SHA-256 checksum, backs up the running version, applies it, and waits for the new app to answer with the new version. If it does not, the backup is restored automatically. The result is shown under "Last update".

- The Build image workflow publishes the update bundle and its checksum next to the image. **To publish an update, raise `version` in `app/package.json`** before running the workflow: the Pi only offers versions higher than the one installed.
- A private repository needs a read-only GitHub access token (fine-grained, Contents: read), entered under Software update. It is stored readable only by root and the app.
- An over-the-air update never changes the boot files, never installs packages and never compiles. Changes to AirPlay or the meter tap need a freshly built image (or `tools/update-pi.sh` on the Pi, which compiles only what changed and refuses while the Pi reports under-voltage).
- Trust model: the Pi runs what your repository's release contains, protected by HTTPS and the checksum. Keep your GitHub account secure.

## Themes

Settings > Look > Theme: **Auroralyte (logo)** (the default for new installs), Aurora teal, Aurora violet, Aurora pink, Midnight, and Amber (classic). The colours are sampled from the logo. A second accent colour fades through the play button, progress bar and screensaver clock. Changing any colour by hand switches the theme to Custom.

## Boot logo

The image shows the Auroralyte logo while it starts, hiding the Linux boot text, and keeps it on screen until the interface appears. Settings > System > Boot logo turns it off and on (it takes effect at the next start). It is a boot-level change: if the Pi ever fails to start, edit `cmdline.txt` on the SD card or SSD from a PC and delete `quiet splash plymouth.ignore-serial-consoles logo.nologo vt.global_cursor_default=0` to see the normal start-up messages.

## If the Pi reports input/output errors

Messages such as "Input/output error" while reading system files mean the storage failed under load, which is a card, power or connection problem and not a software bug. Use the official power supply (27 W for the Pi 5); after a restart `vcgencmd get_throttled` should say `throttled=0x0`. Do not run big builds on an SD card: build images on a PC instead. Prefer an NVMe or SSD (see "Booting from an NVMe SSD"), and reflash the card if it has shown errors.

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
