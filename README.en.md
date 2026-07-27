# Markdown Reader

English | [한국어](README.md)

A local, read-first tool for developers who want to read long README files and technical documents comfortably, while editing the source only when needed. The current product name and icon are temporary. The app works without accounts, servers, or cloud sync.

## What it includes

### Windows app

- Browse only `.md` and `.markdown` files in a selected folder
- Validate folder selection and file boundaries inside the Windows app so the web interface cannot pass arbitrary absolute paths
- Switch explicitly between a read-first View mode and an Edit mode
- Use Heading, Bold, Italic, Bulleted list, Numbered list, and Quote formatting buttons in Edit mode
- Save only with the Save button or `Ctrl+S`; there is no automatic saving
- Detect changes made by another program instead of silently overwriting them
- Preserve CRLF, LF, and CR line endings; documents with mixed line endings are opened as read-only to prevent silent changes
- Confirm before switching files or folders, or closing the window, when edits have not been saved
- Block symbolic links and Windows reparse points at the file boundary

### Chrome extension

- Run only on GitHub repository README files and rendered Markdown pages
- Open a calm, full-screen Reader by clicking the extension icon; click it again, press `Esc`, or use the close button to exit
- Reconstruct only allowed reading elements from GitHub-rendered documents on the current page
- Make no separate network API calls and collect no data
- Request only the `activeTab` and `scripting` permissions, with no persistent host permissions

## Current availability

There is no downloadable GitHub Release yet. The packaging script can produce a portable Windows executable locally, but a fresh clone still requires the development toolchain described below.

## Development requirements

- Windows 10 or 11
- Node.js 24.18.0 and npm 11.16.0 under `.tools\node-v24.18.0-win-x64`
- Rust 1.97.1 stable MSVC
- Visual Studio Build Tools 2022
- Microsoft Edge WebView2 Runtime

The repository does not use Docker or a system-wide Node installation. Its PowerShell scripts select the project-local Node distribution and the user's Rust toolchain to avoid mixing versions with other Node projects.

The `.tools` directory is not committed to Git, so a fresh clone does not yet provide a one-command toolchain bootstrap.

## Install dependencies

Run the following command in PowerShell from the repository root:

```powershell
& .\.tools\node-v24.18.0-win-x64\node.exe `
  .\.tools\node-v24.18.0-win-x64\node_modules\npm\bin\npm-cli.js ci
```

## Run, test, build, and package

```powershell
.\scripts\dev.ps1
.\scripts\test.ps1
.\scripts\build.ps1
.\scripts\package.ps1
```

- [`dev.ps1`](scripts/dev.ps1): run the Windows Tauri app in development mode
- [`test.ps1`](scripts/test.ps1): run TypeScript type checking, DOM and state tests, and Rust unit tests
- [`build.ps1`](scripts/build.ps1): build both production frontends and the Windows release executable
- [`package.ps1`](scripts/package.ps1): build and test the project, then create the portable Windows executable and the Chrome Web Store ZIP under `artifacts`

The generated files are:

```text
artifacts\markdown-reader-windows-0.1.0.exe
artifacts\markdown-reader-chrome-0.1.0.zip
```

## Test the Chrome extension locally

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select the `apps\extension\dist` directory from your local clone.
5. Open a GitHub repository README or rendered `.md`/`.markdown` document and click the Markdown Reader toolbar icon.

Publishing to the Chrome Web Store requires a separate publisher account, a final product name and icon, store descriptions and screenshots, and the required privacy disclosures. Store publication is an external process separate from building this repository.

## Intentionally out of scope

This project does not include accounts, servers, cloud sync, share links, mobile support, tabs, workspace search, automatic saving, live preview, file watching, or local image loading from Markdown documents.
