# Atualiza esta pasta com a versão mais recente do GitHub e envia ao relógio.
# Uso, no PowerShell, dentro da pasta do projeto:   .\atualizar.ps1
$ErrorActionPreference = 'Stop'
$pasta = $PSScriptRoot
$zip = Join-Path $env:TEMP 'flightnav.zip'
$tmp = Join-Path $env:TEMP 'flightnav-novo'
$url = 'https://github.com/alexpmr/flightnav/archive/refs/heads/claude/stoic-mendel-sc28ex.zip'

Write-Host 'Baixando a versao mais recente...'
Invoke-WebRequest -Uri $url -OutFile $zip
if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
Expand-Archive $zip -DestinationPath $tmp -Force
Copy-Item (Join-Path $tmp '*\*') $pasta -Recurse -Force
Remove-Item $tmp -Recurse -Force
Remove-Item $zip -Force

Set-Location $pasta
$versao = (Get-Content (Join-Path $pasta 'app.json') -Raw | ConvertFrom-Json).app.version.name
Write-Host "Versao $versao copiada para $pasta"
if (-not (Test-Path (Join-Path $pasta 'node_modules'))) { npm install }

Write-Host 'Gerando o QR Code. Escolha o T-Rex 3 Pro e escaneie no app Zepp.'
npx zeus preview
