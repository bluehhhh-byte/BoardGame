/* #08 오델로 UI — 사람 vs AI */
(function () {
  'use strict';

  const LEVELS = {
    easy:   { label: '쉬움',   persona: 'greedy',     options: { noise: 0.25 }, hint: '즉시 많이 뒤집는 수를 고르되, 가끔 실수합니다.' },
    normal: { label: '보통',   persona: 'positional', options: {},              hint: '모서리와 위치 가치를 고려해 둡니다.' },
    hard:   { label: '어려움', persona: 'minimax',    options: {},              hint: '앞수를 탐색합니다. 종반엔 끝까지 계산합니다.' }
  };
  const AI_DELAY = 650;

  const $ = (id) => document.getElementById(id);
  const el = {
    board: $('board'), turn: $('turn-label'), notice: $('notice'),
    sb: $('score-black'), sw: $('score-white'), nb: $('name-black'), nw: $('name-white'),
    sideB: $('side-black'), sideW: $('side-white'), levelLabel: $('level-label'),
    setup: $('setup-modal'), end: $('end-modal'), rules: $('rules-modal')
  };

  const state = { game: null, human: 1, level: 'normal', timer: null, last: null, flipped: [], token: 0 };

  function pickRandomMove(game) {
    const moves = game.legalMoves();
    return moves[Math.floor(Math.random() * moves.length)];
  }

  // ai.js가 없을 때만 쓰는 임시 대체(합법수 무작위)
  function chooseAiMove(game) {
    const lv = LEVELS[state.level];
    if (typeof OthelloAI !== 'undefined') {
      try {
        const m = OthelloAI.chooseMove(game, lv.persona, game.rng, lv.options);
        if (m && game.legalMoves().some((x) => x.r === m.r && x.c === m.c)) return m;
        console.warn('OthelloAI가 합법수가 아닌 값을 반환했습니다. 무작위로 대체합니다.', m);
      } catch (e) {
        console.error('OthelloAI 오류', e);
      }
    }
    return pickRandomMove(game);
  }

  function buildBoard() {
    el.board.innerHTML = '';
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'cell';
        b.dataset.r = r;
        b.dataset.c = c;
        b.setAttribute('role', 'gridcell');
        b.addEventListener('click', () => onCell(r, c));
        el.board.appendChild(b);
      }
    }
  }

  const colName = (p) => (p === 1 ? '흑' : '백');
  const humanTurn = () => state.game && !state.game.isOver && state.game.turn === state.human;

  function render() {
    const g = state.game;
    const legal = humanTurn() ? new Set(g.legalMoves().map((m) => m.r * 8 + m.c)) : new Set();
    const flipped = new Set(state.flipped.map((f) => f[0] * 8 + f[1]));
    const cells = el.board.children;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cell = cells[r * 8 + c];
        const v = g.board[r][c];
        const key = r * 8 + c;
        const isLast = state.last && state.last.r === r && state.last.c === c;
        cell.className = 'cell' + (legal.has(key) ? ' legal' : '') + (isLast ? ' last' : '');
        cell.disabled = !legal.has(key);
        cell.setAttribute('aria-label', `${String.fromCharCode(65 + c)}${r + 1} ` + (v ? colName(v) : legal.has(key) ? '둘 수 있음' : '빈칸'));
        cell.innerHTML = v
          ? `<span class="disc ${v === 1 ? 'black' : 'white'}${flipped.has(key) ? ' flip' : isLast ? ' pop' : ''}"></span>`
          : '';
      }
    }
    const s = g.score();
    el.sb.textContent = s.black;
    el.sw.textContent = s.white;
    el.nb.textContent = state.human === 1 ? '나 (흑)' : 'AI (흑)';
    el.nw.textContent = state.human === 2 ? '나 (백)' : 'AI (백)';
    el.sideB.classList.toggle('active', !g.isOver && g.turn === 1);
    el.sideW.classList.toggle('active', !g.isOver && g.turn === 2);
    el.turn.textContent = g.isOver ? '게임 종료' : g.turn === state.human ? '내 차례' : 'AI 생각 중…';
    el.levelLabel.textContent = 'AI 난이도: ' + LEVELS[state.level].label;
  }

  function setNotice(msg, warn) {
    el.notice.textContent = msg || '';
    el.notice.classList.toggle('warn', !!warn);
  }

  function applyMove(r, c, who) {
    const g = state.game;
    const res = g.play(r, c);
    if (!res.success) return res;
    state.last = { r, c };
    state.flipped = res.flipped;
    render();
    const s = g.score();
    if (res.over) {
      setNotice('');
      setTimeout(showEnd, 700);
    } else if (res.passed) {
      const passer = who === state.human ? 'AI' : '나';
      setNotice(`${passer}는 둘 곳이 없어 패스! ${who === state.human ? '내' : 'AI'}가 한 번 더 둡니다.`, true);
      afterMove();
    } else {
      setNotice(`${who === state.human ? '내' : 'AI'}가 ${String.fromCharCode(65 + c)}${r + 1}에 두어 ${res.flipped.length}개를 뒤집었습니다. (흑 ${s.black} : 백 ${s.white})`);
      afterMove();
    }
    return res;
  }

  function afterMove() {
    const g = state.game;
    if (g.isOver || g.turn === state.human) return;
    const token = state.token;
    state.timer = setTimeout(() => {
      if (token !== state.token || g.isOver || g.turn === state.human) return;
      const m = chooseAiMove(g);
      applyMove(m.r, m.c, g.turn);
    }, AI_DELAY);
  }

  function onCell(r, c) {
    if (!humanTurn()) return;
    const who = state.game.turn;
    applyMove(r, c, who);
  }

  function showEnd() {
    const g = state.game;
    if (!g || !g.isOver) return;
    const s = g.score();
    const mine = state.human === 1 ? s.black : s.white;
    const theirs = state.human === 1 ? s.white : s.black;
    let result;
    if (mine > theirs) result = '🎉 승리!';
    else if (mine < theirs) result = '패배…';
    else result = '무승부';
    $('end-result').textContent = result;
    $('end-score').textContent = `흑 ${s.black} : 백 ${s.white}`;
    $('end-detail').textContent = `나 (${colName(state.human)}) ${mine}개 vs AI ${theirs}개 · 난이도 ${LEVELS[state.level].label}` +
      (s.black + s.white < 64 ? ` · 빈칸 ${64 - s.black - s.white}개` : '');
    el.end.classList.add('open');
    render();
  }

  function startGame() {
    clearTimeout(state.timer);
    state.token++;
    state.game = new OthelloEngine.OthelloGame({ seed: (Math.random() * 2 ** 31) >>> 0 });
    state.last = null;
    state.flipped = [];
    el.setup.classList.remove('open');
    el.end.classList.remove('open');
    setNotice(state.human === 1 ? '흑(선공)입니다. 표시된 칸을 눌러 두세요.' : 'AI(흑)가 먼저 둡니다.');
    render();
    afterMove();
  }

  function bindSeg(id, attr, onPick) {
    const seg = $(id);
    seg.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      seg.querySelectorAll('.seg-btn').forEach((b) => {
        const on = b === btn;
        b.classList.toggle('active', on);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
      });
      onPick(btn.dataset[attr]);
    });
  }

  function init() {
    buildBoard();
    bindSeg('seg-side', 'side', (v) => { state.human = Number(v); });
    bindSeg('seg-level', 'level', (v) => { state.level = v; $('level-hint').textContent = LEVELS[v].hint; });
    $('level-hint').textContent = LEVELS[state.level].hint;
    $('start-btn').addEventListener('click', startGame);
    const openSetup = () => { el.end.classList.remove('open'); el.setup.classList.add('open'); };
    $('new-btn').addEventListener('click', openSetup);
    $('end-new-btn').addEventListener('click', openSetup);
    $('end-close-btn').addEventListener('click', () => el.end.classList.remove('open'));
    $('rules-btn').addEventListener('click', () => el.rules.classList.add('open'));
    $('close-rules-btn').addEventListener('click', () => el.rules.classList.remove('open'));
    el.rules.addEventListener('click', (e) => { if (e.target === el.rules) el.rules.classList.remove('open'); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') el.rules.classList.remove('open'); });

    // 첫 화면: 설정 모달 뒤에 기본 보드를 보여줌
    state.game = new OthelloEngine.OthelloGame({ seed: 1 });
    render();
  }

  init();
})();
