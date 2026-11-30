# imweb-editor-kit

AI 에이전트(Claude Code 등)가 **아임웹 디자인 모드**에서 기존 홈페이지를 수정할 때 드는 탐색·스크린샷·토큰을 줄이는 **임시 도구**다. 공식 [Playwright CLI](https://playwright.dev/agent-cli/introduction), 에이전트용 Skill, 소규모 스크립트로 이루어져 있다.

> **비공식 프로젝트다.** 아임웹(Imweb)과 제휴·후원 관계가 없다. 아임웹 편집기의 화면 구조를 읽어 동작하므로 아임웹 UI가 바뀌면 깨질 수 있다. 아임웹이 공식 디자인 편집 API를 제공하면 이 프로젝트는 그쪽으로 대체되고 종료된다([수명](docs/ABOUT.md#언제까지-유지되나)).

> **게시 버튼('게시완료'·'게시하기')은 에이전트가 누르지 못하게 막혀 있다.** 게시는 항상 사람이 직접 한다.

## 무엇을 하나

"소개 문구를 …로 바꿔줘", "이 페이지에 버튼을 추가하고 링크를 걸어줘" 같은 자연어 요청을 에이전트가 편집 명령과 작업 절차로 처리한다.

## 기능 현황

**페이지와 메뉴**

| 기능 | 할 수 있는 일 |
| --- | --- |
| 페이지 찾기·이동 | 메뉴 이름으로 페이지를 열고 현재 페이지를 확인합니다. |
| 페이지 표시·SEO 설정 | 기존 페이지의 메뉴 이름을 비롯해 URL·검색 제목과 설명·링크 미리보기·메뉴 숨김·검색 차단을 읽고 바꿉니다. [페이지 설정](docs/PAGE-SETTINGS.md) |
| 페이지 추가·복제 백업 | 편집기에서 페이지를 만들거나 디자인을 복제합니다. 별도 갤러리에 데이터까지 복사하는 백업은 개발 예정입니다. [복제 절차](docs/PAGE-REDESIGN.md#2-백업하고-시작한다) |

**페이지 안의 일반 위젯과 섹션**

| 기능 | 할 수 있는 일 |
| --- | --- |
| 텍스트 위젯 편집 | 페이지 디자인의 문구 전체나 문단 하나, HTML, 글자 크기·색·정렬·굵기를 바꿉니다. |
| 이미지 위젯 편집 | 이미지 위젯에 사진 파일을 올립니다. |
| 버튼 위젯 편집 | 버튼의 문구·링크·스타일·색·크기·정렬을 바꿉니다. |
| 일반 위젯 찾기·추가·복사·삭제 | 문구나 이미지 주소로 위젯을 찾고, 빈 페이지에도 위젯을 추가합니다. 같은 편집 화면에서 복사하고, 이 도구가 만든 위젯을 삭제할 수 있습니다. |
| 본문 섹션 구성 | 빈 섹션과 모바일 전용 섹션을 만들고, 섹션을 복사하거나 순서를 바꿉니다. 삭제는 이 도구가 만든 섹션에 적용합니다. [섹션 작업](docs/PAGE-REDESIGN.md#3-섹션을-만든다) |
| PC·모바일 디자인 맞추기 | PC 섹션을 모바일에서 숨기거나 되살리고 모바일 전용 콘텐츠를 편집합니다. [모바일 편집](docs/WIDGETS.md#pc와-모바일) |
| 콘텐츠 블록과 일반 위젯 설정 | 풀 배너 슬라이드를 추가하고, 일부 위젯의 설정 입력칸을 바꾸거나 DB에 연결되지 않은 코드 위젯을 사용합니다. |

**DB 콘텐츠와 연결된 위젯**

| 기능 | 할 수 있는 일 |
| --- | --- |
| 갤러리 이미지 편집 | 항목을 읽고, 허용된 갤러리의 이미지를 추가·교체하거나 제목·설명·순서를 바꿉니다. 항목 삭제는 테스트 갤러리도 사용자가 분명하고 명시적으로 승인해야 합니다. [DB 작업](docs/WIDGETS.md#db-작업-명령) |
| 갤러리 연동 | 위젯이 읽는 갤러리를 변경해 PC·모바일 또는 복제 페이지에서 공유합니다. [갤러리 공유](docs/WIDGETS.md#db를-pc모바일이-함께-쓰는-법) |
| 게시글 작성·수정·삭제 | 글을 읽고 작성하며, 기존 글의 제목을 바꾸거나 본문 끝에 내용을 추가하고 이미지를 교체합니다. 글 삭제는 테스트 게시판도 사용자가 분명하고 명시적으로 승인해야 합니다. [DB 작업](docs/WIDGETS.md#db-작업-명령) |
| DB 위젯 배치·표시 | 갤러리·게시판·입력폼 위젯을 추가하고, 갤러리 표시 설정 화면을 엽니다. |
| DB 현황·이름 관리 | 어떤 위젯이 어느 DB를 쓰는지 확인하고, 지원하는 종류의 DB 이름을 변경합니다. [관리자 DB 안내](docs/ADMIN-DB.md) |
| 게시판·입력폼 권한 변경 | 게시판의 목록·읽기·글 작성·댓글 권한과 입력폼 제출 권한을 확인하고, 사용자 승인 후 변경합니다. [권한 안내](docs/ADMIN-DB.md#스팸-재발-방지) |

**공통 영역과 언어 사이트**

| 기능 | 할 수 있는 일 |
| --- | --- |
| 기존 언어 사이트 이동·페이지 맞추기 | 언어 사이트를 전환하고, 기준 페이지를 읽어 번역하거나 섹션을 다시 구성합니다. [언어 사이트 작업](docs/GLOBAL-SITES.md) |

**실행과 안전 확인**

| 기능 | 할 수 있는 일 |
| --- | --- |
| 게시 차단 | 에이전트의 게시 입력을 차단합니다. 게시는 직접 합니다. [안전 장치](#안전-장치) |
| 게시 후 공개 페이지 확인 | 방문자 화면의 문구·깨진 이미지·가로 넘침을 확인합니다. 링크 검사는 옵션으로 실행합니다. [게시한 뒤 확인](#게시한-뒤-확인) |
| 편집기 열기·브라우저 선택 | 설치된 브라우저로 편집기를 엽니다. 로그인은 직접 합니다. [시작하기](#시작하기) |
| 편집 동작 반복 검증 | 테스트 페이지와 DB를 써서 일부 편집 동작을 반복 실행하고 전체 결과를 집계합니다. [편집 동작 확인](#편집-동작이-여전히-되는지-확인) |
| 시험 변경 복원 | 작업 시작 때 게시 전 변경이 없었고 도구가 만든 시험 변경만 남았다면 복원 절차를 따릅니다. [복원 조건](AGENTS.md#임시-변경-복원) |

### 효율

같은 3건(문구 수정, 위젯 추가, 방금 추가한 위젯 삭제)을 즉흥 브라우저 조작과 비교하면 호출 22→6회, 스크린샷 판독 7→0회, 출력 약 78,000자→148자였다. 표본이 작아 일반화하지 않는다. 검증 결과와 한계는 [docs/POC-RESULT.md](docs/POC-RESULT.md).

## 누구를 위한 것인가

- 아임웹 사이트를 운영하며 Claude Code 같은 코딩 에이전트로 수정 작업을 맡기려는 사람.
- 에이전트가 아임웹 편집기를 다루는 방법이 필요한 사람. 에이전트용 안내는 [docs/FOR-AGENTS.md](docs/FOR-AGENTS.md).

맞지 않는 경우: 주문·회원·상품 같은 운영 데이터 작업. 공식 AI Toolkit과의 역할 구분은 [docs/ABOUT.md](docs/ABOUT.md#왜-만들었나).

## 시작하기

필요한 것: Node.js 24, 아임웹 관리자 계정. 브라우저는 Chrome·Brave·Edge 중 설치된 것을 이 순서로 자동으로 쓰고, 모두 없으면 이 프로젝트 폴더 안에만 Chromium을 설치합니다(설치 전에 확인을 받으며, 폴더를 지우면 함께 사라집니다).

```sh
git clone https://github.com/yimsemin/imweb-editor-kit.git
cd imweb-editor-kit
npm ci
npm test        # 게시 차단 장치와 게시 후 확인 검증, 모든 항목이 PASS여야 한다(실제 사이트 불필요, 브라우저가 없으면 설치 여부를 묻는다)
```

1. 이 폴더에서 에이전트를 연다. Claude Code는 프로젝트 Skill `imweb-editor`와 `playwright-cli`를 자동으로 읽는다. 다른 에이전트는 [AGENTS.md](AGENTS.md)와 [docs/FOR-AGENTS.md](docs/FOR-AGENTS.md)를 먼저 읽게 한다.
2. 편집기를 연다. **로그인은 열린 브라우저 창에서 직접 한다.** 비밀번호를 에이전트에 알려주지 않는다. 이 도구 전용 프로필을 쓰므로 새 컴퓨터·새 클론·다른 브라우저에서는 처음 한 번 로그인해야 한다(언어 사이트는 따로).
   ```sh
   npm run open -- https://<내 사이트>/admin/design
   ```
   `npx playwright-cli open`으로 직접 열면 브라우저 선택과 프로필 분리가 적용되지 않는다. 브라우저를 지정하려면 `--browser=chrome|brave|edge|bundled`.
3. 에이전트에게 요청한다. 처음에는 **`!POC-` 복제 테스트 페이지에서** 시험하고, 실제 페이지는 대상 페이지를 지정해 요청한다.
   > 예: "'테스트 페이지'로 이동해서 소개 문구를 '새 문구'로 바꿔줘."
4. 결과를 편집기에서 확인하고, 마음에 들면 **직접 '게시하기'를 누른다.**

직접 실행할 수도 있다. 전체 명령과 인자는 [scripts/imweb.mjs](scripts/imweb.mjs) 머리말에 있다.

```sh
node scripts/imweb.mjs goto-page '{"title":"테스트 페이지"}'
node scripts/imweb.mjs edit-text '{"find":"현재 문구","text":"새 문구"}'
```

작업이 끝나도 브라우저는 닫지 않는다. 닫으면 로그인 세션이 사라진다.

### 게시한 뒤 확인

게시한 페이지가 방문자에게 제대로 보이는지 확인한다. 로그인하지 않은 새 브라우저로 열고 읽기만 한다.

```sh
node scripts/check-live.mjs https://<사이트>/<페이지> --expect="새 문구" --absent="옛 문구" --links
```

`--shots`를 붙이면 PC·모바일 화면 그림을 `.playwright-cli/live/`에 남긴다.

### 편집 동작이 여전히 되는지 확인

아임웹 화면이 바뀌면 동작이 깨질 수 있다. 편집기를 연 상태에서 `!POC-` 테스트 페이지를 대상으로 반복 검사를 실행한다. 확인 범위는 [검증 결과](docs/POC-RESULT.md#검증-결과)에 있다.

```sh
node scripts/verify.mjs --page="!POC-<용도>" --repeat=3
```

갤러리·게시판 검사 옵션(`--gallery=`·`--board-url=`)은 `!POC-` DB에서 시험 항목을 만들고 지운다. 에이전트는 사용자가 삭제 범위를 분명하고 명시적으로 승인한 경우에만 이 옵션을 사용한다. 끝나면 테스트 페이지에 게시 전 변경이 남는다. [삭제 승인 규칙](AGENTS.md#db-위젯-안전-규칙)

## 안전 장치

| 위험 | 장치 |
| --- | --- |
| 에이전트가 실수로 게시 | 브라우저 안에서 게시 입력(클릭·키·프로그램 호출)을 차단하는 [scripts/publish-guard.js](scripts/publish-guard.js), Claude Code 훅 [scripts/guard-hook.mjs](scripts/guard-hook.mjs), 우회 옵션 거부 설정 |
| 운영 데이터 변경 | DB 변경은 라이브에 **즉시** 반영되고 되돌릴 수 없어 이름 접두어로 권한을 나눈다: `!POC-` 테스트용, `!AI-` 사용자가 수정을 허용한 DB(변경마다 승인), 그 밖은 읽기만([규칙](AGENTS.md#db-위젯-안전-규칙)). 실제 페이지는 사용자가 지정한 곳만 편집하고 게시는 사람이 한다 |
| 비밀·실사이트 자료 유출 | 로그인은 사람이 직접. 세션은 `.playwright-cli/`에 저장되며 Git에서 제외. 실제 기업·개인·사이트 정보는 저장소에 올리지 않는다([규칙](docs/CONTRIBUTING.md#공개-저장소에-올리면-안-되는-것)) |

차단 방식과 한계는 [docs/ABOUT.md](docs/ABOUT.md#안전-모델과-한계).

## 문서 안내

| 문서 | 내용 | 주 독자 |
| --- | --- | --- |
| [docs/ABOUT.md](docs/ABOUT.md) | 목적, 만든 이유, 유지 기간, 의도, 활용 방식, 안전 모델 | 사람 |
| [docs/FOR-AGENTS.md](docs/FOR-AGENTS.md) | 에이전트가 이 도구를 쓰는 절차, 판단 기준, 금지 사항 | AI 에이전트 |
| [.claude/skills/imweb-editor/SKILL.md](.claude/skills/imweb-editor/SKILL.md) | 작업 절차와 확인된 편집기 구조(Claude Code Skill) | AI 에이전트 |
| [docs/WIDGETS.md](docs/WIDGETS.md) | 위젯 종류, DB 구조, PC/모바일 구조, 시행착오 | 둘 다 |
| [docs/ADMIN-DB.md](docs/ADMIN-DB.md) | 관리자 콘텐츠(DB) 화면, DB 현황 점검, 위젯과 DB의 짝 | 둘 다 |
| [docs/MEMBERS.md](docs/MEMBERS.md) | 회원 가입 차단, 가짜 회원 찾기·정리 | 둘 다 |
| [docs/PAGE-SETTINGS.md](docs/PAGE-SETTINGS.md) | 페이지(메뉴) 설정 항목의 뜻과 요청별 설정(URL·링크 미리보기·SEO) | 둘 다 |
| [docs/PAGE-REDESIGN.md](docs/PAGE-REDESIGN.md) | 운영 중인 페이지를 새 자료로 크게 바꾸는 절차(백업·섹션·모바일·확인) | 둘 다 |
| [docs/GLOBAL-SITES.md](docs/GLOBAL-SITES.md) | 언어 사이트 이동, 번역·재구성, 디자인 복제와 갤러리 공유 | 둘 다 |
| [docs/OFFICIAL-GUIDES.md](docs/OFFICIAL-GUIDES.md) | 편집기 동작이 막히거나 기능이 불확실할 때 볼 아임웹 공식 가이드 색인 | 둘 다 |
| [docs/POC-RESULT.md](docs/POC-RESULT.md) | 기능별 검증 기록과 효율 비교 | 기여자·AI 에이전트 |
| [docs/ROADMAP.md](docs/ROADMAP.md) | 기능 목록, 개발 후보와 남은 검증 | 기여자·AI 에이전트 |
| [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) | 기여·이슈 방법, 자료 공개 주의 | 사람 |
| [docs/GIT-WORKFLOW.md](docs/GIT-WORKFLOW.md) | 브랜치 모델(`main`), 커밋·PR·병합 규칙 | 사람·AI 에이전트 |
| [docs/RELEASING.md](docs/RELEASING.md) | 버전, CHANGELOG 작성 기준, 릴리스 절차 | 사람·AI 에이전트 |
| [CHANGELOG.md](CHANGELOG.md) | 버전별 변경 이력 | 사람 |
| [AGENTS.md](AGENTS.md) | 이 저장소를 개발하는 에이전트용 규칙 | AI 에이전트 |

## 구성

| 경로 | 역할 |
| --- | --- |
| `.claude/skills/imweb-editor/` | 아임웹 작업 절차 Skill |
| `.claude/skills/imweb-db-audit/` | DB 현황 점검(읽기 전용) Skill |
| `.claude/skills/playwright-cli/` | 공식 Playwright Skill(`playwright-cli install --skills`로 설치) |
| `.playwright/cli.config.json` | 영구 프로필과 게시 차단 스크립트 주입 설정 |
| `scripts/imweb.mjs`, `scripts/imweb-ops.js`, `scripts/imweb-board.js` | 편집 동작 본체 |
| `scripts/publish-guard.js`, `scripts/guard-hook.mjs` | 게시 차단 |
| `scripts/verify.mjs` | 편집 동작 반복 검증(실제 사이트 필요) |
| `scripts/check-live.mjs` | 게시 후 공개 페이지 확인(읽기 전용) |
| `scripts/open.mjs`, `scripts/browser.mjs` | 편집기용 브라우저 선택·열기(`npm run open`), 번들 Chromium 설치 |
| `scripts/test-guard.*`, `scripts/test-live.mjs` | 차단 장치·게시 후 확인 자동 검증(`npm test`, PR마다 `.github/workflows/ci.yml`이 실행) |
| `scripts/release-check.mjs` | CHANGELOG 형식·버전 검사(`npm run check`) |

## 라이선스

[MIT](LICENSE). 버전은 [CHANGELOG](CHANGELOG.md)를 따른다.
