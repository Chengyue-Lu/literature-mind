param(
    [string]$OutputDirectory = (Join-Path $PSScriptRoot "dist")
)

$ErrorActionPreference = "Stop"
$manifest = Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot "manifest.json") | ConvertFrom-Json
$name = "LiteratureMind-Zotero-$($manifest.version)"
$temporary = Join-Path $env:TEMP "$name.zip"
$output = Join-Path $OutputDirectory "$name.xpi"

New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
Get-ChildItem -LiteralPath $OutputDirectory -Filter "LiteratureMind-Zotero-*.xpi" |
    Remove-Item -Force
if (Test-Path -LiteralPath $temporary) {
    Remove-Item -LiteralPath $temporary -Force
}

$rootFiles = @(
    (Join-Path $PSScriptRoot "manifest.json"),
    (Join-Path $PSScriptRoot "bootstrap.js"),
    (Join-Path $PSScriptRoot "core.js"),
    (Join-Path $PSScriptRoot "literature-mind.js")
)
$files = @(
    $rootFiles | ForEach-Object { Get-Item -LiteralPath $_ }
) + @(
    Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot "chrome") -Recurse -File
)

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [System.IO.Compression.ZipFile]::Open(
    $temporary,
    [System.IO.Compression.ZipArchiveMode]::Create
)
try {
    foreach ($file in $files) {
        $relativePath = $file.FullName.Substring($PSScriptRoot.Length).TrimStart("\", "/")
        $entryName = $relativePath.Replace("\", "/")
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
            $archive,
            $file.FullName,
            $entryName,
            [System.IO.Compression.CompressionLevel]::Optimal
        ) | Out-Null
    }
}
finally {
    $archive.Dispose()
}

$verificationArchive = [System.IO.Compression.ZipFile]::OpenRead($temporary)
try {
    $invalidEntries = @(
        $verificationArchive.Entries |
            Where-Object { $_.FullName.Contains("\") }
    )
    if ($invalidEntries.Count -gt 0) {
        $names = ($invalidEntries | ForEach-Object FullName) -join ", "
        throw "XPI contains Windows-style entry paths: $names"
    }
}
finally {
    $verificationArchive.Dispose()
}

Move-Item -LiteralPath $temporary -Destination $output -Force
Write-Output $output
