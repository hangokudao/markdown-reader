. (Join-Path $PSScriptRoot "project-node.ps1")

Invoke-ProjectNpm -Arguments @("run", "build")
Invoke-ProjectNpm -Arguments @("run", "tauri:build")

