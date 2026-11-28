# Builds the image on Windows through WSL2 + Docker Desktop, then copies the .img.xz to your Downloads folder.
# One-time setup:
#   1. Install WSL2 with Ubuntu:        wsl --install -d Ubuntu     (reboot if asked)
#   2. Install Docker Desktop and turn on  Settings > Resources > WSL integration > Ubuntu
# Then, in PowerShell, from this folder:   powershell -ExecutionPolicy Bypass -File .\build-windows.ps1
$ErrorActionPreference = 'Stop'
$src = (wsl wslpath -a "$PSScriptRoot").Trim()
$out = (wsl wslpath -a "$env:USERPROFILE\Downloads").Trim()

Write-Host "Copying project into WSL (building on /mnt/c is slow and breaks file permissions)..."
wsl -e bash -lc "rm -rf ~/auroralyte && mkdir -p ~/auroralyte && cp -r '$src'/. ~/auroralyte/ && rm -rf ~/auroralyte/pi-gen ~/auroralyte/app/node_modules"
Write-Host "Fixing line endings..."
wsl -e bash -lc "cd ~/auroralyte && find . -type f ! -path './.git/*' \( -name '*.sh' -o -name '*.service' -o -name '*.rules' -o -name '*.json' -o -name '*.js' -o -name '00-packages' -o -name config -o -name EXPORT_IMAGE -o -name auroralyte-sudoers \) -exec sed -i 's/\r$//' {} + && chmod +x build.sh system/scripts/*.sh stage-auroralyte/prerun.sh stage-auroralyte/01-app/00-run.sh"
Write-Host "Building (30-90 minutes)..."
wsl -e bash -lc "cd ~/auroralyte && docker info >/dev/null 2>&1 || { echo 'Docker is not reachable from WSL. Start Docker Desktop and enable WSL integration.'; exit 1; }; ./build.sh"
Write-Host "Copying image to Downloads..."
wsl -e bash -lc "cp ~/auroralyte/pi-gen/deploy/*.img.xz '$out'/"
Write-Host "Done. Open Raspberry Pi Imager > Choose OS > Use custom, and pick the .img.xz in $env:USERPROFILE\Downloads"
