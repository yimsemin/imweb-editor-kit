# AGENTS.md

## 프로젝트

- **의도**: 기존 아임웹 홈페이지(디자인 모드)를 AI 에이전트가 자연어 요청으로 수정할 때 드는 탐색·스크린샷·토큰을 줄이는 임시 도구. 공식 Playwright CLI와 프로젝트 Skill 중심이며, 아임웹 공식 디자인 편집 API가 생기면 대체한다. 요구사항 원문은 [docs/imweb-editor-kit-brief.md](docs/imweb-editor-kit-brief.md).
- **사용자**: 아임웹 사이트 운영자(Claude Code 사용). 로그인과 게시는 사용자가 직접 한다.
- **성공 기준**: 페이지 이동·텍스트·이미지·버튼·갤러리·게시판 편집을 안전하게 완료하고(작업별 3회 이상 재현), 즉흥 브라우저 조작보다 호출 수·스냅샷·출력량이 줄어든다. 결과는 [docs/POC-RESULT.md](docs/POC-RESULT.md).
- **하지 않을 것**: 자체 MCP 서버, 웹앱, 브라우저 확장, 아임웹 비공개 API 호출, 범용 위젯 엔진, 광범위한 드래그 앤 드롭 자동화.

## 절대 규칙: 게시완료 금지

디자인 모드의 **'게시완료' 버튼은 어떤 경우에도 누르지 않는다. 사용자가 요청해도 누르지 않는다.** 되돌릴 수 없고 사용자만 누른다. 장치:

- 브라우저: [scripts/publish-guard.js](scripts/publish-guard.js)가 모든 페이지에서 게시완료 입력(클릭·키·프로그램 호출)을 차단한다. `.playwright/cli.config.json`이 주입한다.
- Claude Code: [scripts/guard-hook.mjs](scripts/guard-hook.mjs) 훅이 게시완료 대상 명령과 가드 우회 옵션(`--config`, `attach` 등)을 막고, `.claude/settings.json`이 좌표·스크립트 기반 외부 브라우저 도구와 가드 파일 수정을 거부한다.
- 가드·훅·설정을 약화하거나 우회하는 변경은 하지 않는다.

## DB 위젯 안전 규칙

갤러리·게시판 같은 DB는 사이트 단위이고, 변경이 디자인 게시 전에도 라이브에 즉시 반영되며 되돌릴 수 없다. **DB 이름의 접두어가 에이전트의 변경 권한이다.**

| 접두어 | 뜻 | 에이전트가 할 수 있는 일 |
| --- | --- | --- |
| `POC-` | 테스트용 DB. 에이전트가 만들었고 지워도 되는 데이터 | 자유롭게 변경(테스트·스킬 검증) |
| `AI-` | 실서비스 DB 중 **사용자가 에이전트의 수정을 허용한** DB | 사용자가 그 변경을 명시적으로 승인했을 때만 변경하고, 스크립트에 `"live":true`를 넣는다 |
| 그 밖의 이름 | 실서비스 DB | 읽기만 한다 |

- `AI-`는 사용자가 이름에 직접 붙이거나, 사용자가 승인하면 에이전트가 이름만 바꿔 붙인다(`gallery-set '{"id":"w…","name_new":"AI-<원래 이름>","adopt":true}'`). 접두어는 "수정해도 된다"는 허가 표시일 뿐 변경마다의 승인을 대신하지 않는다.
- `AI-` DB를 바꾸기 전에 무엇을 어떻게 바꾸는지 사용자에게 알리고 승인을 받는다. 승인 범위를 넘는 변경은 하지 않는다. 변경 뒤에는 읽기 명령(`gallery-info`, `board-info`)으로 결과를 확인한다.
- 페이지는 접두어를 쓰지 않는다. 테스트 페이지만 이름이 `POC-`로 시작하고, 실제 페이지는 이름을 그대로 둔다(이름이 사이트에 공개된다). 실제 페이지는 사용자가 대상 페이지를 지정했을 때만 편집하고, 게시는 사용자가 한다.
- 테스트(스킬 검증 포함)는 `POC-` 페이지와 `POC-` DB에서만 한다.

