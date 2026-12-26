$ErrorActionPreference = 'Stop'
$plugin = Join-Path $PSScriptRoot 'com.local.tmogmonitor.sdPlugin'
$manifest = Get-Content -LiteralPath (Join-Path $plugin 'manifest.json') -Raw | ConvertFrom-Json

$node = Get-Command node.exe -CommandType Application | Select-Object -First 1
$npm = Get-Command npm.cmd -CommandType Application | Select-Object -First 1
if (!$node -or !$npm) { throw 'Install Node.js 24 or later with npm before building the plugin.' }
& $node.Source --check (Join-Path $plugin $manifest.CodePath)
if ($LASTEXITCODE -ne 0) { throw 'The plugin did not pass the JavaScript syntax check.' }

foreach ($script in Get-ChildItem -LiteralPath $plugin -Recurse -File -Filter '*.ps1') {
    $tokens = $null
    $parseErrors = $null
    $null = [Management.Automation.Language.Parser]::ParseFile($script.FullName, [ref]$tokens, [ref]$parseErrors)
    if ($parseErrors) { throw "$($script.Name): $($parseErrors -join '; ')" }
}

$dist = Join-Path $PSScriptRoot 'dist'
$null = New-Item -ItemType Directory -Path $dist -Force
$output = Join-Path $dist "TMOG-Performance-$($manifest.Version).streamDeckPlugin"
$packed = Join-Path $dist "$($manifest.UUID).streamDeckPlugin"
$cliArgs = @(
    'exec', '--yes', '--ignore-scripts', '--package=@elgato/cli@1.10.8', '--',
    'streamdeck', 'pack', $plugin, '--output', $dist, '--force', '--no-update-check', '--no-file-list'
)
& $npm.Source @cliArgs | Out-Host
if ($LASTEXITCODE -ne 0) { throw 'Elgato CLI could not validate and package the plugin.' }
if (!(Test-Path -LiteralPath $packed -PathType Leaf)) { throw 'Elgato CLI did not produce the installer.' }
Move-Item -LiteralPath $packed -Destination $output -Force
Write-Output $output
