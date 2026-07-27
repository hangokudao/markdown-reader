# Markdown Reader 제품 상태

- 상태: `v0.1.0` Windows 출시 후보
- 대상: Windows 10/11 x64
- 배포물: 설치 없는 단일 `Markdown-Reader-Windows-x64.exe`
- 배포 위치: `main` 최종 검증 후 [GitHub Releases](https://github.com/hangokudao/markdown-reader/releases/tag/v0.1.0)에 게시 예정
- Chrome 확장 프로그램: 웹스토어 준비 전 개발자용 프리뷰
- 라이선스: MIT

## 출시 검증

- [x] 출시 후보 브랜치 자동 검증: TypeScript typecheck, DOM/상태 테스트, Rust 단위 테스트, 프로덕션 빌드
- [x] 출시 후보 Windows 실기 검증: 앱 실행, 폴더 선택, Markdown 목록과 렌더링, 보기/편집 전환, 한국어/영어 UI
- [ ] `main`에서 재패키징
- [ ] `main` 산출물 Windows 실행 검증
- [ ] GitHub Release 자산 이름, 크기, SHA-256, 직접 다운로드 링크 확인

마지막 갱신: 2026-07-27

## 알려진 제한

- 코드 서명과 자동 업데이트가 없습니다.
- `.md` 파일 연결과 Markdown 안의 로컬 이미지 로딩을 지원하지 않습니다.
- Microsoft Edge WebView2 Runtime이 필요합니다.

## 복구 경로

릴리스에 문제가 있으면 GitHub Release를 수정하거나 새 패치 버전을 게시합니다. 이미 공개한 릴리스 또는 태그를 삭제하는 작업은 별도 승인을 받은 뒤 수행합니다.
