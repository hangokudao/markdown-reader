# Markdown Reader

[English](README.en.md) | 한국어

[![Windows용 다운로드](https://img.shields.io/badge/Windows용_다운로드-Portable_EXE-2563EB?style=for-the-badge&logo=windows11&logoColor=white)](https://github.com/hangokudao/markdown-reader/releases/latest/download/Markdown-Reader-Windows-x64.exe)

로컬 Markdown 문서를 편안하게 읽고, 필요할 때만 수정하는 Windows 앱입니다. 계정, 서버, 클라우드 동기화가 필요하지 않습니다.

> Windows 10/11 x64 · 설치 없는 단일 EXE · 현재 미서명 프리뷰

![Windows에서 실행 중인 Markdown Reader](docs/images/markdown-reader-windows.png)

## 바로 사용하기

1. 위의 **Windows용 다운로드** 버튼을 누릅니다.
2. 받은 `Markdown-Reader-Windows-x64.exe`를 실행합니다.
3. **폴더 선택**으로 Markdown 파일이 있는 폴더를 열고 문서를 선택합니다.

설치 과정은 없습니다. Windows SmartScreen이 표시되면 파일의 출처가 이 저장소의 Releases인지 확인한 뒤 **추가 정보 → 실행**을 선택할 수 있습니다.

## 주요 기능

- 선택한 폴더의 `.md`와 `.markdown` 파일 탐색
- 읽기 중심의 **보기** 모드와 명시적인 **편집** 모드
- 제목, 굵게, 기울임, 글머리 목록, 번호 목록, 인용처럼 용도를 바로 알 수 있는 서식 버튼
- 저장 버튼 또는 `Ctrl+S`로만 저장하며 자동 저장하지 않음
- 외부 프로그램이 파일을 바꾼 경우 덮어쓰지 않고 충돌 알림
- CRLF/LF/CR 줄바꿈 보존
- 저장하지 않은 내용이 있을 때 파일·폴더 이동과 창 닫기 전 확인

## 개인정보와 안전

- 문서는 사용자의 컴퓨터에서만 읽고 저장합니다.
- 회원가입, 분석 도구, 광고, 별도 네트워크 API가 없습니다.
- 선택한 폴더 밖의 파일과 심볼릭 링크·Windows 재파싱 지점을 차단합니다.

## 현재 제한

- 코드 서명이 없어 Windows SmartScreen 경고가 표시될 수 있습니다.
- Microsoft Edge WebView2 Runtime이 필요합니다. Windows 10/11에는 일반적으로 이미 설치되어 있습니다.
- `.md` 파일을 더블클릭해 바로 여는 파일 연결은 아직 지원하지 않습니다. 앱을 먼저 실행한 뒤 폴더를 선택해야 합니다.
- 자동 업데이트, 탭, 작업공간 검색, 라이브 프리뷰, 파일 감시, Markdown 안의 로컬 이미지 로딩은 지원하지 않습니다.

GitHub가 자동으로 제공하는 **Source code (zip)**은 개발자용 소스이며 실행 파일이 아닙니다. 일반 사용자는 위의 EXE를 받으세요.

## Chrome 확장 프로그램

Chrome 확장 프로그램은 아직 일반 사용자용으로 배포하지 않습니다. 웹스토어 준비 전까지 저장소를 직접 빌드하는 개발자용 프리뷰로만 유지합니다.

## 개발

Windows 10/11, Rust stable MSVC, Visual Studio Build Tools 2022, WebView2 Runtime이 필요합니다. 프로젝트 스크립트는 저장소의 `.tools\node-v24.18.0-win-x64`에 있는 Node.js 24.18.0과 npm 11.16.0을 사용합니다.

`.tools` 폴더는 Git에 포함되지 않습니다. 처음 빌드할 때는 Windows x64용 Node.js 24.18.0 배포본을 직접 준비해 `.tools\node-v24.18.0-win-x64\node.exe`가 존재하도록 해야 합니다. 현재는 개발 도구를 자동으로 준비하는 부트스트랩을 제공하지 않습니다.

프로젝트 루트의 PowerShell에서 다음 명령을 실행합니다.

```powershell
& .\.tools\node-v24.18.0-win-x64\node.exe `
  .\.tools\node-v24.18.0-win-x64\node_modules\npm\bin\npm-cli.js ci

.\scripts\dev.ps1
.\scripts\test.ps1
.\scripts\build.ps1
.\scripts\package.ps1
```

- [`dev.ps1`](scripts/dev.ps1): Windows Tauri 개발 앱 실행
- [`test.ps1`](scripts/test.ps1): TypeScript typecheck, DOM/상태 테스트, Rust 단위 테스트
- [`build.ps1`](scripts/build.ps1): 두 앱의 프로덕션 프런트엔드와 Windows release 실행 파일 생성
- [`package.ps1`](scripts/package.ps1): 전체 검증 후 `artifacts\Markdown-Reader-Windows-x64.exe`와 개발자용 Chrome ZIP 생성
- [`PRODUCT_HEALTH.md`](PRODUCT_HEALTH.md): 현재 릴리스 상태와 검증 기록

## 라이선스

[MIT License](LICENSE)
