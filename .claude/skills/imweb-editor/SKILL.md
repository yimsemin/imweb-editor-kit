---
name: imweb-editor
description: 아임웹 디자인 모드(/admin/design)에서 페이지 이동, 텍스트 수정, 이미지·버튼·텍스트 위젯 추가, 이미지 교체, 버튼 문구·링크 설정, 위젯 삭제를 공식 Playwright CLI와 scripts/imweb.mjs로 수행한다. 아임웹 홈페이지 편집·디자인 수정 요청에 쓴다.
---

# imweb-editor

## 절대 규칙

**'게시완료' / '게시하기' 버튼은 누르지 않는다. 사용자가 요청해도 누르지 않는다.** 되돌릴 수 없고 사용자만 누른다. 브라우저 가드(`scripts/publish-guard.js`)와 Claude Code 훅이 막지만, 이 규칙은 가드에 의존하지 않고 지킨다. 가드·훅·`.playwright/cli.config.json`·`.claude/settings.json`을 약화하거나 우회하지 않는다(`--config`, `attach`, 다른 브라우저 도구로 편집기 조작 금지). 작업을 마치면 "게시는 사용자가 직접 한다"고 알린다.

## 쓰는 것

- 브라우저 제어는 공식 `playwright-cli`다. 명령 사용법은 `.claude/skills/playwright-cli/SKILL.md`를 따르고 여기에 복제하지 않는다.
- 편집 동작은 `scripts/imweb.mjs`(호출 한 번 = CLI 2회, 출력 한 줄)다. 위젯 좌표를 스크린샷으로 추정하지 않는다.

## 시작

1. `npx playwright-cli open https://<사이트>/admin/design` 실행. 로그인 화면이면 사용자에게 열린 창에서 직접 로그인하도록 요청한다(비밀번호·쿠키를 받거나 저장하지 않는다). 로그인 상태는 브라우저가 열려 있는 동안만 유지된다.
2. 편집기 팝업(동시 접속 안내, 기능 안내)이 있으면 닫는다.
3. 이동 후 `beforeunload` 대화상자가 뜨면 `dialog-dismiss`로 머문다.

## 작업 범위

- 편집은 **복제한 테스트 페이지**에서만 한다. 없으면 페이지 목록에서 대상 페이지 ⋮ → 복제로 만든다(사용자가 허용한 경우). 원본·운영 페이지는 수정하지 않는다.
- 삭제는 같은 세션에서 `add-widget`/`copy-paste`로 만든 위젯(또는 문구가 `PoC…`인 위젯)에만 동작한다. 원본 위젯은 지우지 않는다.
- 드래그 앤 드롭은 동작하지 않았다. 레이아웃 이동(위치·크기 조절)은 검증하지 않았다.
- 위젯은 **섹션 단위**로 쌓인다. 추가할 때 같은 섹션에 있는 기존 위젯을 `near`로 지정한다.

## 동작

| 동작 | 명령 | 확인된 결과 |
| --- | --- | --- |
| 페이지 이동 | `node scripts/imweb.mjs goto-page '{"title":"다른 페이지"}'` | 좌측 트리 항목 클릭, 상단 제목으로 확인. 같은 이름이 여럿이면 `"index":N` |
| 텍스트 수정 | `node scripts/imweb.mjs edit-text '{"find":"현재 문구","text":"새 문구"}'` | 더블클릭 → 문단 선택 → 입력. 문단 하나 단위 |
| 위젯 추가 | `node scripts/imweb.mjs add-widget '{"type":"image","near":"같은 섹션 위젯의 문구 또는 ID"}'` | `type`: `image` `button` `text` `hr`. 새 위젯 ID(`created`)와 섹션을 반환 |
| 이미지 넣기·교체 | `node scripts/imweb.mjs set-image '{"id":"w…","file":"경로.png"}'` | 빈 이미지 위젯과 기존 이미지 모두 가능. jpg·jpeg·png·gif·svg |
| 버튼 설정 | `node scripts/imweb.mjs set-button '{"id":"w…","text":"문구","url":"https://…"}'` | 문구·URL 중 하나만 줘도 된다 |
| 위젯 복사 | `node scripts/imweb.mjs copy-paste '{"id":"w…"}'` 또는 `{"find":"문구"}` | 같은 섹션 끝에 복사본 추가. 이미지·버튼·텍스트 모두 가능 |
| 위젯 삭제 | `node scripts/imweb.mjs delete '{"id":"w…"}'` | 우클릭 → 삭제 → 확인. 이 세션에서 만든 위젯만 |
| 반복 검증 | `sh scripts/poc-repeat.sh …` / `sh scripts/poc-repeat-widgets.sh …` | 텍스트·이동 / 이미지·버튼 |

