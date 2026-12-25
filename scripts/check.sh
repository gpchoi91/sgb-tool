#!/bin/bash
# 올리기 전 점검. 하나라도 틀리면 오류(1)로 끝난다. 설치할 것은 없다(node, git만 씀).
cd "$(dirname "$0")/.." || exit 1
exec node scripts/check.mjs
