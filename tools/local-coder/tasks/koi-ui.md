# 작업: koi/js/ui.js 작성 (물빛 정원 화면 로직)

참고 파일 ref-lantern-ui.js(등롱 잇기 화면)를 **거의 그대로 같은 구조**로 옮겨 쓴다: IIFE, 'use strict', `$ = (id) => document.getElementById(id)` (id만 받음, '#' 붙이지 않음),
sleep, reduced, sfx(n) → window.KoiAudio.play(n) (try/catch), aiOverride·aiWeights·aiChoose(fallbackChoose: 1수 승리 있으면 그것, 아니면 무작위),
render(), select(), apply(), handleEvents(), toast(), runAI()(token 패턴 그대로), showEnd(), reset(), newGame(), practice 플래그, setup(mountSetup), 버튼 연결, syncSound, startPractice,
`window.KoiUI = { getGame, newGame, render, isBusy, startPractice, getSel: () => selPiece, setAIOverride, showStart, isRipple: () => rippleOn }`.
ME = 0(금빛 잉어, 아래쪽), AI = 1(먹빛 잉어).

## 엔진 (전역 KoiEngine)
`new KoiEngine.KoiGame({ seed })`. g.colors[r][c] (0~6), g.lotus [[r,c],[r,c]], g.pieces[p][i] = {r, c, color}, g.ripples [n0, n1], g.current, g.forced (null | 색),
g.isOver, g.winner, g.endReason ('goal'|'deadlock'), g.legalMoves() → [{piece, r, c, ripple}] 또는 [{type:'stay'}],
g.play(move) → 이벤트 [{type:'move',player,piece,from:{r,c},to:{r,c},ripple}, {type:'blocked',player,piece}, {type:'gameOver',winner,reason}].
AI: window.KoiAI.choose(g, Math.random, aiWeights).

## 화면 (index.html이 이미 있음 — 이 id만 쓴다)
- 색 이름 COLOR_NAMES = ['홍', '주황', '노랑', '초록', '하늘', '남', '보라'].
- `#board`: 처음 한 번 button.cell 49개를 만든다(r 0~6, c 0~6 순서, dataset.r, dataset.c, 클릭 → onCell(r, c)). cells[r*7+c]에 보관.
  render마다 각 칸 className = 'cell c' + colors[r][c] + (연꽃이면 ' lotus') + (갈 수 있으면 ' can') + (방금 도착 칸 ' last') + (방금 출발 칸 ' from').
  칸에 잉어가 있으면 innerHTML = `<span class="koi p${p} k${color}${고른 잉어면 ' sel'}${지정 잉어면 ' forced'}${승리 잉어면 ' win'}"></span>` 아니면 ''.
  지정 잉어 = 내 차례(또는 AI 차례)에 g.forced 색과 같은 색의 current 쪽 잉어.
- 내 차례 조작: 내 잉어 칸을 누르면 selPiece 토글(그 잉어로 가능한 수가 있을 때만; 물결 끔 상태면 ripple:false 수만, 물결 켬이면 ripple:true 수만. 단 forced가 null(첫 수)이면 ripple:false 수).
  고른 잉어의 갈 수 있는 칸(.can)을 누르면 그 수를 apply. 다른 곳은 무시.
  legalMoves가 [{type:'stay'}] 하나뿐이면 자동으로 toast('지정 잉어가 막혀 <b>제자리</b>에 머뭅니다', 1300) 후 apply({type:'stay'}).
- `#ripple-btn`: 내 차례이고 g.ripples[0] > 0 이고 g.forced !== null 일 때만 활성. 누르면 rippleOn 토글, selPiece=null, sfx('pick'), .on 클래스·aria-pressed 동기화.
  수를 두면 rippleOn=false.
- `#my-ripple`, `#opp-ripple`: '물결 ' + '💧'.repeat(n) (n=0이면 '물결 없음').
- `#forced-chip`: g.forced가 null이면 hidden=true, 아니면 hidden=false, className = 'c' + g.forced, textContent = COLOR_NAMES[g.forced].
- `#status`: 끝이면 '<b>게임 끝</b>', AI 차례면 '<b>먹빛 잉어</b> 생각 중…', 첫 수면 '<b>내 차례</b> · 아무 잉어나 앞으로', rippleOn이면 '<b>물결</b> · 아무 잉어나 고르세요',
  아니면 `<b>${COLOR_NAMES[g.forced]}</b> 잉어를 움직이세요`.
- `#opp-side`, `#my-side` 에 차례면 .turn. `#ai-label`: 학습 AI면 '🧠 학습 AI' 아니면 'AI'.
- 효과음: 'pick'(잉어/물결 고름), 'swim'(이동), 'ripple'(물결 사용 이동), 'blocked', 'win', 'lose'.
- handleEvents: move → lastTo/lastFrom 저장, ripple이면 sfx('ripple') 아니면 sfx('swim'); blocked → sfx('blocked') + toast(사람 이름 + ' 잉어가 막혀 제자리에 머뭅니다', 1300) (AI면 '먹빛', 나면 '금빛');
  gameOver → sleep 후 showEnd.
- showEnd: #end-title '🐟 승리!' | '먹빛 잉어 승리', #end-reason: goal이면 '잉어가 건너편 끝줄에 닿았어요', deadlock이면 '두 번 연달아 막혀 마지막으로 움직인 쪽이 졌어요'.
  practice가 아니면 #end-modal hidden=false. sfx win/lose. 승리 잉어 = goal일 때 끝줄에 있는 승자 잉어(render에서 .win).
- 처음 로드 시 game = new KoiGame({ seed: 1 }) 로 render만.
- mountSetup: game: 'koi', gameName: '물빛 정원', variantDefs: [].
