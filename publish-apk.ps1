# publish-apk.ps1 - Publie l'APK ComeBuy sur GitHub Releases
# Usage : .\publish-apk.ps1
#         .\publish-apk.ps1 -Notes "Correction paiement Orange Money"
#         .\publish-apk.ps1 -Build   # re-synchronise mobile/ -> C:\comebuy et rebuild l'APK avant publication
param(
    [string]$Notes = "",
    [switch]$Build
)

$APK_SRC  = "C:\comebuy\build\app\outputs\flutter-apk\app-release.apk"
$MOBILE   = Join-Path $PSScriptRoot "mobile"
$BUILDDIR = "C:\comebuy"
$PUBSPEC  = Join-Path $PSScriptRoot "mobile\pubspec.yaml"
$REPO     = "Steveghost237/plateforme-marche-publique"

# C:\comebuy est une copie de travail de mobile\ (le build echoue si le chemin
# contient des accents — le dossier repo "marché publique" casse l'AOT).
# On re-synchronise toujours les sources avant de publier/builder.
if (Test-Path $MOBILE) {
    Write-Host "Synchronisation mobile\ -> $BUILDDIR ..." -ForegroundColor Yellow
    robocopy $MOBILE $BUILDDIR /E /XD .dart_tool build .idea .git /XF *.log /NFL /NDL /NJH /NJS /NP | Out-Null
    Write-Host "  OK - sources synchronisees" -ForegroundColor Green
}

if ($Build) {
    Write-Host "Build de l'APK release (flutter build apk --release)..." -ForegroundColor Yellow
    Push-Location $BUILDDIR
    & "C:\flutter\bin\flutter.bat" pub get
    & "C:\flutter\bin\flutter.bat" build apk --release
    $buildOk = ($LASTEXITCODE -eq 0)
    Pop-Location
    if (-not $buildOk) {
        Write-Host "ERREUR: le build Flutter a echoue." -ForegroundColor Red
        exit 1
    }
}

# Verifications
if (-not (Test-Path $APK_SRC)) {
    Write-Host "ERREUR: APK introuvable : $APK_SRC" -ForegroundColor Red
    Write-Host "Lance d'abord depuis C:\comebuy : flutter build apk --release" -ForegroundColor Yellow
    exit 1
}

if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
    Write-Host "ERREUR: GitHub CLI (gh) non installe." -ForegroundColor Red
    exit 1
}

# Verifier que gh est authentifie (evite de bloquer sur git credential fill)
gh auth status 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "Authentification requise. Connexion a GitHub..." -ForegroundColor Yellow
    gh auth login -h github.com -p https --web
    if ($LASTEXITCODE -ne 0) {
        Write-Host "ERREUR: Authentification echouee." -ForegroundColor Red
        exit 1
    }
}

# Lire la version depuis pubspec.yaml
$versionLine = Get-Content $PUBSPEC | Where-Object { $_ -match "^version:" } | Select-Object -First 1
$version = "1.0.0+1"
if ($versionLine -match "version:\s*(.+)") {
    $version = $Matches[1].Trim()
}

$APK_SIZE_MB = [math]::Round((Get-Item $APK_SRC).Length / 1MB, 1)
$releaseDate = Get-Date -Format "dd/MM/yyyy HH:mm"

Write-Host ""
Write-Host "== Publication APK ComeBuy ==" -ForegroundColor Cyan
Write-Host "  Version : $version"
Write-Host "  APK     : $APK_SIZE_MB MB"
Write-Host "  Repo    : $REPO"
Write-Host ""

# Construire les notes de release
$installSteps = @"
## ComeBuy $version

Publie le $releaseDate

### Installation Android
1. Telechargez **app-release.apk** ci-dessous
2. Sur Android : Parametres > Securite > Sources inconnues (activer)
3. Ouvrez le fichier APK telecharge pour installer
"@

if ($Notes -ne "") {
    $installSteps = "## ComeBuy $version`n`nPublie le $releaseDate`n`n### Changements`n$Notes`n`n### Installation Android`n1. Telechargez **app-release.apk** ci-dessous`n2. Activez Sources inconnues sur Android`n3. Ouvrez le fichier APK pour installer"
}

# Mettre a jour la release "latest" (creation si absente, sinon remplacement de l'asset)
Write-Host "Publication de l'APK sur la release latest..." -ForegroundColor Yellow
gh release view latest --repo $REPO 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
    $apkArg = $APK_SRC + "#app-release.apk"
    gh release create latest $apkArg --repo $REPO --title "ComeBuy $version" --notes $installSteps --latest
} else {
    gh release upload latest $APK_SRC --repo $REPO --clobber
    gh release edit latest --repo $REPO --title "ComeBuy $version" --notes $installSteps | Out-Null
}

if ($LASTEXITCODE -ne 0) {
    Write-Host "ERREUR lors de la publication de la release." -ForegroundColor Red
    exit 1
}

$dlUrl = "https://github.com/$REPO/releases/latest/download/app-release.apk"
Write-Host ""
Write-Host "== APK publie avec succes ! ==" -ForegroundColor Green
Write-Host ""
Write-Host "Lien de telechargement direct :" -ForegroundColor Cyan
Write-Host "  $dlUrl" -ForegroundColor White
Write-Host ""
Write-Host "Page Releases :" -ForegroundColor Cyan
Write-Host "  https://github.com/$REPO/releases/latest" -ForegroundColor White
Write-Host ""
