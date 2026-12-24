# Arranca KIRIKI OS con Docker. La primera vez crea las claves en .env.
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

function Salir($texto) { Write-Host ''; Write-Host $texto -ForegroundColor Yellow; exit 1 }
function Aleatorio($n) {
  $b = New-Object byte[] $n
  $r = [Security.Cryptography.RandomNumberGenerator]::Create()
  $r.GetBytes($b); $r.Dispose()
  return ,$b
}

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Salir 'Falta Docker Desktop. Instálalo desde https://www.docker.com/products/docker-desktop/ , ábrelo y vuelve a intentarlo.'
}
# Windows PowerShell trata como fallo lo que un programa escribe en su salida de errores.
$ErrorActionPreference = 'Continue'
docker info *> $null
if ($LASTEXITCODE -ne 0) { Salir 'Docker no está en marcha. Abre Docker Desktop, espera a que termine de arrancar y vuelve a intentarlo.' }

$archivo = Join-Path (Get-Location) '.env'
$actual = ''
if (Test-Path $archivo) { $actual = [IO.File]::ReadAllText($archivo) }
$nuevo = ''
if ($actual -notmatch '(?m)^POSTGRES_PASSWORD=\S') { $nuevo += 'POSTGRES_PASSWORD=' + (-join ((Aleatorio 16) | ForEach-Object { $_.ToString('x2') })) + "`n" }
if ($actual -notmatch '(?m)^KIRIKI_ENCRYPTION_KEY=\S') { $nuevo += 'KIRIKI_ENCRYPTION_KEY=' + [Convert]::ToBase64String((Aleatorio 32)) + "`n" }
if ($nuevo) {
  [IO.File]::AppendAllText($archivo, "`n" + $nuevo)
  Write-Host 'Claves creadas en el archivo .env. Guárdalo: sin él no podrás abrir tus datos.'
}

Write-Host 'Preparando KIRIKI OS. La primera vez tarda unos minutos.'
docker compose up --build -d
if ($LASTEXITCODE -ne 0) { Salir 'Docker no ha podido arrancar KIRIKI OS. El motivo está en las líneas anteriores.' }

$url = 'http://localhost:3000'
foreach ($i in 1..90) {
  try { Invoke-WebRequest "$url/api/health" -UseBasicParsing -TimeoutSec 3 | Out-Null; $listo = $true; break } catch { Start-Sleep -Seconds 1 }
}
if (-not $listo) { Salir 'KIRIKI OS no responde. Mira el motivo con: docker compose logs app' }
Write-Host "KIRIKI OS está en marcha: $url" -ForegroundColor Green
if (-not $env:KIRIKI_SIN_NAVEGADOR) { Start-Process $url }
