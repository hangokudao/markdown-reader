# Markdown Reader

[English](README.en.md) | 한국어

개발자가 로컬의 긴 README와 기술 문서를 편안하게 읽고, 필요할 때만 원문을 수정하는 개인용 도구입니다. 현재 작업명과 아이콘은 임시이며, 계정·서버·클라우드 동기화 없이 동작합니다.

## 제공 화면

### Windows 앱

- 폴더를 열어 `.md`와 `.markdown` 파일만 탐색
- 폴더 선택과 파일 경계 검증은 Windows 앱 내부에서 처리하며 웹 화면은 임의의 절대 경로를 넘길 수 없음
- 읽기 중심의 보기(View) 모드와 명시적인 편집(Edit) 모드
- 편집 모드에서 제목, 굵게, 기울임, 글머리 목록, 번호 목록, 인용 서식 버튼 제공
- 저장 버튼 또는 `Ctrl+S`로만 저장하며 자동 저장하지 않음
- 외부 프로그램이 파일을 바꾼 경우 덮어쓰지 않고 충돌을 알림
- CRLF/LF/CR 줄바꿈은 그대로 보존하고, 여러 형식이 섞인 문서는 조용한 변형을 막기 위해 읽기 전용으로 표시
- 저장하지 않은 내용이 있을 때 파일·폴더 이동과 창 닫기를 확인
- 심볼릭 링크와 Windows 재파싱 지점을 파일 경계에서 차단

### Chrome 확장 프로그램

- GitHub 저장소 README와 렌더링된 Markdown 페이지에서만 동작
- 확장 아이콘을 눌러 차분한 전체 화면 Reader를 열고, 다시 누르거나 `Esc`/닫기 버튼으로 종료
- GitHub가 렌더링한 문서에서 허용된 읽기 요소만 현재 페이지 안에 다시 구성하며 별도 네트워크 API나 데이터 수집을 사용하지 않음
- 권한은 `activeTab`과 `scripting`만 사용하고 영구 호스트 권한은 사용하지 않음

## 개발 환경

- Windows 10/11
- 프로젝트 루트: `C:\Users\myhan\source\markdown-reader`
- 프로젝트 전용 Node.js 24.18.0과 npm 11.16.0: `.tools\node-v24.18.0-win-x64`
- Rust 1.97.1 stable MSVC, Visual Studio Build Tools 2022, WebView2 Runtime

Docker와 PC 전역 Node 설치는 사용하지 않습니다. 스크립트가 저장소 안의 Node와 사용자 Rust 도구체인을 선택하므로 다른 Node 프로젝트와 버전이 섞이지 않습니다.

## 설치

프로젝트 루트의 PowerShell에서 lockfile 그대로 설치합니다.

```powershell
& .\.tools\node-v24.18.0-win-x64\node.exe `
  .\.tools\node-v24.18.0-win-x64\node_modules\npm\bin\npm-cli.js ci
```

## 실행·검증·패키징

```powershell
.\scripts\dev.ps1
.\scripts\test.ps1
.\scripts\build.ps1
.\scripts\package.ps1
```

- [`dev.ps1`](scripts/dev.ps1): Windows Tauri 개발 앱 실행
- [`test.ps1`](scripts/test.ps1): 전체 TypeScript typecheck, DOM/상태 테스트, Rust 단위 테스트
- [`build.ps1`](scripts/build.ps1): 두 앱의 프로덕션 프런트엔드 빌드와 Windows release 실행 파일 생성
- [`package.ps1`](scripts/package.ps1): 빌드·테스트 후 `artifacts`에 Windows portable 실행 파일과 Chrome Web Store용 ZIP 생성

생성되는 파일은 `artifacts\markdown-reader-windows-0.1.0.exe`와 `artifacts\markdown-reader-chrome-0.1.0.zip`입니다.

## Chrome에서 로컬 확인

1. `chrome://extensions`를 연다.
2. **개발자 모드**를 켠다.
3. **압축해제된 확장 프로그램을 로드합니다**를 누른다.
4. `C:\Users\myhan\source\markdown-reader\apps\extension\dist` 폴더를 선택한다.
5. GitHub 저장소 README 또는 `.md`/`.markdown` 문서에서 툴바의 Markdown Reader 아이콘을 누른다.

Chrome 웹스토어에 실제 게시하려면 별도의 게시자 계정, 최종 제품명·아이콘, 스토어 설명과 스크린샷, 개인정보 처리 관련 고지가 필요합니다. 게시 자체는 이 저장소 빌드와 분리된 외부 작업입니다.

## 현재 의도적으로 제외한 기능

회원가입, 서버, 클라우드 동기화, 공유 링크, 모바일, 탭, 작업공간 검색, 자동 저장, 라이브 프리뷰, 파일 감시, Markdown 안의 로컬 이미지 로딩은 포함하지 않습니다.
