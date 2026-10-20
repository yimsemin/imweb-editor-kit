<!-- 릴리스 PR(develop -> main). 제목: `chore: release v<버전>`. 절차는 docs/RELEASING.md -->

<!-- 본문은 이 버전의 CHANGELOG 섹션(한 줄 요약 + 절)을 그대로 붙인다. -->

## 확인한 방법

- [ ] `npm test`
- [ ] `npm run check` (package.json 버전 = CHANGELOG 최신 릴리스)
- [ ] `[Unreleased]`에서 옮긴 항목을 읽고 같은 이야기를 두 번 하는 항목을 합쳤다
- [ ] 실제 사이트·페이지·DB 이름이 문서·CHANGELOG에 없다

## 병합 뒤 할 일

- [ ] `v<버전>` 태그와 GitHub Release 생성
- [ ] `main`을 `develop`에 반영
