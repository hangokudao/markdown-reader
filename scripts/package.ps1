. (Join-Path $PSScriptRoot "project-node.ps1")

$tooling = Get-ProjectTooling
$projectRoot = $tooling.ProjectRoot
$version = (Get-Content (Join-Path $projectRoot "package.json") -Raw | ConvertFrom-Json).version
$artifacts = Join-Path $projectRoot "artifacts"
$desktopSource = Join-Path $projectRoot "apps\desktop\src-tauri\target\release\markdown-reader-desktop.exe"
$desktopTarget = Join-Path $artifacts "markdown-reader-windows-$version.exe"
$extensionDirectory = Join-Path $projectRoot "apps\extension\dist"
$extensionTarget = Join-Path $artifacts "markdown-reader-chrome-$version.zip"

& (Join-Path $PSScriptRoot "build.ps1")

New-Item -ItemType Directory -Path $artifacts -Force | Out-Null
Copy-Item -LiteralPath $desktopSource -Destination $desktopTarget -Force

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$stream = [System.IO.File]::Open($extensionTarget, [System.IO.FileMode]::Create)
$archive = New-Object System.IO.Compression.ZipArchive(
    $stream,
    [System.IO.Compression.ZipArchiveMode]::Create
)
try {
    Get-ChildItem -LiteralPath $extensionDirectory -File -Recurse | ForEach-Object {
        $entryName = $_.FullName.Substring($extensionDirectory.Length + 1).Replace("\", "/")
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
            $archive,
            $_.FullName,
            $entryName,
            [System.IO.Compression.CompressionLevel]::Optimal
        ) | Out-Null
    }
}
finally {
    $archive.Dispose()
    $stream.Dispose()
}

Write-Host "Windows portable app: $desktopTarget"
Write-Host "Chrome Web Store ZIP: $extensionTarget"
