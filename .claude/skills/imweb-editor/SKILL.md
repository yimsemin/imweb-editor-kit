---
name: imweb-editor
description: 아임웹 디자인 모드(/admin/design)에서 페이지 이동, 기존 텍스트 수정, 텍스트 위젯 복사·추가, 삭제를 공식 Playwright CLI와 scripts/imweb.mjs로 수행한다. 아임웹 홈페이지 편집·디자인 수정 요청에 쓴다.
---

# imweb-editor

## 절대 규칙

**'게시완료' / '게시하기' 버튼은 누르지 않는다. 사용자가 요청해도 누르지 않는다.** 되돌릴 수 없고 사용자만 누른다. 브라우저 가드(`scripts/publish-guard.js`)와 Claude Code 훅이 막지만, 이 규칙은 가드에 의존하지 않고 지킨다. 가드·훅·`.playwright/cli.config.json`·`.claude/settings.json`을 약화하거나 우회하지 않는다(`--config`, `attach`, 다른 브라우저 도구로 편집기 조작 금지). 작업을 마치면 "게시는 사용자가 직접 한다"고 알린다.

## 쓰는 것

- 브라우저 제어는 공식 `playwright-cli`다. 명령 사용법은 `.claude/skills/playwright-cli/SKILL.md`를 따르고 여기에 복제하지 않는다.
- 편집 동작은 `scripts/imweb.mjs`(호출 한 번 = CLI 2회, 출력 한 줄)다. 위젯 좌표를 스크린샷으로 추정하지 않는다.

## 시작

1. `npx playwright-cli open https://<사이트>/admin/design` 실행. 로그인 화면이면 사용자에게 열린 창에서 직접 로그인하도록 요청한다(비밀번호·쿠키를 받거나 저장하지 않는다). 로그인 상태는 `.playwright-cli/profile`에 남는다.
2. 편집기 팝업(동시 접속 안내, 기능 안내)이 있으면 닫는다.
3. 이동 후 `beforeunload` 대화상자가 뜨면 `dialog-dismiss`로 머문다.

## 작업 범위

- 편집은 **복제한 테스트 페이지**에서만 한다. 없으면 페이지 목록에서 대상 페이지 ⋮ → 복제로 만든다(사용자가 허용한 경우). 원본·운영 페이지는 수정하지 않는다.
- 삭제는 같은 세션에서 `copy-paste`로 만든 위젯(또는 문구가 `PoC…`인 위젯)에만 동작한다. 원본 위젯은 지우지 않는다.
- 위젯 추가는 "복사 후 붙여넣기"를 쓴다. 위젯 패널(+)에서 추가하면 첫 섹션(헤더형 영역)에 들어가 공통 영역을 건드릴 수 있어 쓰지 않는다. 드래그 앤 드롭은 동작하지 않았다.
- 이미지 교체, 레이아웃 이동은 검증하지 않았다.

## 동작

| 동작 | 명령 | 확인된 결과 |
| --- | --- | --- |
| 페이지 이동 | `node scripts/imweb.mjs goto-page '{"title":"다른 페이지"}'` | 좌측 트리 항목 클릭, 상단 제목으로 확인. 같은 이름이 여럿이면 `"index":N` |
| 텍스트 수정 | `node scripts/imweb.mjs edit-text '{"find":"현재 문구","text":"새 문구"}'` | 더블클릭 → 문단 선택 → 입력. 문단 하나 단위 |
| 위젯 추가 | `node scripts/imweb.mjs copy-paste '{"find":"위젯 안의 문구"}'` | 같은 섹션 끝에 복사본 추가, 새 위젯 ID(`created`) 반환 |
| 위젯 삭제 | `node scripts/imweb.mjs delete '{"find":"위젯 안의 문구","which":"last"}'` | 우클릭 → 삭제 → 확인, 위젯 ID 소멸로 확인 |
| 반복 검증 | `sh scripts/poc-repeat.sh "<테스트 페이지>" "<다른 페이지>" "PoC … 1" 3` | 5개 단계 × N회 |

각 명령은 `{"ok":true,…}`를 출력한다. `ok:false`나 `Error`면 멈추고 상태를 `snapshot`/`screenshot`으로 확인한 뒤 계속한다.

## 편집기 구조(확인한 것)

- 편집기 전체가 최상위 문서 하나이고, 상단 바·좌측 패널·우클릭 메뉴는 `design-mode-magnet`의 open Shadow DOM 안이다(Playwright 로케이터가 통과한다).
- 위젯은 `[id^=text_w…]`, 섹션은 `.section_wrap`이다. 편집기 오버레이가 포인터 이벤트를 가로채 `click <ref>`가 실패한다. 좌표 기반 `page.mouse`를 쓰며 좌표는 DOM `getBoundingClientRect`에서 얻는다(`imweb-ops.js`).
- 텍스트 위젯 DOM에는 편집 모드용 0×0 사본이 함께 있다. 크기가 있는 요소를 쓴다.
- 좌측 페이지 트리 패널이 열려 있으면 캔버스가 밀리므로 위젯 조작 전에 닫는다(스크립트가 처리).
- 편집 내용은 다른 페이지로 이동했다 돌아와도 유지된다. 변경이 생기면 상단 버튼 이름이 '게시완료'에서 '게시하기'로 바뀐다(둘 다 가드 대상). 운영 반영 여부는 게시 동작을 하지 않아 확인하지 못했다.

## 정리

브라우저를 닫으면 로그인 세션이 사라지므로 사용자가 작업 종료를 알릴 때만 `npx playwright-cli close`로 닫는다. 복제 테스트 페이지는 지우지 않고 사용자에게 알린다.
