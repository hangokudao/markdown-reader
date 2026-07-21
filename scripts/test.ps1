. (Join-Path $PSScriptRoot "project-node.ps1")

$tooling = Get-ProjectTooling
Add-ProjectToolingToPath -Tooling $tooling

& (Join-Path $PSScriptRoot "project-node.test.ps1")

Invoke-ProjectNpm -Arguments @("run", "typecheck")
Invoke-ProjectNpm -Arguments @("run", "test")

Push-Location $tooling.ProjectRoot
try {
    & $tooling.CargoExe test --manifest-path "apps\desktop\src-tauri\Cargo.toml"
    if ($LASTEXITCODE -ne 0) {
        throw "cargo test가 종료 코드 $LASTEXITCODE 로 실패했습니다."
    }
}
finally {
    Pop-Location
}
