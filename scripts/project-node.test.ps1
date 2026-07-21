Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

. (Join-Path $PSScriptRoot "project-node.ps1")

function Assert-True {
    param(
        [Parameter(Mandatory = $true)]
        [bool]$Condition,
        [Parameter(Mandatory = $true)]
        [string]$Message
    )

    if (-not $Condition) {
        throw $Message
    }
}

$tooling = Get-ProjectTooling
Assert-True (Test-Path -LiteralPath $tooling.NodeExe -PathType Leaf) "Node 실행 파일을 찾지 못했습니다."
Assert-True (Test-Path -LiteralPath $tooling.CargoExe -PathType Leaf) "Cargo 실행 파일을 찾지 못했습니다."

Add-ProjectToolingToPath -Tooling $tooling
$pathParts = $env:PATH -split ";"
Assert-True ($pathParts -contains $tooling.NodeHome) "Node 경로가 PATH에 추가되지 않았습니다."
Assert-True ($pathParts -contains (Split-Path -Parent $tooling.CargoExe)) "Cargo 경로가 PATH에 추가되지 않았습니다."

$iconPath = Join-Path $tooling.ProjectRoot "apps\desktop\src-tauri\icons\icon.ico"
$iconBytes = [IO.File]::ReadAllBytes($iconPath)
Assert-True ($iconBytes.Length -ge 4) "ICO 파일이 비어 있습니다."
Assert-True (
    $iconBytes[0] -eq 0 -and $iconBytes[1] -eq 0 -and $iconBytes[2] -eq 1 -and $iconBytes[3] -eq 0
) "ICO 헤더가 올바르지 않습니다."

Write-Host "PowerShell tooling tests passed."
