. (Join-Path $PSScriptRoot "project-node.ps1")

Invoke-ProjectNpm -Arguments @("run", "dev")

