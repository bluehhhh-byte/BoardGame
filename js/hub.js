/**
 * BoardGame Suite — Launcher & Game Shelf Logic
 * Designed by Codex & Gemini
 */
(function () {
  'use strict';

  const GAME_RULES = {
    'las-vegas': {
      title: '라스베가스 (Las Vegas) 15초 룰북',
      playUrl: 'las-vegas/',
      tutUrl: 'las-vegas/?tutorial=1',
      highlights: [
        '🎲 <strong>1. 굴리고 몰아넣기</strong>: 차례마다 남은 주사위를 모두 굴리고, 나온 눈금 중 하나를 골라 그 숫자의 주사위를 해당 카지노에 <strong>전부</strong> 놓습니다.',
        '💥 <strong>2. 동점자 전원 탈락 (핵심 반전!)</strong>: 라운드 종료 시 카지노마다 <strong>주사위 개수가 같은 플레이어끼리는 모두 상쇄 탈락</strong>합니다! (예: 3개 vs 3개 탈락, 1개 놓은 사람이 1등 상금 독식)',
        '💰 <strong>3. 살아남은 다수가 상금 획득</strong>: 탈락자를 제외하고 주사위가 많은 순서대로 고액 지폐부터 차례로 가져갑니다. 4라운드 후 총 상금이 가장 많은 사람이 승리!'
      ],
      details: '2~4인 플레이 시에는 흰색 공용(중립) 주사위를 함께 굴려 상대를 견제하고 상금을 카지노로 환수시키는 공식 확장 규칙이 기본 적용됩니다.'
    },
    'high-society': {
      title: '하이 소사이어티 (High Society) 15초 룰북',
      playUrl: 'high-society/',
      tutUrl: 'high-society/?tutorial=1',
      highlights: [
        '🏷️ <strong>1. 11장의 지폐로 경매</strong>: 1,000F ~ 25,000F 정해진 11장 지폐(총 106,000F)만 사용하며 <strong>거스름돈은 절대 없습니다.</strong>',
        '🚨 <strong>2. 빨간 테두리 4장 = 즉시 종료</strong>: 16장 카드 중 빨간 테두리(명예 ×2 3장 + 스캔들 ÷2 1장)가 4장째 공개되는 즉시 경매 없이 게임이 그 자리에서 끝납니다!',
        '💀 <strong>3. 꼴찌 부자 탈락 (가장 중요!)</strong>: 점수가 아무리 높아도, <strong>남은 돈이 가장 적은 사람은 무조건 즉시 탈락</strong>합니다! (공동 최저도 전원 탈락)',
        '🏆 <strong>4. 최후의 승자</strong>: 돈 꼴찌를 면하고 살아남은 부자들 중에서, <strong>명품 점수가 가장 높은 사람이 최종 우승</strong>합니다!',
        '🔄 <strong>5. 두 가지 경매 방식</strong>:<br/>• <strong>명품(1~10) · 명예(×2)</strong>: 최고 입찰자가 낙찰, 패스한 사람은 냈던 돈 전액 회수!<br/>• <strong>벌칙 카드(실수 · -5점 · ÷2)</strong>: 가장 먼저 패스한 사람이 벌칙 카드를 먹고 돈 회수, 끝까지 입찰한 사람들은 냈던 돈 전액 소멸!'
      ],
      details: '프랑스 벨 에포크 아르누보 화풍의 14+장 풀컬러 일러스트 에디션으로, AI 성향(과시형, 생존형, 블러퍼, 계산형)을 상대합니다.'
    }
  };

  const CANDIDATES = [
    { id: 'splendor', name: '스플렌더 (Splendor)', desc: '보석 수집 & 엔진 빌딩 명작' },
    { id: 'modern-art', name: '모던 아트 (Modern Art)', desc: '경매 5종 세트와 미술품 시세 조작' },
    { id: 'tichu', name: '티츄 (Tichu)', desc: '폭탄과 조합의 2:2 팀전 트릭테이킹' },
    { id: 'carcassonne', name: '카르카손 (Carcassonne)', desc: '중세 성곽과 길을 잇는 타일 배치' }
  ];

  function init() {
    bindRulesModal();
    renderBallot();
  }

  function bindRulesModal() {
    const modal = document.getElementById('rules-modal');
    const closeBtn = document.getElementById('close-rules-btn');
    const titleEl = document.getElementById('modal-rule-title');
    const bodyEl = document.getElementById('modal-rule-content');
    const playLink = document.getElementById('modal-play-link');
    const tutLink = document.getElementById('modal-tut-link');

    document.querySelectorAll('.btn-secondary-rules').forEach(btn => {
      btn.addEventListener('click', () => {
        const gameId = btn.dataset.game;
        const rule = GAME_RULES[gameId];
        if (!rule) return;

        titleEl.textContent = rule.title;
        playLink.href = rule.playUrl;
        tutLink.href = rule.tutUrl;

        bodyEl.innerHTML = `
          <div class="rule-highlight-box">
            <h3>⚡ 15초 핵심 요약 (이것만 알면 끝!)</h3>
            <ul>
              ${rule.highlights.map(h => `<li>${h}</li>`).join('')}
            </ul>
          </div>
          <p style="font-size: 13.5px; color: #cbd5e1; margin-top: 4px;">${rule.details}</p>
        `;

        modal.classList.add('open');
      });
    });

    function close() {
      if (modal) modal.classList.remove('open');
    }

    if (closeBtn) closeBtn.addEventListener('click', close);
    if (modal) {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) close();
      });
    }

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') close();
    });
  }

  function renderBallot() {
    const groupEl = document.getElementById('ballot-chips-group');
    const msgEl = document.getElementById('vote-thanks-msg');
    if (!groupEl) return;

    const currentVote = localStorage.getItem('boardgame_suite_vote');

    groupEl.innerHTML = CANDIDATES.map(c => `
      <button type="button" class="vote-chip-btn ${currentVote === c.id ? 'is-voted' : ''}" data-id="${c.id}">
        <strong>${c.name} ${currentVote === c.id ? '✓ (내 투표)' : ''}</strong>
        <span>${c.desc}</span>
      </button>
    `).join('');

    if (msgEl) {
      msgEl.textContent = currentVote
        ? '✓ 소중한 한 표가 등록되었습니다! 차기작 개발 순위에 최우선 반영됩니다.'
        : '원하는 게임을 클릭하면 즉시 투표됩니다.';
    }

    groupEl.querySelectorAll('.vote-chip-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.id;
        localStorage.setItem('boardgame_suite_vote', cid);
        renderBallot();
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