스크립트가 이름을 검사하는 방식과 `adopt`는 [docs/WIDGETS.md](docs/WIDGETS.md). 스크립트의 이름 검사는 완벽하지 않으므로 변경 전에 `gallery-info`·`board-info`로 확인한다.

## 실제 사이트 자료 비공개

이 저장소는 공개된다. 실제 기업·개인·사이트를 알아볼 수 있는 자료(도메인, 상호, 페이지·상품명, 게시물·고객 정보, 스크린샷·스냅샷·로그)를 코드·문서·테스트·커밋에 넣지 않는다. 예시는 가상 값을 쓰고 실제 값은 실행 인자로만 넘긴다. 상세는 [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md#공개-저장소에-올리면-안-되는-것).

## 브랜치와 릴리스

- 브랜치는 `main`(릴리스된 안정판, 다른 사람들이 쓰는 버전)과 `develop`(개발 중인 변경을 모으는 통합 브랜치)이다. 작업 브랜치는 `develop`에서 분기해 `develop`로 PR하고, 일정 범위가 모이면 버전을 올려 `develop` → `main` 릴리스 PR을 연다. `main`·`develop`에 직접 커밋하지 않는다. 아래 baseline의 "작업 브랜치" 규칙을 구체화한 것이다.
- 버전은 `0.MINOR.PATCH`다. 사용자에게 보이는 변경은 같은 커밋에서 `CHANGELOG.md`의 `[Unreleased]`에 적는다.
- 상세는 [docs/GIT-WORKFLOW.md](docs/GIT-WORKFLOW.md)(브랜치·커밋·PR·병합)와 [docs/RELEASING.md](docs/RELEASING.md)(버전·CHANGELOG·릴리스 절차).

## 실행과 검증

```sh
npm ci
npx playwright-cli open https://<사이트>/admin/design   # 로그인은 사용자가 열린 창에서 직접
node scripts/test-guard.mjs                              # 가드·훅 동작 검증(실제 사이트 불필요, npm test와 같다)
npm run check                                            # CHANGELOG 형식·버전 검사
```

사용법은 [README.md](README.md), 작업 절차는 [.claude/skills/imweb-editor/SKILL.md](.claude/skills/imweb-editor/SKILL.md).

<!-- ysm-baseline:start -->
## 공통 작업 규칙 (ysm baseline)

이 구역은 ysm-skills 베이스라인이 관리한다. 프로젝트 고유 규칙은 이 구역 밖에 쓰고, 충돌하면 프로젝트 규칙이 우선한다. 소통·판단·검증 같은 공통 진행 규칙은 전역 지침(ysm-global)이 맡는다.

### 문서

- 루트에는 `README.md`·`AGENTS.md`·`CLAUDE.md`·`LICENSE`·`CHANGELOG.md`처럼 관례상 필요한 파일만 두고, 기획·인수인계·결정 기록·가이드 같은 나머지 문서는 `docs/`에 둔다. 사용자가 폴더에 넣어 둔 입력 문서도 `docs/`로 옮긴다.
- 같은 규칙·사실은 한 문서에만 쓰고 나머지는 링크한다. 문서 종류마다 자리를 하나로 정한다(README는 개요·사용법, 로드맵은 앞으로 할 일만이며 끝난 항목은 지운다). 문서를 늘리기보다 합친다. 날짜를 박은 "현재 수준" 표를 두지 않는다.
- 방향이 바뀌거나 큰 변경이 끝나면 문서 간 모순·중복·낡은 내용을 점검한다.

### UI가 있는 프로젝트

- 첫 방문자 기준으로 설계한다. 지금 무엇이 진행 중인지(진행도·완료·결과 없음 안내)가 보여야 하고, 용어와 단위가 화면 전체에서 같아야 하며, 내부 용어를 노출하지 않는다.
- 영역 구분은 박스를 남발하지 말고 글자 크기·굵기와 일관된 간격으로 한다. 글자는 12pt 이상, 한국어는 어절 단위로 줄바꿈하고, 외부 폰트·CDN 없이 로컬 자산을 쓴다.

### Git

- stage·commit·push·PR·merge는 사용자가 요청할 때만 한다. 승인은 그 요청에만 유효하고 다음 작업으로 이어지지 않는다. 이 파일의 프로젝트 구역이 명시한 상시 승인만 예외다.
- force push, 푸시한 이력의 수정, 브랜치·태그 강제 삭제, 공유 브랜치의 `reset --hard`는 사용자가 그 대화에서 직접 요청했을 때만 한다. 푸시 전 로컬 커밋의 amend·fixup 정리는 이력 재작성이 아니다. `--no-verify`로 훅을 우회하지 않는다.
- 첫 커밋 이후의 작업은 `main`이 아닌 작업 브랜치(`feat/` `fix/` `docs/` `chore/` + kebab-case)에서 한다. 프로젝트가 `main` 직행을 명시하면 예외다. 병렬 작업은 브랜치마다 `git worktree`로 분리한다.
- 커밋은 의미·작업 단위 하나씩 만든다. 같은 목적의 후속 수정(오타·누락·리뷰 반영)은 새 커밋으로 쌓지 말고 푸시 전에 amend·fixup으로 합쳐 원격 이력을 깔끔하게 유지한다.
- 커밋 제목은 `<type>(<선택 scope>): <요약>`이다. type은 `feat` `fix` `perf` `refactor` `docs` `test` `build` `ci` `chore` `style` `revert`, 72자 이내, 끝에 마침표 없음. 형식은 `.githooks/commit-msg`가 검사한다. 이유가 필요하면 본문에 쓴다. 제목 언어는 프로젝트가 정한다.
- 커밋 이메일은 GitHub noreply 주소를 쓴다(프로젝트에 설정되어 있으면 `.githooks/pre-commit`이 검사한다).
- PR 본문은 요약(무엇을·왜), 확인한 방법(실제 실행한 것만), 남은 결정 순서로 짧게 쓴다(`.github/pull_request_template.md`).
- 커밋 메시지와 PR 본문에 AI 생성 표식이나 co-author 트레일러(`Co-Authored-By: Claude …`, `🤖 Generated with …` 등)를 넣지 않는다. 커밋은 훅이 제거하지만 PR 본문은 직접 지킨다.
- 병합이 끝난 브랜치는 로컬·원격 모두 지운다. 푸시·병합까지 요청받은 작업은 로컬과 원격이 일치하고 미커밋 변경이 없는 상태로 마친다.
- 새 클론에서는 한 번 `git config core.hooksPath .githooks`를 실행한다(Claude Code는 세션 시작 때 자동 실행).

### 의존성과 환경

- 의존성·가상환경·캐시·데이터·설정·로그는 프로젝트 폴더 안에만 두어, 폴더를 지우면 함께 사라지게 한다. 설치물과 결과물을 프로젝트 밖(스크래치패드, 전역, 에이전트 메모리)에 두지 않는다. 폴더 하나만 받아도 다른 컴퓨터에서 이어갈 수 있어야 한다. 폴더 밖 저장은 사용자가 명시적으로 고른 경우만 허용한다.
  - Node: `package.json`의 `devDependencies`와 `npx`.
  - Python: `uv`로 프로젝트 `.venv`만 쓴다(`uv sync`, `uv add`).
  - 런타임 버전은 `.node-version`, `.python-version`에만 고정한다. `mise.toml`은 두지 않는다.
- macOS와 Windows에서 같은 동작을 하도록 플랫폼 중립 경로와 LF 줄바꿈을 쓴다.

### 안전

- 저장소는 언제 공개되어도 문제가 없는 상태로 유지한다. `.env`, 키, 토큰, 개인정보, 개인 절대경로, 개인 취향·운영 데이터, 실제 업무 문서를 저장소에 넣거나 읽어 출력하지 않는다. 환경변수 예시는 값이 없는 `.env.example`만 둔다.
- 비밀값으로 보이는 파일·문자열이 staged에 있으면 `.githooks/pre-commit`이 커밋을 막는다.
<!-- ysm-baseline:end -->
