Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Get-ProjectRoot {
    return (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
}

function Get-ProjectNode {
    $projectRoot = Get-ProjectRoot
    $nodeHome = Join-Path $projectRoot ".tools\node-v24.18.0-win-x64"
    $nodeExe = Join-Path $nodeHome "node.exe"
    $npmCli = Join-Path $nodeHome "node_modules\npm\bin\npm-cli.js"

    if (-not (Test-Path -LiteralPath $nodeExe -PathType Leaf)) {
        throw "프로젝트 전용 Node를 찾을 수 없습니다: $nodeExe"
    }

    if (-not (Test-Path -LiteralPath $npmCli -PathType Leaf)) {
        throw "프로젝트 전용 npm CLI를 찾을 수 없습니다: $npmCli"
    }

    return [PSCustomObject]@{
        ProjectRoot = $projectRoot
        NodeHome = $nodeHome
        NodeExe = $nodeExe
        NpmCli = $npmCli
    }
}

function Get-ProjectCargo {
    $cargoHomes = @()

    if (-not [string]::IsNullOrWhiteSpace($env:CARGO_HOME)) {
        $cargoHomes += $env:CARGO_HOME
    }

    if (-not [string]::IsNullOrWhiteSpace($env:USERPROFILE)) {
        $cargoHomes += (Join-Path $env:USERPROFILE ".cargo")
    }

    foreach ($cargoHome in $cargoHomes | Select-Object -Unique) {
        $cargoExe = Join-Path $cargoHome "bin\cargo.exe"
        if (Test-Path -LiteralPath $cargoExe -PathType Leaf) {
            return [PSCustomObject]@{
                CargoHome = $cargoHome
                CargoExe = $cargoExe
            }
        }
    }

    throw "Cargo를 찾을 수 없습니다. rustup 설치 상태를 확인하세요."
}

function Get-ProjectTooling {
    $node = Get-ProjectNode
    $cargo = Get-ProjectCargo

    return [PSCustomObject]@{
        ProjectRoot = $node.ProjectRoot
        NodeHome = $node.NodeHome
        NodeExe = $node.NodeExe
        NpmCli = $node.NpmCli
        CargoHome = $cargo.CargoHome
        CargoExe = $cargo.CargoExe
    }
}

function Add-ProjectToolingToPath {
    param(
        [Parameter(Mandatory = $true)]
        [PSCustomObject]$Tooling
    )

    $cargoBin = Split-Path -Parent $Tooling.CargoExe
    $env:PATH = "$($Tooling.NodeHome);$cargoBin;$env:PATH"
}

function Invoke-ProjectNpm {
    param(
        [Parameter(Mandatory = $true)]
        [string[]]$Arguments
    )

    $tooling = Get-ProjectTooling
    Add-ProjectToolingToPath -Tooling $tooling

    Push-Location $tooling.ProjectRoot
    try {
        & $tooling.NodeExe $tooling.NpmCli @Arguments
        if ($LASTEXITCODE -ne 0) {
            throw "npm 명령이 종료 코드 $LASTEXITCODE 로 실패했습니다."
        }
    }
    finally {
        Pop-Location
    }
}
