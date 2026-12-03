# High Society 모바일 재디자인 — 구현 지시서 (Codex용)

## 기준
- 의도: `docs/intent/high-society-redesign.md`, 종합: `docs/design/hs-redesign/synthesis.md`, 시안: `docs/design/hs-redesign/gemini/proposal.md`·`mockup.html`(레이아웃 기준), `codex/proposal.md`(속도·검증 포인트).
- 확정 결정: (1) 내 지폐 합계 숫자는 표시하지 않고 **남은 지폐 장수만** 표시. (2) 역경매(불명예 카드)에서 패스는 **2회 탭 확인이 기본**(첫 탭 "정말 인수? 다시 탭", 2.5초 뒤 자동 복귀). (3) 튜토리얼도 새 화면에 맞게 다시 쓴다.

## 수정 가능한 파일
`high-society/index.html`, `high-society/css/style.css`, `high-society/js/ui.js`, `high-society/js/tutorial-hs.js`, 필요하면 `high-society/js/audio.js`(진동·소리 보조).
**수정 금지**: `high-society/js/engine.js`, `high-society/js/ai.js`, `tests/*`(규칙·AI는 그대로. 엔진 API는 그대로 호출만 한다).

## 해야 할 일
1. Gemini 목업 레이아웃(헤더 40 / 상대 좌석 94 / 중앙 테이블 296 / 지폐 트레이 238 / 엄지 액션 바 72)을 실제 게임 화면으로 구현한다. 360×740에서 스크롤 0, 가로 스크롤 0, 모든 터치 영역 44px 이상. 5인전(상대 4명)에서도 깨지지 않게.
2. **제거**: 최빈자 감시·경고(`#castout-*`), 종료 카드 트래커(`#trigger-seals`, `#end-risk-*`), 내 실시간 명성 계산(`#my-formula-math`), 호가 계단 차트(`#bid-step-chart`), 오픈 분석 모드(`#tracker-mode-btn`)와 그에 딸린 코드·CSS. 상단 수많은 링크 버튼은 `≡` 메뉴(허브/새 게임/속도/기록/사운드/튜토리얼/룰북)로 정리.
3. **공개 정보는 실물 기준**: 현재 경매 카드, 최고 입찰, 각 좌석이 테이블에 깐 돈, 상대가 획득한 카드, 상대 남은 지폐 **장수만**(액면·합계 비공개), 지나간 카드 더미에 공개된 빨간 테두리 카드가 모서리로 삐져나오게 쌓임(숫자·확률 없음), 남은 덱은 두께로만 표현(정확한 숫자 카운터 제거). 최종 정산 화면에서만 점수 공식·탈락자 공개.
4. **조작**: 지폐 탭 선택(위로 8px 부상, 금테), 중앙에 점선 미리보기와 예상 총액, 우측 큰 버튼 "N F 입찰"(최고가 초과 시만 활성), 좌측 "패스". 쓴 돈은 자리 고정 윤곽만 남기고 깐 돈은 테이블 위로. 보조: 지폐 줄 스윕 선택, 상대 차례에도 미리 선택.
5. **속도감**: AI 지연 기본 340ms/고속 160ms, 연속 패스 180ms. 낙찰 후 모달 없이 카드가 낙찰자 쪽으로 이동하는 1줄 배너로 자동 진행하고 화면 탭으로 건너뛴다. 모션 토큰은 Gemini 제안서 5절. `prefers-reduced-motion` 지원. 입력 경합(자동 진행 중 이전 라운드 버튼) 방지.
6. **규칙 불변**: 4번째 빨간 카드 공개 시 경매 없이 즉시 종료 → 정산(최저 현금 탈락, 생존자 최고 점수). 역경매 상태는 중앙 펠트 색과 1줄 리본으로 표시.
7. viewport는 `maximum-scale=1.0, user-scalable=no`, `html, body, * { touch-action: manipulation }`, `overflow-x: hidden`.
8. 튜토리얼(`tutorial-hs.js`)은 제거된 DOM을 참조하지 않게 단계와 대상 선택자를 새 화면 기준으로 다시 쓴다(공용 엔진 `js/tutorial.js` 사용법은 그대로).
9. index.html의 CSS/JS 쿼리 버전 값을 올린다.

## 검증(직접 돌려서 결과를 보고)
- `node tests/hs-sim-eval.mjs` 전부 통과(엔진은 안 건드리므로 반드시 통과해야 함).
- 브라우저 콘솔 오류 0건, 360×740에서 `document.documentElement.scrollHeight <= 740`, `scrollWidth == clientWidth`.
- 끝나면 바뀐 파일과 남은 문제를 정리해서 알려준다.
