$ErrorActionPreference = 'Stop'
$plugin = Join-Path $PSScriptRoot 'com.local.tmogmonitor.sdPlugin'
$manifest = Get-Content -LiteralPath (Join-Path $plugin 'manifest.json') -Raw | ConvertFrom-Json

$node = Get-Command node.exe -CommandType Application | Select-Object -First 1
if (!$node) { throw 'Install Node.js to validate the plugin before building it.' }
& $node.Source --check (Join-Path $plugin $manifest.CodePath)
if ($LASTEXITCODE -ne 0) { throw 'The plugin did not pass the JavaScript syntax check.' }

foreach ($script in Get-ChildItem -LiteralPath $plugin -Recurse -File -Filter '*.ps1') {
    $tokens = $null
    $parseErrors = $null
    $null = [Management.Automation.Language.Parser]::ParseFile($script.FullName, [ref]$tokens, [ref]$parseErrors)
    if ($parseErrors) { throw "$($script.Name): $($parseErrors -join '; ')" }
}

Add-Type -AssemblyName System.IO.Compression,System.IO.Compression.FileSystem
$dist = Join-Path $PSScriptRoot 'dist'
$null = New-Item -ItemType Directory -Path $dist -Force
$output = Join-Path $dist "TMOG-Performance-$($manifest.Version).streamDeckPlugin"
$temporary = Join-Path $dist ([guid]::NewGuid().ToString() + '.zip')
$parent = (Split-Path -Parent $plugin).TrimEnd('\') + '\'

try {
    $archive = [IO.Compression.ZipFile]::Open($temporary, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($file in Get-ChildItem -LiteralPath $plugin -Recurse -File) {
            if ($file.Extension -eq '.log' -or $file.Name -eq 'TMOG-last-run.txt') { continue }
            $entry = $file.FullName.Substring($parent.Length).Replace('\', '/')
            $null = [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file.FullName, $entry)
        }
    } finally {
        $archive.Dispose()
    }
    Move-Item -LiteralPath $temporary -Destination $output -Force
} finally {
    if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary }
}
Write-Output $output
