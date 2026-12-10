# Builds the Auroralyte image on Windows through WSL2 + Docker Desktop and copies the .img.xz to Downloads.
# One-time setup:
#   1. Install WSL2 with Ubuntu:  wsl --install -d Ubuntu   (reboot if asked, then finish the Ubuntu first-run setup)
#   2. Install Docker Desktop, then Settings > Resources > WSL integration > turn on Ubuntu
# Run from PowerShell in this folder:   powershell -ExecutionPolicy Bypass -File .\build-windows.ps1
param([string]$Distro = '')
$ErrorActionPreference = 'Stop'

function ConvertTo-WslPath([string]$p) {
  $p = (Resolve-Path -LiteralPath $p).Path
  if ($p -notmatch '^([A-Za-z]):\\(.*)$') { throw "Unsupported path: $p" }
  '/mnt/' + $Matches[1].ToLower() + '/' + ($Matches[2] -replace '\\', '/')
}

# The script that runs inside WSL (kept here so this file is all you need)
$linuxScript = @'
#!/bin/bash
set -euo pipefail
SRC="${1:?project path}"; OUT="${2:?output path}"

echo "==> Copying project into the WSL filesystem (building on /mnt/c is slow and breaks permissions)"
rm -rf ~/auroralyte && mkdir -p ~/auroralyte
cp -r "$SRC"/. ~/auroralyte/
cd ~/auroralyte
rm -rf pi-gen app/node_modules .git .wsl-build.sh

echo "==> Fixing line endings and permissions"
find . -type f \( -name '*.sh' -o -name '*.service' -o -name '*.rules' -o -name '*.json' -o -name '*.js' -o -name '*.css' -o -name '*.html' -o -name '00-packages' -o -name config -o -name EXPORT_IMAGE -o -name 'auroralyte-sudoers' \) -exec sed -i 's/\r$//' {} +
chmod +x build.sh tools/*.sh system/scripts/*.sh stage-auroralyte/prerun.sh stage-auroralyte/01-app/00-run.sh

echo "==> Installing build tools in WSL (asks for your Ubuntu password once)"
sudo apt-get update
if ! command -v qemu-aarch64-static >/dev/null 2>&1; then
  # Older Ubuntu: qemu-user-static. Newer Ubuntu (26.04+): merged into qemu-user + qemu-user-binfmt.
  sudo apt-get install -y qemu-user-static || sudo apt-get install -y qemu-user qemu-user-binfmt
fi
sudo apt-get install -y binfmt-support || true
if ! command -v qemu-aarch64-static >/dev/null 2>&1 && command -v qemu-aarch64 >/dev/null 2>&1; then
  sudo ln -sf "$(command -v qemu-aarch64)" /usr/local/bin/qemu-aarch64-static
fi
for pkg in coreutils quilt parted debootstrap zerofree zip dosfstools libarchive-tools libcap2-bin grep rsync xz-utils file git curl bc gpg pigz xxd arch-test bmap-tools; do
  sudo apt-get install -y "$pkg" >/dev/null 2>&1 || echo "(optional: could not install $pkg)"
done
command -v qemu-aarch64-static || { echo "qemu-aarch64-static is still missing. Try an older Ubuntu: wsl --install -d Ubuntu-24.04, then rerun with -Distro Ubuntu-24.04"; exit 1; }

echo "==> Checking Docker"
if ! docker info >/tmp/dockerinfo.txt 2>&1; then
  echo "Docker is not reachable from this WSL distro ($WSL_DISTRO_NAME). Docker said:"
  head -5 /tmp/dockerinfo.txt
  echo "Fix: start Docker Desktop, then Settings > Resources > WSL integration > turn on $WSL_DISTRO_NAME > Apply & restart."
  exit 1
fi

echo "==> Removing leftovers from earlier failed builds"
docker rm -v -f pigen_work >/dev/null 2>&1 || true

echo "==> Checking free disk space (a build needs about 25 GB)"
WSL_FREE=$(df -Pk "$HOME" | awk 'NR==2{printf "%d", $4/1048576}')
echo "    free in WSL: ${WSL_FREE} GB"
DOCKER_FREE=$(docker run --rm debian:bookworm-slim df -Pk / 2>/dev/null | awk 'NR==2{printf "%d", $4/1048576}' || true)
echo "    free for Docker: ${DOCKER_FREE:-unknown} GB"
if [ -n "${DOCKER_FREE:-}" ] && [ "$DOCKER_FREE" -lt 25 ]; then
  echo "Not enough disk space for Docker. Free up space on C: (or move Docker's disk: Docker Desktop > Settings > Resources > Advanced > Disk image location), then run again."
  echo "To reclaim Docker space now:  docker system prune -a"
  exit 1
fi

echo "==> Building (30-90 minutes)"
bash ./build.sh

mkdir -p "$OUT"
cp pi-gen/deploy/*.img.xz "$OUT"/
echo "==> Done. Image copied to $OUT"
# end
'@

if (-not (Get-Command wsl -ErrorAction SilentlyContinue)) { throw 'WSL is not installed. Run: wsl --install -d Ubuntu' }

# Pick the Linux distro explicitly (the default one can be Docker Desktop's internal "docker-desktop")
if (-not $Distro) {
  $all = @(wsl -l -q | ForEach-Object { ($_ -replace "`0", '').Trim() } | Where-Object { $_ -and $_ -notmatch '^docker-desktop' })
  if ($all.Count -eq 0) { throw 'No Ubuntu distro found. Run: wsl --install -d Ubuntu' }
  $Distro = @($all | Where-Object { $_ -match '^Ubuntu' } | Select-Object -First 1)[0]
  if (-not $Distro) { $Distro = $all[0] }
}
Write-Host "WSL distro: $Distro"

$downloads = Join-Path $env:USERPROFILE 'Downloads'
New-Item -ItemType Directory -Force -Path $downloads | Out-Null
$src = ConvertTo-WslPath $PSScriptRoot
$out = ConvertTo-WslPath $downloads

# Write the helper next to this script with Linux (LF) line endings
$tmp = Join-Path $PSScriptRoot '.wsl-build.sh'
[System.IO.File]::WriteAllText($tmp, ($linuxScript -replace "`r`n", "`n"), (New-Object System.Text.UTF8Encoding $false))
try {
  Write-Host "Project: $src"
  Write-Host "Output:  $out"
  wsl -d $Distro -e bash (ConvertTo-WslPath $tmp) $src $out
  if ($LASTEXITCODE -ne 0) { throw "Build failed (exit code $LASTEXITCODE). See the messages above." }
}
finally { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }

Write-Host ""
Write-Host "Done. In Raspberry Pi Imager choose: Choose OS > Use custom > the .img.xz in $downloads"
