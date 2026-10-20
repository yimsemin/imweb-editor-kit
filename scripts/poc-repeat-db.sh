#!/bin/sh
# 새로 만든 비공개 DB(갤러리·게시판)와 페이지 속성을 N회 반복해 재현성을 확인한다.
# 사용: sh scripts/poc-repeat-db.sh <갤러리 위젯 ID> "<게시판 미리보기 URL>" "<테스트 페이지 메뉴명>" <이미지1> <이미지2> [횟수]
#   예: sh scripts/poc-repeat-db.sh w2026… "https://<사이트 도메인>/62?preview_mode=1" "복제 테스트 페이지" a.png b.png 3
# 갤러리·게시판은 'POC-…' 또는 '이름 없는 …#N' 로 시작하는 DB 에서만 동작한다(imweb-ops.js 의 안전장치).
# 끝나면 갤러리 이미지 개수와 게시판 글 개수가 시작 때와 같아야 한다.
set -u
gid="$1"; url="$2"; page="$3"; img1="$4"; img2="$5"; n="${6:-3}"
pass=0; fail=0
run() {
  label="$1"; shift
  out="$(node scripts/imweb.mjs "$@" 2>&1)"
  if echo "$out" | grep -q '"ok":true'; then pass=$((pass + 1)); echo "PASS $label"; else fail=$((fail + 1)); echo "FAIL $label: $(echo "$out" | head -3)"; fi
}
count() { echo "$out" | grep -o "\"$1\":[0-9]*" | head -1 | cut -d: -f2; }

run "갤러리 정보" gallery-info "{\"id\":\"$gid\"}"; start_items="$(count items)"
for i in $(seq 1 "$n"); do
  echo "== 반복 $i/$n"
  run "갤러리 추가" gallery-add "{\"id\":\"$gid\",\"file\":\"$img1\"}"
  run "갤러리 교체·제목" gallery-set "{\"id\":\"$gid\",\"replace\":[{\"index\":0,\"file\":\"$img2\"}],\"title\":\"반복 $i\",\"body\":\"설명 $i\"}"
  run "갤러리 삭제" gallery-set "{\"id\":\"$gid\",\"remove\":[0]}"
  run "글 작성" board-write "{\"url\":\"$url\",\"subject\":\"POC 반복 $i\",\"body\":\"본문 $i\",\"image\":\"$img1\"}"; idx="$(echo "$out" | grep -o '"idx":"[0-9]*' | cut -d'"' -f4)"
  [ -n "$idx" ] || { echo "중단: 글 ID 없음"; fail=$((fail + 1)); break; }
  run "글 수정·이미지 교체" board-edit "{\"url\":\"$url\",\"idx\":\"$idx\",\"subject\":\"POC 반복 $i (수정)\",\"image\":\"$img2\",\"replaceImage\":true}"
  run "글 삭제" board-delete "{\"url\":\"$url\",\"idx\":\"$idx\"}"
  run "페이지 제목 변경" page-settings "{\"title\":\"$page\",\"set\":{\"page_title\":\"POC 제목 $i\",\"description\":\"설명 $i\"}}"
done
run "갤러리 정보(종료)" gallery-info "{\"id\":\"$gid\"}"; end_items="$(count items)"
[ "$start_items" = "$end_items" ] && echo "OK 갤러리 이미지 수 유지($end_items)" || { echo "FAIL 갤러리 이미지 수 $start_items -> $end_items"; fail=$((fail + 1)); }
echo "합계: PASS $pass / FAIL $fail"
[ "$fail" -eq 0 ]
