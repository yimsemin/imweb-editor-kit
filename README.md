# imweb-editor-kit

기존 아임웹 홈페이지의 디자인 모드를 AI 에이전트(Claude Code)가 자연어 요청으로 수정할 때, 화면 캡처와 반복 클릭을 줄이기 위한 임시 도구다. 공식 [Playwright CLI](https://playwright.dev/agent-cli/introduction), 프로젝트 Skill, 소규모 스크립트로 구성된다. 아임웹 공식 디자인 편집 API가 생기면 대체한다.

**'게시완료'(변경이 있으면 '게시하기') 버튼은 에이전트가 누르지 못하게 막혀 있다. 게시는 항상 사용자가 직접 한다.**

현재 상태와 한계는 [docs/POC-RESULT.md](docs/POC-RESULT.md), 요구사항 원문은 [docs/imweb-editor-kit-brief.md](docs/imweb-editor-kit-brief.md).

## 준비

Node.js 24와 Chrome이 필요하다.

```sh
npm ci
node scripts/test-guard.mjs   # 모든 항목 PASS면 차단 장치 정상(npm test와 같다)
```

## 사용

1. 이 폴더에서 Claude Code를 연다. 프로젝트 Skill `imweb-editor`와 공식 `playwright-cli` Skill이 자동으로 보인다.
2. 편집기를 연다. 로그인은 열린 Chrome 창에서 직접 한다(로그인 상태는 `.playwright-cli/profile`에 저장되며 Git에 포함되지 않는다).
   ```sh
   npx playwright-cli open https://<사이트>/admin/design
   ```
3. 에이전트에게 요청한다. 예: "복제 테스트 페이지 페이지의 소개 문구를 …로 바꿔줘". 편집은 복제한 테스트 페이지에서만 하도록 한다.
4. 직접 실행할 수도 있다.
   ```sh
   node scripts/imweb.mjs goto-page '{"title":"다른 페이지"}'
   node scripts/imweb.mjs edit-text '{"find":"현재 문구","text":"새 문구"}'
   node scripts/imweb.mjs copy-paste '{"find":"위젯 안의 문구"}'
   node scripts/imweb.mjs delete '{"find":"위젯 안의 문구","which":"last"}'   # copy-paste로 만든 위젯만
   node scripts/imweb.mjs add-widget '{"type":"image","near":"위젯 안의 문구"}'
   node scripts/imweb.mjs set-image '{"id":"w…","file":"경로.png"}'
   node scripts/imweb.mjs set-button '{"id":"w…","text":"문구","url":"https://…"}'
   sh scripts/poc-repeat.sh "복제 테스트 페이지" "다른 페이지" "PoC 테스트 문구 1" 3
   sh scripts/poc-repeat-widgets.sh "PoC 테스트 문구 1" 경로.png 3
   ```
   갤러리·게시판·페이지 속성 동작과 안전 수칙은 [docs/WIDGETS.md](docs/WIDGETS.md)에 있다. 갤러리·게시판은 사이트 DB를 바꾸고 디자인 게시 전에도 즉시 반영되므로, 새로 만든 비공개 DB에서만 쓴다.
5. 작업이 끝나도 브라우저는 닫지 않는다. 닫으면 로그인 세션이 사라져 다시 로그인해야 한다. 사용자가 닫으라고 할 때만 `npx playwright-cli close`.

## 구성

| 경로 | 역할 |
| --- | --- |
| `.claude/skills/imweb-editor/SKILL.md` | 아임웹 작업 절차와 확인된 편집기 구조 |
| `.claude/skills/playwright-cli/` | 공식 Playwright Skill(`playwright-cli install --skills`로 설치) |
| `.playwright/cli.config.json` | 영구 프로필과 게시 차단 스크립트 주입 설정 |
| `scripts/publish-guard.js` | 브라우저 안에서 게시 버튼 입력을 차단 |
| `scripts/guard-hook.mjs` | Claude Code 훅: 게시 대상 명령과 가드 우회 옵션 차단 |
| `scripts/imweb.mjs`, `scripts/imweb-ops.js`, `scripts/imweb-board.js` | 이동·텍스트·위젯(이미지·버튼·갤러리·게시판) 추가·이미지 업로드·버튼 설정·삭제, 갤러리 이미지, 게시판 글, 페이지 속성 |
| `scripts/poc-repeat*.sh` | 텍스트·이동 / 이미지·버튼 / 갤러리·게시판·페이지 속성 반복 검증 |
| `docs/WIDGETS.md` | 위젯 종류, DB 구조, 안전 수칙, 페이지 속성, 시행착오 |
| `scripts/test-guard.*` | 차단 장치 자동 검증 |

개발 규칙은 [AGENTS.md](AGENTS.md).
