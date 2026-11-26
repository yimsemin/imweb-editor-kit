# imweb-editor-kit

AI 에이전트(Claude Code 등)가 **아임웹 디자인 모드**에서 기존 홈페이지를 수정할 때 드는 탐색·스크린샷·토큰을 줄이는 **임시 도구**다. 공식 [Playwright CLI](https://playwright.dev/agent-cli/introduction), 에이전트용 Skill, 소규모 스크립트로 이루어져 있다.

> **비공식 프로젝트다.** 아임웹(Imweb)과 제휴·후원 관계가 없다. 아임웹 편집기의 화면 구조를 읽어 동작하므로 아임웹 UI가 바뀌면 깨질 수 있다. 아임웹이 공식 디자인 편집 API를 제공하면 이 프로젝트는 그쪽으로 대체되고 종료된다([수명](docs/ABOUT.md#언제까지-유지되나)).

> **게시 버튼('게시완료'·'게시하기')은 에이전트가 누르지 못하게 막혀 있다.** 게시는 항상 사람이 직접 한다.

## 무엇을 하나

"소개 문구를 …로 바꿔줘", "이 페이지에 버튼을 추가하고 링크를 걸어줘" 같은 자연어 요청을 에이전트가 처리할 때, 화면을 매번 처음부터 해석하지 않고 **검증된 한 줄 명령**으로 편집한다.

## 기능 현황

목표는 아임웹 디자인 모드의 **페이지 이동, 텍스트·이미지·버튼·갤러리·게시판 편집**을 에이전트가 안전하게 끝내는 것이다. 현재 상태는 다음과 같다.

- ✅ **검증됨**: 실제 사이트의 테스트 페이지·테스트 DB에서 작업별 3회 이상 반복해 성공했다.
- ⚠️ **부분 검증**: 동작하지만 반복 검증이 없거나 일부 범위만 확인했다.
- ⬜ **미개발**: 아직 만들지 않았거나 동작하지 않았다.

| 영역 | 상태 | 현재 가능한 일 | 아직 못 하는 일 |
| --- | --- | --- | --- |
| 페이지·텍스트 | ✅ | 페이지 이동, 텍스트 수정(문단 단위 포함), 문단 정렬·글자 크기·색·굵기(`edit-style`), 텍스트 위젯의 HTML(표·사진 격자) 교체·부분 치환, 문구·이미지 주소로 위젯 찾기, 페이지 복제 백업 | 글꼴·줄 간격·밑줄 같은 그 밖의 서식(편집 툴바는 `playwright-cli`로 직접) |
| 위젯 | ✅ | 이미지·버튼·텍스트·가로선 추가(빈 새 페이지의 첫 위젯 포함), 복사, 삭제, 이미지 업로드, 버튼 문구·링크 설정, 버튼 스타일·색·크기·정렬(`set-button-style`) | 버튼 마우스 오버 색·모서리·아이콘, 다른 페이지 위젯 붙여넣기 |
| 갤러리 | ✅ | 이미지 추가·교체·삭제, 항목별 제목·설명 수정, 순서 변경 (`!POC-` 테스트 DB, 승인된 `!AI-` DB만), 항목 제목·번호 읽기 | 항목별 링크·커버 이미지, 설정창에 함께 보이지 않는 먼 항목으로 한 번에 옮기기 |
| 게시판 | ✅ | 글 작성·수정·삭제 (같은 DB 제한) | — |
| DB 현황·권한 | ⚠️ | 관리자 콘텐츠 화면 읽기, 위젯과 DB의 짝 찾기(`db-usage`), 게시판·입력폼 위젯 권한 읽기·변경(`db-permission`, 사용자 승인), 삭제 후보 이름 표시(`admin-rename.js`) | DB·게시물 삭제(사용자가 직접), 게시판 목록 이름 변경 자동화, 반복 검증(게시판 권한 6곳·테스트 입력폼 1곳에서 1회씩) |
| 페이지 설정 | ✅ | URL·제목·설명·링크 미리보기 이미지·메뉴 숨김·검색엔진 차단 등([항목 설명](docs/PAGE-SETTINGS.md)) | 접근 권한·메뉴 링크 변경, 사이트 전체 SEO 설정 |
| 글로벌(언어 사이트) | ⚠️ | `site-switch`로 언어 사이트 이동, 기준 언어 페이지를 읽어 번역·섹션 재구성, 페이지 SEO·푸터 문구 변경([절차](docs/GLOBAL-SITES.md)) | 사이트 간 섹션 복사, 언어 전환 위젯 추가, 언어 사이트 만들기 |
| PC·모바일 | ⚠️ | 화면 전환, 섹션 구조 읽기, PC 섹션을 모바일에서 숨김, 모바일 전용 섹션 추가·문구·이미지 수정 | 게시 후 실제 모바일 화면 확인 |
| 콘텐츠 블록·설정 | ⚠️ | 풀 배너 슬라이드 추가, 코드 위젯(CSS 애니메이션, DB 무관한 것만), 위젯 설정 항목 읽기, 설정 입력칸(예: 모바일 높이) 변경 | 그 밖의 블록 종류, 블록 항목 안의 편집 |
| 입력폼 | ⚠️ | 위젯 추가 | 제출, 항목 편집 |
| 헤더·푸터·섹션 템플릿·공통 디자인 | ⬜ | 읽기와 작은 시험 변경(Skill의 시험·복원 절차, 확인한 것은 [WIDGETS.md](docs/WIDGETS.md#모든-페이지에-영향-가는-영역)) | 전용 동작, 푸터·헤더 템플릿 삽입, 폰트·공통 코드 변경 |
| 쇼핑·예약·상품 | ⬜ | — | 사이트 관리에서 활성화해야 추가되는 위젯 전부 |
| 검색·출석체크 이벤트 | ⬜ | — | 추가해도 위젯이 생기지 않음 |
| 게시 후 확인 | ⚠️ | 로그인하지 않은 방문자 상태로 공개 페이지를 PC·모바일 크기에서 점검(문구, 불러오지 못한 이미지·파일, 가로 넘침, 제목·설명·링크 미리보기, 같은 사이트 링크) | 눈으로 보는 배치·디자인 판단, 로그인이 필요한 페이지 |
| 레이아웃 | ⬜ | — | 드래그 앤 드롭(동작하지 않음), 위젯 위치 이동 |

이 표가 기능 현황의 정본이다. 기능을 추가하거나 검증하면 이 표를 먼저 고친다. 게시는 어느 영역에서도 하지 않으며, 게시한 뒤의 반영은 게시 후 확인으로 점검한다. 검증 횟수와 실패 사례는 [docs/POC-RESULT.md](docs/POC-RESULT.md)에 있다.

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

아임웹 화면이 바뀌면 동작이 깨질 수 있다. 편집기를 연 상태에서 `!POC-` 테스트 페이지에 한 번에 돌린다.

```sh
node scripts/verify.mjs --page="!POC-<용도>" --repeat=3
```

갤러리·게시판까지 확인하려면 `!POC-` DB를 읽는 위젯 ID(`--gallery=`)와 미리보기 주소(`--board-url=`)를 더한다. 끝나면 테스트 페이지에 게시 전 변경이 남는다.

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
| [docs/GLOBAL-SITES.md](docs/GLOBAL-SITES.md) | 언어 사이트 이동과 기준 언어 페이지에 맞춘 번역·재구성(복사 한계, 번역 규칙, 복제 백업의 DB) | 둘 다 |
| [docs/OFFICIAL-GUIDES.md](docs/OFFICIAL-GUIDES.md) | 편집기 동작이 막히거나 기능이 불확실할 때 볼 아임웹 공식 가이드 색인 | 둘 다 |
| [docs/POC-RESULT.md](docs/POC-RESULT.md) | 검증 결과, 효율 비교, 확인하지 못한 것 | 사람 |
| [docs/ROADMAP.md](docs/ROADMAP.md) | 앞으로 지원할 후보(헤더·푸터, 팝업, 글로벌 등)와 항목을 끝낼 때 고칠 곳 | 사람·AI 에이전트 |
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