각 명령은 `{"ok":true,…}`를 출력한다. `ok:false`나 `Error`면 멈추고 상태를 `snapshot`/`screenshot`으로 확인한 뒤 계속한다. 이미지·버튼·텍스트 위젯 모두 위젯 ID는 `w2026…` 형태다.

## 위젯 추가의 동작 방식

위젯 패널(+)로 추가하면 새 위젯이 **현재 보이는 위치와 무관한 섹션**(헤더형 첫 섹션이나 하단 내비 섹션)에 들어갈 수 있다. 확인한 결과 버튼은 본문에, 이미지는 다른 섹션에 들어간 적이 있다. 그래서 `add-widget`은 추가 후 섹션을 확인하고, 목표 섹션이 아니면 **복사 → 목표 섹션 위젯에 붙여넣기 → 원본 삭제**로 옮긴다(결과의 `moved`). 사용자가 직접 패널(+)을 쓰거나 스크립트 없이 추가하면 공통 영역에 들어가지 않았는지 확인한다.

## 편집기 구조(확인한 것)

- 편집기 전체가 최상위 문서 하나이고, 상단 바·좌측 패널·우클릭 메뉴는 `design-mode-magnet`의 open Shadow DOM 안이다(Playwright 로케이터가 통과한다).
- 위젯은 바깥 `[doz_type=widget]`(id `w2026…`) 안에 `text_w…`, `img_w…` 같은 안쪽 요소가 있다. 섹션은 `.section_wrap`, 첫 섹션은 `.section_first`다. 편집기 오버레이가 포인터 이벤트를 가로채 `click <ref>`가 실패한다. 좌표 기반 `page.mouse`를 쓰며 좌표는 DOM `getBoundingClientRect`에서 얻는다(`imweb-ops.js`).
- 텍스트 위젯 DOM에는 편집 모드용 0×0 사본이 함께 있다. 크기가 있는 요소를 쓴다.
- 좌측 페이지 트리 패널이 열려 있으면 캔버스가 밀리므로 위젯 조작 전에 닫는다(스크립트가 처리).
- 우클릭 메뉴: 텍스트(텍스트 설정), 이미지(이미지 설정·이미지 채우기), 버튼(버튼 설정) + 애니메이션·가로 영역 확장·위젯 복사·붙여넣기·삭제.
- 이미지 파일 선택창은 CLI가 모달 상태로 가로챈다. 그래서 `set-image`는 선택창 열기 → `playwright-cli upload` → 확인 순서로 동작한다.
- 버튼 문구·URL 입력은 Tab으로 확정해야 위젯에 반영된다.
- 편집 내용(텍스트·이미지·버튼 문구·URL)은 다른 페이지로 이동했다 돌아와도 유지된다. 변경이 생기면 상단 버튼 이름이 '게시완료'에서 '게시하기'로 바뀐다(둘 다 가드 대상). 운영 반영 여부는 게시 동작을 하지 않아 확인하지 못했다.
- 이미지 업로드는 사이트 이미지 저장소에 파일을 올린다. 테스트 이미지는 올린 뒤 편집기에서 지워도 저장소에서 삭제되는지 확인하지 못했다.

## 정리

작업이 끝나도 브라우저는 닫지 않는다(닫으면 로그인 세션이 사라진다). 사용자가 닫으라고 할 때만 `npx playwright-cli close`. 복제 테스트 페이지는 지우지 않고 사용자에게 알린다.
