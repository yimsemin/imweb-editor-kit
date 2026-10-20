# Git 작업 규칙

이 저장소의 브랜치·커밋·PR·병합 규칙이다. 버전과 릴리스 노트 작성은 [릴리스 규칙](RELEASING.md)이 소유한다. 공통 베이스라인(`AGENTS.md`의 ysm baseline)과 겹치는 내용은 그쪽이 기준이고, 이 문서는 이 저장소의 브랜치 모델과 절차를 더한다.

원격 이력은 작업·의미 단위 커밋이 그대로 읽히는 상태여야 한다. 그래서 **푸시 전에 정리하고, 푸시한 뒤에는 이력을 고치지 않는다.**

## 브랜치 모델

| 브랜치 | 역할 | 갱신 방법 |
| --- | --- | --- |
| `main` | 릴리스된 버전. 다른 사람들이 받아 쓰는 안정판이고 GitHub 기본 브랜치다 | 릴리스 PR(`develop` → `main`)로만. 직접 커밋하지 않는다 |
| `develop` | 개발 중인 변경을 모으는 통합 브랜치. 모든 작업 브랜치가 여기서 분기하고 여기로 병합된다 | 작업 PR로만. 직접 커밋하지 않는다 |
| 작업 브랜치 | 한 작업 한 브랜치 | `develop`에서 분기, `develop`로 PR, 병합 뒤 삭제 |

- 작업 브랜치 이름은 `feat/<주제>`, `fix/<주제>`, `docs/<주제>`, `chore/<주제>`(주제는 kebab-case 2~4단어)다. 다음 버전을 목표로 하는 큰 작업은 이름에 목표 버전을 넣을 수 있다(`feat/0.2.0-block-edit`).
- `main`·`develop`에 직접 커밋하지 않는다. 사용자가 사소한 즉시 수정을 명시적으로 요청한 경우만 예외다.
- `develop`에 일정 범위가 모이면 버전을 올려 `main`으로 릴리스 PR을 연다([릴리스 규칙](RELEASING.md)).

## 병렬 작업과 충돌 방지

- 한 브랜치는 한 작업과 한 책임자만 쓴다. 다른 PC나 에이전트가 같은 브랜치를 동시에 수정하지 않는다.
- **병렬 작업은 브랜치마다 `git worktree`로 분리한다.** 작업 디렉터리를 공유하면 한 세션의 변경이 다른 세션의 커밋에 섞인다.
  ```sh
  git worktree add ../imweb-editor-kit-wt/<주제> -b <type>/<주제> develop
  git worktree remove ../imweb-editor-kit-wt/<주제>   # 병합 뒤
  ```
  같은 디렉터리를 공유해야 하면 커밋 직전에 `git branch`와 `git status`로 확인한다.
- 시작 전에 `git status --short --branch`로 브랜치와 원격 차이를 확인한다. 기존 변경은 임의로 `reset`·`clean`·`stash`하거나 지우지 않는다.
- 작업 브랜치는 최신 `develop`에서 분기하고, `develop`가 움직이면 브랜치에서 `git rebase develop`로 따라간다. 충돌은 브랜치에서 푼다. 브랜치끼리 서로 병합하지 않는다.

## 커밋

