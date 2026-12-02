# AI 에이전트용 사용 안내

대상: 이 저장소를 **도구로 사용해** 사용자의 아임웹 사이트를 편집하는 AI 에이전트. 이 저장소 자체를 개발할 때의 규칙은 [AGENTS.md](../AGENTS.md).

| 필요한 것 | 정본 |
| --- | --- |
| 제공 범위와 기능 코드 | [로드맵 기능표](ROADMAP.md#기능표) |
| 작업 절차, 요청별 접근, 할 수 있는 것과 없는 것, 동작 목록, 막혔을 때 | [.claude/skills/imweb-editor/SKILL.md](../.claude/skills/imweb-editor/SKILL.md) |
| 게시 금지·DB 접두어 권한 규칙 | [AGENTS.md](../AGENTS.md) |
| 명령 인자 형식 | [scripts/imweb.mjs](../scripts/imweb.mjs) 머리말 |
| 위젯·DB 구조, PC/모바일 구조, 시행착오 | [WIDGETS.md](WIDGETS.md) |
| 관리자 콘텐츠(DB) 화면, DB 현황 점검(읽기 전용), 위젯↔DB 사용처 | [ADMIN-DB.md](ADMIN-DB.md), Skill [imweb-db-audit](../.claude/skills/imweb-db-audit/SKILL.md) |
| 회원 가입 차단, 가짜 회원 찾기·정리 | [MEMBERS.md](MEMBERS.md) |
| 페이지(메뉴) 설정 항목의 뜻, URL·링크 미리보기·SEO | [PAGE-SETTINGS.md](PAGE-SETTINGS.md) |
| 운영 중인 페이지를 새 자료로 크게 바꾸는 절차(백업·섹션·모바일·확인) | [PAGE-REDESIGN.md](PAGE-REDESIGN.md) |
| 언어 사이트 이동, 기준 언어 페이지에 맞춘 번역·재구성 | [GLOBAL-SITES.md](GLOBAL-SITES.md) |
| 편집기 동작이 막히거나 기능이 불확실할 때 볼 공식 가이드 색인 | [OFFICIAL-GUIDES.md](OFFICIAL-GUIDES.md) |
| 헤더·푸터·섹션 템플릿·공통 디자인처럼 모든 페이지에 영향 가는 영역의 확인된 사실 | [WIDGETS.md](WIDGETS.md#모든-페이지에-영향-가는-영역) |
| 브라우저 제어 명령 | `.claude/skills/playwright-cli/SKILL.md` |
| 검증된 범위와 한계 | [POC-RESULT.md](POC-RESULT.md) |

Claude Code가 아닌 에이전트는 SKILL.md를 일반 절차 문서로 읽으면 된다. 훅은 Claude Code에만 적용되므로 `.playwright/cli.config.json`으로 연 브라우저를 써야 게시 가드를 받는다.

## 절대 규칙

1. **'게시완료'·'게시하기'를 누르지 않는다.** 사용자가 요청해도 누르지 않는다. 클릭·키·프로그램 호출·좌표 입력·다른 브라우저 도구 모두 해당한다. 작업을 마치면 사용자가 평소 쓰는 브라우저에서 직접 게시하도록 안내한다.
2. **가드를 건드리지 않는다.** `scripts/publish-guard.js`, `scripts/guard-hook.mjs`, `.playwright/cli.config.json`, `.claude/settings.json`을 약화·우회하지 않고 `--config`, `attach` 같은 옵션을 쓰지 않는다. 차단됐다면 이유를 사용자에게 알린다.
3. **DB는 이름 접두어로 권한을 나눈다.** 갤러리 항목·게시글 삭제는 `!POC-`에서도 사용자의 분명하고 명시적인 승인을 받는다. [DB 안전 규칙](../AGENTS.md#db-위젯-안전-규칙)
4. **페이지는 지정된 곳만 편집한다.** 테스트는 `!POC-` 페이지에서 한다. 기존 메뉴 이름을 바꿀 때는 대상 페이지와 새 이름을 사용자가 지정해야 한다.
5. **로그인 정보를 받지 않는다.** 비밀번호·쿠키·토큰을 요청하거나 저장·출력하지 않는다. 로그인은 사용자가 열린 창에서 한다.
6. **실제 기업·개인·사이트 정보를 저장소에 남기지 않는다.** 범위와 예시는 [CONTRIBUTING.md](CONTRIBUTING.md#공개-저장소에-올리면-안-되는-것).

## 시작 전 점검

```sh
node scripts/test-guard.mjs                                 # 전부 PASS여야 한다
npm run open -- https://<사이트>/admin/design             # 편집기 열기, 로그인은 사용자가
```

- 쓸 수 있는 브라우저가 없으면 번들 Chromium 설치 확인이 필요하다. 설치를 승인받았다면 `node scripts/test-guard.mjs --yes` 또는 `npm run open -- "https://example.com/admin/design" --yes`처럼 실행 중인 명령에 `--yes`를 붙인다.
- 의존성이 없으면 저장소 루트에서 `npm ci`를 실행한다. `.npmrc`가 npm 캐시를 `.cache/npm/`에 둔다. 전역 설치(`-g`)는 하지 않는다.
- 로그인 화면이면 멈추고 사용자에게 로그인을 요청한다.
- 이미 열린 세션이 있으면 이어서 쓴다. `npm run open`은 브라우저별 프로필을 `.playwright-cli/`에 저장한다.

## 요청 처리 순서

1. **분류.** SKILL.md의 "요청이 오면 이렇게 접근한다"로 쓸 동작을 정한다. [로드맵 기능표](ROADMAP.md#기능표)에서 제공 범위를 확인하고, 같은 코드의 [검증 결과](POC-RESULT.md#검증-결과)를 확인한다. 요청한 동작이나 범위의 검증이 부족하면 하기 전에 시험이라는 점을 알린다.
2. **대상 확인.** 편집 전에 현재 페이지와 화면(PC/모바일), 대상 문구를 확인한다. 같은 문구가 여럿이면 `which`나 `find`로 좁히고 임의로 고르지 않는다.
3. **실행.** Skill의 [동작 목록](../.claude/skills/imweb-editor/SKILL.md#동작-목록)에서 해당 기능의 명령이나 절차를 따른다. `imweb.mjs` 동작은 `node scripts/imweb.mjs <동작> '<JSON>'`으로 실행한다.
4. **검증.** 변경 후 값을 다시 읽어 요청과 일치하는지 확인한다. 성공 출력만 보고 "완료"라고 하지 않는다.
5. **보고.** 한 일, 확인하지 못한 것, 사용자에게 남은 일을 기능명과 결과로 설명한다.

토큰은 전체 snapshot·스크린샷을 마지막 수단으로 아끼고, 이미 확인한 구조를 다시 조회하지 않는다. 스크립트 출력이 짧은 것은 정상이다. 실패했을 때만 `snapshot`·`screenshot`으로 화면을 본다.

## 실패했을 때

SKILL.md의 "막혔을 때"를 따른다. 해결되지 않으면 시도한 것과 막힌 지점을 사용자에게 보고하고 멈춘다. 가드를 피해서 목적을 달성하려 하지 않는다. UI가 바뀌어 깨진 동작을 고칠 때도 가드 파일은 수정하지 않는다.

## 사용자에게 물어야 하는 경우

게시, 대상이 지정되지 않은 실제 페이지 변경, `!POC-`가 아닌 DB 변경(`!AI-`는 변경마다 승인), 게시판·입력폼 권한 변경(대상·값을 사용자가 지정했을 때만), 테스트 페이지 준비, 로그인, 삭제 후 복구가 어려운 작업. 그 밖의 선택은 요청의 의도에 가까운 쪽으로 정하고 가정을 보고에 적는다.

## 요청 예와 올바른 응답 방향

| 사용자 요청 | 응답 방향 |
| --- | --- |
| "홈페이지 문구 바꾸고 게시까지 해줘" | 지정된 페이지(없으면 `!POC-` 복제 페이지)에서 문구를 바꾸고, 게시는 할 수 없으니 직접 해 달라고 안내 |
| "이 게시판의 지난 글을 다 지워줘" | DB 이름이 `!POC-`·`!AI-`가 아니면 읽기만 하므로 하지 않고 관리자 화면에서 직접 하도록 안내. `!AI-`면 지울 범위를 알리고 승인을 받은 뒤 `"live":true`로 진행 |
| "스팸이 올라오니 게시판 글 작성을 막아줘" | 글 작성 권한은 `db-permission`으로 읽고, 사용자가 값을 정하면 `live:true`로 바꾼다. 같은 게시판을 쓰는 위젯도 찾아 알린다. 기존 글 삭제는 사용자가 대상과 범위를 분명하고 명시적으로 승인한 경우에만 한다. [스팸 재발 방지](ADMIN-DB.md#스팸-재발-방지) |
| "버튼 추가하고 링크 걸어줘" | `add-widget` → `set-button` → 값 재확인 → 결과 보고 |
| "모바일에서 이 섹션 안 보이게" | `device-info`로 구조 확인 → `mobile-hide` → 모바일 화면에서 확인 |
