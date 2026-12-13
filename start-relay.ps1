$ErrorActionPreference = 'Stop'

$root = $PSScriptRoot
$stateDir = Join-Path $env:LOCALAPPDATA 'LunaAndgel'
$dataDir = Join-Path $stateDir 'data'
$firebaseFile = Join-Path $stateDir 'firebase-service-account.json'
$node = Get-Command node -ErrorAction Stop
$nodeMajor = [int]((& $node.Source -p "process.versions.node.split('.')[0]").Trim())
if ($nodeMajor -lt 22) {
  throw 'Node.js 22 ou plus recent est necessaire. Installe-le depuis https://nodejs.org/'
}

New-Item -ItemType Directory -Force -Path $stateDir, $dataDir | Out-Null
$obsoletePairingFile = Join-Path $stateDir 'pairing-code'
if (Test-Path -LiteralPath $obsoletePairingFile) {
  Remove-Item -LiteralPath $obsoletePairingFile -Force
}

if (-not (Test-Path (Join-Path $root 'node_modules\ws\package.json'))) {
  $npm = Get-Command npm -ErrorAction Stop
  Push-Location $root
  try {
    & $npm.Source install --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'Installation des dependances impossible.' }
  } finally {
    Pop-Location
  }
}

$tailscale = Get-Command tailscale -ErrorAction SilentlyContinue
if (-not $tailscale) {
  $tailscalePath = 'C:\Program Files\Tailscale\tailscale.exe'
  if (Test-Path $tailscalePath) { $tailscale = Get-Item $tailscalePath }
}
if (-not $tailscale) { throw 'Tailscale est requis pour publier le relais en HTTPS prive.' }
$tailscaleExecutable = $tailscale.Source
if (-not $tailscaleExecutable) { $tailscaleExecutable = $tailscale.FullName }
$tailnet = (& $tailscaleExecutable status --json | ConvertFrom-Json)
if ($tailnet.BackendState -ne 'Running' -or -not $tailnet.Self.DNSName) {
  throw 'Connecte ce PC a Tailscale avant de lancer le relais.'
}
$serve = (& $tailscaleExecutable serve status --json | ConvertFrom-Json)
$listener = $serve.Web.PSObject.Properties | Where-Object { $_.Name.EndsWith(':10444') } | Select-Object -First 1
$relayTarget = 'http://127.0.0.1:3001'
if ($listener) {
  $configuredTargets = @($listener.Value.Handlers.PSObject.Properties | ForEach-Object { $_.Value.Proxy })
  if ($relayTarget -notin $configuredTargets) {
    throw 'Le port HTTPS Tailscale 10444 est utilise par une autre route; aucune configuration existante n a ete modifiee.'
  }
} else {
  & $tailscaleExecutable serve --bg --https=10444 --yes $relayTarget
  if ($LASTEXITCODE -ne 0) { throw 'Impossible de configurer Tailscale Serve sur le port 10444.' }
}

$oldEnvironment = @{}
foreach ($name in @('DATA_DIR', 'PORT', 'HOST', 'PAIRING_CODE', 'GOOGLE_APPLICATION_CREDENTIALS')) {
  $oldEnvironment[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
}

$serverProcess = $null
try {
  $env:DATA_DIR = $dataDir
  $env:PORT = '3001'
  $env:HOST = '127.0.0.1'
  Remove-Item Env:PAIRING_CODE -ErrorAction SilentlyContinue
  Remove-Item Env:GOOGLE_APPLICATION_CREDENTIALS -ErrorAction SilentlyContinue
  if (Test-Path $firebaseFile) { $env:GOOGLE_APPLICATION_CREDENTIALS = $firebaseFile }

  $serverProcess = Start-Process `
    -FilePath $node.Source `
    -ArgumentList @('server.js') `
    -WorkingDirectory $root `
    -PassThru `
    -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $stateDir 'relay-server.log') `
    -RedirectStandardError (Join-Path $stateDir 'relay-server-error.log')
} finally {
  foreach ($name in $oldEnvironment.Keys) {
    [Environment]::SetEnvironmentVariable($name, $oldEnvironment[$name], 'Process')
  }
}

try {
  $healthy = $false
  for ($attempt = 0; $attempt -lt 20; $attempt++) {
    if ($serverProcess.HasExited) {
      $log = Get-Content (Join-Path $stateDir 'relay-server-error.log') -Tail 20 -ErrorAction SilentlyContinue
      throw "Le relais local n'a pas demarre. $($log -join ' ')"
    }
    try {
      $health = Invoke-RestMethod -Uri 'http://127.0.0.1:3001/health' -TimeoutSec 2
      if ($health.ok) {
        $healthy = $true
        break
      }
    } catch {
      Start-Sleep -Seconds 1
    }
  }
  if (-not $healthy) { throw 'Le relais local ne repond pas sur le port 3001.' }

  Write-Host ''
  Write-Host 'Relais local demarre uniquement sur localhost. Gardez cette fenetre ouverte.'
  Write-Host "Adresse HTTPS privee : https://$($tailnet.Self.DNSName.TrimEnd('.')):10444"
  Write-Host 'Cette adresse est accessible uniquement aux appareils autorises dans votre tailnet Tailscale.'
  Write-Host ''
  Write-Host 'Les telephones choisissent leur profil Luna ou Andgel; aucun code partage n est requis.'
  Write-Host 'L acces au relais est limite aux appareils autorises dans le tailnet Tailscale.'
  Write-Host ''

  Wait-Process -Id $serverProcess.Id
} finally {
  if ($serverProcess -and -not $serverProcess.HasExited) {
    Stop-Process -Id $serverProcess.Id -Force -ErrorAction SilentlyContinue
  }
}
