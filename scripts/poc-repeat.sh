#!/bin/sh
# 복제 테스트 페이지에서 이동·텍스트 수정·위젯 추가·삭제를 N회 반복해 재현성을 확인한다.
# 사용: sh scripts/poc-repeat.sh "<테스트 페이지 이름>" "<다른 페이지 이름>" "<현재 문구>" [횟수]
#   예: sh scripts/poc-repeat.sh "<복제 테스트 페이지 이름>" "<다른 페이지 이름>" "PoC 테스트 문구 1" 3
# 문구는 "PoC …"로 시작해야 한다(delete 안전장치). 브라우저 세션이 편집기에 열려 있어야 한다.
set -u
page="$1"; other="$2"; prev="$3"; n="${4:-3}"
base="${prev% *}"; num="${prev##* }"
pass=0; fail=0
for i in $(seq 1 "$n"); do
  num=$((num + 1)); new="$base $num"
  echo "== 반복 $i/$n"
  for step in \
    "goto-page {\"title\":\"$other\"}" \
    "goto-page {\"title\":\"$page\"}" \
    "edit-text {\"find\":\"$prev\",\"text\":\"$new\"}" \
    "copy-paste {\"find\":\"$new\"}" \
    "delete {\"find\":\"$new\",\"which\":\"last\"}"; do
    op="${step%% *}"; args="${step#* }"
    out="$(node scripts/imweb.mjs "$op" "$args" 2>&1)"
    if echo "$out" | grep -q '"ok":true'; then pass=$((pass + 1)); echo "PASS $op"; else fail=$((fail + 1)); echo "FAIL $op: $out"; fi
  done
  prev="$new"
done
echo "합계: PASS $pass / FAIL $fail"
[ "$fail" -eq 0 ]
