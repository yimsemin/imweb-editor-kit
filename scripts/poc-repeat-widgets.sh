#!/bin/sh
# 복제 테스트 페이지에서 이미지·버튼 위젯 추가·설정·복사·삭제를 N회 반복해 재현성을 확인한다.
# 사용: sh scripts/poc-repeat-widgets.sh "<기준 위젯 문구>" "<이미지 파일>" [횟수]
#   예: sh scripts/poc-repeat-widgets.sh "PoC 테스트 문구 4" .playwright-cli/poc-test-image.png 3
# 편집기에서 복제 테스트 페이지가 열려 있어야 한다. 만든 위젯은 모두 지운다.
set -u
near="$1"; file="$2"; n="${3:-3}"
pass=0; fail=0
run() {  # 설명, 명령... → 결과 JSON 을 $out 에 담고 ok:true 면 PASS
  label="$1"; shift
  out="$(node scripts/imweb.mjs "$@" 2>&1)"
  if echo "$out" | grep -q '"ok":true'; then pass=$((pass + 1)); echo "PASS $label"; else fail=$((fail + 1)); echo "FAIL $label: $out"; fi
}
idof() { echo "$out" | grep -o '"created":"[^"]*' | head -1 | cut -d'"' -f4; }
for i in $(seq 1 "$n"); do
  echo "== 반복 $i/$n"
  run "이미지 추가" add-widget "{\"type\":\"image\",\"near\":\"$near\"}"; img="$(idof)"
  [ -n "$img" ] || { echo "중단: 이미지 ID 없음"; break; }
  run "이미지 업로드" set-image "{\"id\":\"$img\",\"file\":\"$file\"}"
  run "버튼 추가" add-widget "{\"type\":\"button\",\"near\":\"$near\"}"; btn="$(idof)"
  [ -n "$btn" ] || { echo "중단: 버튼 ID 없음"; break; }
  run "버튼 문구·링크" set-button "{\"id\":\"$btn\",\"text\":\"PoC 버튼 $i\",\"url\":\"https://example.com/poc$i\"}"
  run "이미지 복사" copy-paste "{\"id\":\"$img\"}"; cp="$(idof)"
  [ -n "$cp" ] && run "복사본 삭제" delete "{\"id\":\"$cp\"}"
  run "버튼 삭제" delete "{\"id\":\"$btn\"}"
  run "이미지 삭제" delete "{\"id\":\"$img\"}"
done
echo "합계: PASS $pass / FAIL $fail"
[ "$fail" -eq 0 ]
