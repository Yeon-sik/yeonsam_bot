param(
    [string]$Python = "python",
    [switch]$SkipInstall
)

$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$envDir = Join-Path $root ".tmp\exe-build"
$builder = Join-Path $envDir "Scripts\python.exe"
$output = Join-Path $root ".tmp\exe-dist"
$work = Join-Path $root ".tmp\pyinstaller"
$exe = Join-Path $output "YeonsamBot.exe"

if (-not (Test-Path -LiteralPath $builder)) {
    & $Python -m venv $envDir
    if ($LASTEXITCODE -ne 0) { throw "Could not create the packaging environment." }
}
if (-not $SkipInstall) {
    & $builder -m pip install --disable-pip-version-check "pyinstaller==6.22.3" -r (Join-Path $root "requirements.txt")
    if ($LASTEXITCODE -ne 0) { throw "Could not install build dependencies." }
}

# discord.py imports extensions by name. Include each module, but never package
# bot/config wholesale: it can hold a real guild database or credentials.
$extensions = Get-ChildItem -LiteralPath "$root\bot\cogs" -Filter "*.py" -File |
    ForEach-Object { "--hidden-import=cogs.$($_.BaseName)" }
# Bundle each game's shared JSON and original images, excluding web previews.
$games = Get-ChildItem -LiteralPath "$root\docs\games" -Directory |
    Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName ($_.Name + ".json")) -PathType Leaf } |
    ForEach-Object { "--add-data=$($_.FullName):docs/games/$($_.Name)" }
if (-not $games) { throw "No game guide directories found." }
& $builder -m PyInstaller --noconfirm --onefile --name YeonsamBot --log-level WARN `
    --distpath $output --workpath $work --specpath $work --paths "$root\bot" `
    --icon "$root\docs\assets\yeonsam.ico" `
    --add-data "$root\docs\assets\yeonsam-avatar.png:." `
    --add-data "$root\scripts\admin_panel.html:." `
    --add-data "$root\bot\config\patch_sources.json:config" `
    --collect-data steam_discord_patch_alerts @games @extensions "$root\scripts\local_launcher.py"
if ($LASTEXITCODE -ne 0) { throw "PyInstaller failed." }

& $exe --self-test
if ($LASTEXITCODE -ne 0) { throw "Packaged bot self-test failed." }
Copy-Item -LiteralPath $exe -Destination "$root\YeonsamBot.exe" -Force
Write-Host "Ready: $root\YeonsamBot.exe"
