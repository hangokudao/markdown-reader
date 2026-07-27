# Markdown Reader

English | [한국어](README.md)

[![Download for Windows](https://img.shields.io/badge/Download_for_Windows-Portable_EXE-2563EB?style=for-the-badge&logo=windows11&logoColor=white)](https://github.com/hangokudao/markdown-reader/releases/latest/download/Markdown-Reader-Windows-x64.exe)

A Windows app for reading local Markdown documents comfortably and editing them only when needed. It requires no account, server, or cloud sync.

> Windows 10/11 x64 · Single portable EXE · Currently an unsigned preview

![Markdown Reader running on Windows](docs/images/markdown-reader-windows.png)

## Get started

1. Click **Download for Windows** above.
2. Run the downloaded `Markdown-Reader-Windows-x64.exe`.
3. Choose **Select folder**, open a folder containing Markdown files, and select a document.

There is no installation step. If Windows SmartScreen appears, confirm that the file came from this repository's Releases page, then choose **More info → Run anyway** if you want to continue.

## Features

- Browse `.md` and `.markdown` files in a selected folder
- Switch explicitly between a read-first **View** mode and an **Edit** mode
- Use clearly named formatting buttons for Heading, Bold, Italic, Bulleted list, Numbered list, and Quote
- Save only with the Save button or `Ctrl+S`; there is no automatic saving
- Detect changes made by another program instead of silently overwriting them
- Preserve CRLF, LF, and CR line endings
- Confirm before switching files or folders, or closing the window, when edits have not been saved

## Privacy and safety

- Documents are read and saved only on your computer.
- There are no accounts, analytics, ads, or separate network API calls.
- The app blocks files outside the selected folder, symbolic links, and Windows reparse points.

## Current limitations

- The app is not code-signed, so Windows SmartScreen may show a warning.
- Microsoft Edge WebView2 Runtime is required. It is normally already installed on Windows 10 and 11.
- `.md` file association is not supported yet. Open the app first and select a folder.
- Automatic updates, tabs, workspace search, live preview, file watching, and local images in Markdown are not supported.

GitHub's automatically generated **Source code (zip)** is for developers and is not a runnable app. Regular users should download the EXE above.

## Chrome extension

The Chrome extension is not distributed to regular users yet. Until its Web Store release is ready, it remains a developer preview that must be built from this repository.

## Development

Development requires Windows 10 or 11, Rust stable MSVC, Visual Studio Build Tools 2022, and WebView2 Runtime. The project scripts use Node.js 24.18.0 and npm 11.16.0 from `.tools\node-v24.18.0-win-x64`.

The `.tools` directory is not committed to Git. Before the first build, provide the Windows x64 Node.js 24.18.0 distribution so that `.tools\node-v24.18.0-win-x64\node.exe` exists. The repository does not currently provide an automatic toolchain bootstrap.

Run the following commands in PowerShell from the repository root:

```powershell
& .\.tools\node-v24.18.0-win-x64\node.exe `
  .\.tools\node-v24.18.0-win-x64\node_modules\npm\bin\npm-cli.js ci

.\scripts\dev.ps1
.\scripts\test.ps1
.\scripts\build.ps1
.\scripts\package.ps1
```

- [`dev.ps1`](scripts/dev.ps1): run the Windows Tauri app in development mode
- [`test.ps1`](scripts/test.ps1): run TypeScript type checking, DOM and state tests, and Rust unit tests
- [`build.ps1`](scripts/build.ps1): build both production frontends and the Windows release executable
- [`package.ps1`](scripts/package.ps1): run the full checks, then create `artifacts\Markdown-Reader-Windows-x64.exe` and the developer-only Chrome ZIP
- [`PRODUCT_HEALTH.md`](PRODUCT_HEALTH.md): current release state and verification record

## License

[MIT License](LICENSE)