- **의미·작업 단위로 하나씩** 만든다. 관련 없는 변경을 한 커밋에 섞지 않고, 한 작업을 여러 조각으로 흩뿌리지도 않는다.
- 같은 목적의 후속 수정(오타·누락·리뷰 반영)은 새 커밋으로 쌓지 않는다. 직전 커밋이면 `git commit --amend`, 그 앞 커밋이면 `git commit --fixup <sha>`로 만든 뒤 푸시 전에 `git rebase -i --autosquash`로 합친다.
- 제목은 `<type>(<선택 scope>): <소문자 명령형 영어 요약>`이다. type은 `feat` `fix` `perf` `refactor` `docs` `test` `build` `ci` `chore` `style` `revert`, 72자 이내, 끝에 마침표 없음. 이유가 필요하면 본문(한국어 가능)에 "왜"를 쓴다. `.githooks/commit-msg`가 형식을 검사하고 AI 표식·co-author 트레일러를 제거한다.
- 사용자에게 보이는 변경은 같은 커밋에서 `CHANGELOG.md`의 `## [Unreleased]`도 고친다. 내부 변경(`refactor` `docs` `test` `build` `ci` `chore`)은 고치지 않는다. 기준은 [릴리스 규칙](RELEASING.md).
- 커밋마다 `npm test`(가드 검증)와 `npm run check`(CHANGELOG·버전 검사)가 통과하는 상태여야 한다.
- 커밋 이메일은 GitHub noreply 주소만 쓴다. 비밀값·실제 사이트 자료는 넣지 않는다([공개 금지 항목](CONTRIBUTING.md#공개-저장소에-올리면-안-되는-것)).

## 푸시와 PR

- 푸시 전에 `git log --oneline origin/develop..HEAD`로 커밋이 의미 단위인지 보고, `fixup!`·`wip` 커밋이 남았으면 정리한다. 그다음 `npm test`와 `npm run check`를 실행한다.
- 작업 브랜치는 책임자가 한 명이므로 PR 전·중에 정리한 뒤 `git push --force-with-lease`를 쓸 수 있다. `main`과 `develop`에는 쓰지 않는다.
- PR 제목은 커밋 제목 형식이고, 본문은 `.github/pull_request_template.md`의 항목(요약 · 사용자에게 보이는 변화 · 확인한 방법 · 남은 결정)을 채운다. "왜"는 커밋 본문이, "사용자에게 보이는 변화"는 CHANGELOG 항목이 소유하므로 같은 내용을 세 번 쓰지 않는다. "확인한 방법"에는 실제로 실행한 명령만 적는다.
- 릴리스 PR은 `.github/PULL_REQUEST_TEMPLATE/release.md`를 쓴다(`?template=release.md`).
- 커밋 메시지와 PR 본문에 AI 생성 표식이나 co-author 트레일러를 넣지 않는다.

## 병합

- **작업 PR(`develop`로): rebase merge.** 정리된 커밋이 그대로 `develop`에 남는다. squash merge는 쓰지 않는다(커밋 본문의 "왜"가 사라진다).
- **릴리스 PR(`develop` → `main`): merge commit.** 릴리스 지점을 이력에 남긴다.
- 병합 뒤 작업 브랜치를 로컬·원격 모두 지운다. rebase merge는 커밋 해시가 바뀌어 `git branch -d`가 거부하므로 내용이 `develop`에 들어갔는지 확인한 뒤 `-D`를 쓴다. 백업용 브랜치·태그는 목적을 다하면 지우고 원격에는 올리지 않는다.
- 다음은 병합 전에 사용자에게 먼저 알린다: 게시 차단 장치(`publish-guard.js`, `guard-hook.mjs`, `.playwright/cli.config.json`, `.claude/settings.json`)·훅·CI 변경, DB 안전장치 변경, 대량 삭제·파일 이동이 핵심인 변경.

## 핫픽스

`main`에 긴급 수정이 필요하면 `fix/<주제>` 브랜치를 `main`에서 만들어 `main`으로 PR하고(merge commit), 사용자에게 보이는 수정이면 patch 버전으로 릴리스한다. 병합 뒤 `main`을 `develop`에 다시 병합해 두 브랜치를 맞춘다.

## AI 에이전트 권한

에이전트는 `develop`에서 작업 브랜치나 워크트리를 만들거나 바꿀 수 있다. stage와 commit은 사용자가 요청한 경우에만 한다. push, PR 생성, merge(작업 병합과 릴리스 병합 포함), 브랜치 삭제, 태그 push, GitHub Release 생성, 저장소 설정 변경은 각각 명시적 요청이 필요하며 한 번의 승인이 다음 작업으로 이어지지 않는다.

하지 않는 것:

- 사용자의 명시적 요청 없이 이력을 재작성하거나 `main`·`develop`에 force push한다.
- 저장소를 공개로 전환한다(제안은 할 수 있다).
- 되돌리기 어려운 작업(브랜치 강제 삭제, 태그 삭제, 공유 ref에 `reset --hard`)을 확인 없이 한다.
- 훅을 `--no-verify`로 우회한다.

## 이력 재작성

`main`·`develop`과 공유 브랜치의 force push와 이력 재작성은 **사용자가 그 대화에서 명시적으로 요청했을 때만** 한다. 푸시 전 로컬 커밋의 amend·autosquash·정리는 재작성이 아니다. 재작성하기 전에 백업(브랜치·태그 또는 `git bundle`)을 만들고, 끝나면 최종 트리가 의도와 같은지 확인한 뒤 백업과 이전 객체를 지운다. 백업 브랜치·태그는 원격에 올리지 않는다. 원격에 남으면 지우려던 정보가 그대로 남는다.
