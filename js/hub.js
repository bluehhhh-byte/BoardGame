/**
 * BoardGame Suite — The Grand Parlor Platform Hub Logic
 */
(function () {
  'use strict';

  const GAMES = [
    {
      id: 'las-vegas',
      suiteNum: '#01',
      title: '라스베가스',
      titleEn: 'Las Vegas: Neon Dice',
      subtitle: '동점 상쇄의 짜릿한 카지노 주사위 베팅',
      path: 'las-vegas/',
      badgeClass: 'badge-gold',
      badgeText: '#01 CASINO DICE',
      bannerClass: 'banner-dice',
      players: '2~5인',
      duration: '15분',
      complexity: '입문 (★☆☆)',
      category: ['all', 'dice', '2p'],
      tags: ['#주사위', '#동점상쇄', '#파티베팅', '#3인중립변형'],
      desc: '6개의 카지노에 주사위를 굴려 배치하고 상금을 쟁취하세요. 같은 개수를 놓은 플레이어는 모두 상쇄 탈락하여 1개 놓은 사람이 1등 상금을 독식하는 통쾌한 반전이 펼쳐집니다.',
      rules: {
        title: '라스베가스 (Las Vegas) 15초 룰북',
        highlights: [
          '🎲 <strong>1. 굴리고 몰아놓기</strong>: 주사위를 굴린 뒤 나온 눈금 중 하나를 골라, 그 숫자의 주사위를 해당 카지노에 <strong>전부</strong> 배치합니다.',
          '💥 <strong>2. 동점자 전원 탈락 (핵심 반전!)</strong>: 라운드 종료 시 한 카지노에 <strong>주사위 개수가 같은 플레이어끼리는 모두 상쇄 탈락</strong>합니다! (예: 3개 vs 3개 탈락, 1개 놓은 사람이 1등 상금 독식)',
          '💰 <strong>3. 살아남은 다수가 상금 획득</strong>: 탈락자를 제외하고 주사위가 많은 사람부터 고액 지폐를 획득합니다. 4라운드 후 총 상금이 가장 많은 사람이 최종 우승!'
        ],
        details: '2~4인 플레이 시에는 공식 흰색 공용(중립) 주사위가 함께 굴려져 플레이어를 견제하고 상금을 카지노로 환수시키는 익사이팅한 변형 룰이 지원됩니다.'
      }
    },
    {
      id: 'high-society',
      suiteNum: '#02',
      title: '하이 소사이어티',
      titleEn: 'High Society: Belle Époque',
      subtitle: '아르누보 명화와 함께하는 상류사회 블러프 경매',
      path: 'high-society/',
      badgeClass: 'badge-rose',
      badgeText: '#02 AUCTION & BLUFF',
      bannerClass: 'banner-auction',
      players: '3~5인',
      duration: '20분',
      complexity: '보통 (★★☆)',
      category: ['all', 'auction'],
      tags: ['#경매', '#블러핑', '#꼴찌부자탈락', '#벌칙역경매', '#벨에포크'],
      desc: '11장의 프랑 지폐로 명품과 명예를 경매로 낙찰받으세요. 단, 4번째 빨간 테두리 카드가 공개되는 순간 가장 가난한 사람은 점수와 상관없이 무조건 즉시 탈락합니다!',
      rules: {
        title: '하이 소사이어티 (High Society) 15초 룰북',
        highlights: [
          '🏷️ <strong>1. 11장의 지폐로 경매</strong>: 1,000F ~ 25,000F 정해진 11장 지폐(총 106,000F)만 사용하며 <strong>거스름돈은 절대 없습니다.</strong>',
          '🚨 <strong>2. 빨간 테두리 4장 = 즉시 종료</strong>: 16장 카드 중 빨간 테두리(명예 ×2 3장 + 스캔들 ÷2 1장)가 4장째 공개되는 즉시 경매 없이 게임이 그 자리에서 끝납니다!',
          '💀 <strong>3. 꼴찌 부자 탈락 (가장 중요!)</strong>: 점수가 아무리 높아도, <strong>남은 돈이 가장 적은 사람은 무조건 즉시 탈락</strong>합니다! (공동 최저도 전원 탈락)',
          '🏆 <strong>4. 최후의 승자</strong>: 돈 꼴찌를 면하고 살아남은 부자들 중에서, <strong>명품 점수가 가장 높은 사람이 최종 우승</strong>합니다!',
          '🔄 <strong>5. 두 가지 경매 방식</strong>:<br/>• <strong>명품(1~10) · 명예(×2)</strong>: 최고 입찰자가 낙찰, 패스한 사람은 냈던 돈 전액 회수!<br/>• <strong>벌칙 카드(실수 · -5점 · ÷2)</strong>: 가장 먼저 패스한 사람이 벌칙 카드를 먹고 돈 회수, 끝까지 입찰한 사람들은 냈던 돈 전액 소멸!'
        ],
        details: '프랑스 벨 에포크 아르누보 화풍의 16장 풀컬러 일러스트 에디션으로, 실시간 AI 상대의 성향(과시형, 생존형, 블러퍼, 계산형)을 상대합니다.'
      }
    },
    {
      id: 'coming-soon',
      suiteNum: '#03',
      title: '차기작 커뮤니티 투표',
      titleEn: 'Next Suite Title: Community Ballot',
      subtitle: '웹으로 플레이하고 싶은 다음 보드게임을 선택해주세요',
      path: null,
      badgeClass: 'badge-purple',
      badgeText: '#03 VOTING OPEN',
      bannerClass: 'banner-ballot',
      players: '2~4인',
      duration: '20~30분',
      complexity: '전략 (★★☆)',
      category: ['all'],
      tags: ['#유로게임', '#타일배치', '#트릭테이킹', '#커뮤니티투표'],
      desc: '보드게임 스위트의 세 번째 작품을 여러분의 투표로 결정합니다. 아래 후보 중 가장 먼저 웹으로 만나고 싶은 명작을 선택해주세요. 투표 결과는 실시간으로 반영됩니다.',
      isBallot: true,
      candidates: [
        { id: 'splendor', name: '스플렌더 (Splendor)', desc: '보석 수집 & 엔진 빌딩 명작' },
        { id: 'modern-art', name: '모던 아트 (Modern Art)', desc: '경매 5종 세트와 미술품 시세 조작' },
        { id: 'tichu', name: '티츄 (Tichu)', desc: '폭탄과 조합의 2:2 팀전 트릭테이킹' },
        { id: 'carcassonne', name: '카르카손 (Carcassonne)', desc: '중세 성곽과 길을 잇는 타일 배치' }
      ]
    }
  ];

  let currentFilter = 'all';

  function init() {
    renderStats();
    renderCards(currentFilter);
    bindFilters();
    bindModal();
  }

  function renderStats() {
    let lvGames = 0;
    let hsGames = 0;
    try {
      const lvData = JSON.parse(localStorage.getItem('boardgame_lv_stats') || '{}');
      lvGames = lvData.gamesPlayed || 0;
    } catch (_) {}

    try {
      const hsData = JSON.parse(localStorage.getItem('boardgame_hs_stats') || '{}');
      hsGames = hsData.gamesPlayed || 0;
    } catch (_) {}

    const totalGames = lvGames + hsGames;
    const statGamesEl = document.getElementById('stat-total-games');
    if (statGamesEl) {
      statGamesEl.textContent = totalGames > 0 ? `${totalGames}회` : '정식 오픈';
    }
  }

  function renderCards(filter) {
    const gridEl = document.getElementById('games-grid');
    if (!gridEl) return;

    gridEl.innerHTML = '';

    const filtered = GAMES.filter(g => g.category.includes(filter));

    for (const g of filtered) {
      const card = document.createElement('article');
      card.className = 'game-card';
      card.dataset.id = g.id;

      if (g.isBallot) {
        card.innerHTML = buildBallotCardHtml(g);
      } else {
        card.innerHTML = buildGameCardHtml(g);
      }

      gridEl.appendChild(card);
    }

    // Bind card interactive events
    bindCardEvents(gridEl);
  }

  function buildGameCardHtml(g) {
    return `
      <div class="card-banner ${g.bannerClass}">
        <div class="banner-content">
          <span class="suite-badge ${g.badgeClass}">${g.badgeText}</span>
          <span style="font-size: 11.5px; font-weight: 700; color: rgba(255,255,255,0.85);">${g.duration} · ${g.complexity}</span>
        </div>
      </div>
      <div class="card-body">
        <div class="card-title-group">
          <h2 class="card-title">${g.title}</h2>
          <span class="card-subtitle">${g.titleEn}</span>
        </div>
        <div class="card-meta-strip">
          <span>👥 ${g.players}</span>
          <span>⏱️ ${g.duration}</span>
          <span>⚖️ ${g.complexity}</span>
        </div>
        <p class="card-desc">${g.desc}</p>
        <div class="card-tags">
          ${g.tags.map(t => `<span class="tag-chip">${t}</span>`).join('')}
        </div>
        <div class="card-actions">
          <a href="${g.path}" class="btn-play">
            <span>게임 시작</span>
            <svg viewBox="0 0 20 20" width="16" height="16" fill="currentColor"><path d="M6 4l10 6-10 6V4z"/></svg>
          </a>
          <button type="button" class="btn-quick-rule" data-game="${g.id}">
            <span>⚡ 15초 룰북</span>
          </button>
        </div>
      </div>
    `;
  }

  function buildBallotCardHtml(g) {
    const userVote = localStorage.getItem('boardgame_suite_vote');

    return `
      <div class="card-banner ${g.bannerClass}">
        <div class="banner-content">
          <span class="suite-badge ${g.badgeClass}">${g.badgeText}</span>
          <span style="font-size: 11.5px; font-weight: 700; color: #f3e8ff;">실시간 투표 중</span>
        </div>
      </div>
      <div class="card-body">
        <div class="card-title-group">
          <h2 class="card-title">${g.title}</h2>
          <span class="card-subtitle">${g.titleEn}</span>
        </div>
        <div class="card-meta-strip">
          <span>🗳️ 커뮤니티 투표</span>
          <span>🚀 차기작 반영</span>
        </div>
        <p class="card-desc">${g.desc}</p>
        <div class="ballot-options">
          ${g.candidates.map(c => `
            <button type="button" class="ballot-chip ${userVote === c.id ? 'voted' : ''}" data-candidate="${c.id}">
              <strong>${c.name}</strong> — ${c.desc} ${userVote === c.id ? '✓ (내 투표)' : ''}
            </button>
          `).join('')}
        </div>
        <div id="vote-notice" style="font-size:12px;color:#cbd5e1;text-align:center;">
          ${userVote ? '투표해 주셔서 감사합니다! 개발 순위에 즉시 반영됩니다.' : '버튼을 눌러 바로 투표해보세요.'}
        </div>
      </div>
    `;
  }

  function bindCardEvents(container) {
    // 룰북 모달 열기 버튼
    container.querySelectorAll('.btn-quick-rule').forEach(btn => {
      btn.addEventListener('click', () => {
        const gameId = btn.dataset.game;
        const game = GAMES.find(g => g.id === gameId);
        if (game && game.rules) {
          openRulesModal(game);
        }
      });
    });

    // 투표 버튼
    container.querySelectorAll('.ballot-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const candidateId = chip.dataset.candidate;
        localStorage.setItem('boardgame_suite_vote', candidateId);
        renderCards(currentFilter);
      });
    });
  }

  function bindFilters() {
    const filterBtns = document.querySelectorAll('.filter-btn');
    filterBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        filterBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentFilter = btn.dataset.filter || 'all';
        renderCards(currentFilter);
      });
    });
  }

  function openRulesModal(game) {
    const modal = document.getElementById('rules-modal');
    if (!modal) return;

    const titleEl = document.getElementById('modal-rule-title');
    const bodyEl = document.getElementById('modal-rule-content');
    const playLink = document.getElementById('modal-play-link');

    if (titleEl) titleEl.textContent = game.rules.title;
    if (playLink) {
      playLink.href = game.path;
      playLink.textContent = `${game.title} 지금 플레이 ▶`;
    }

    if (bodyEl) {
      bodyEl.innerHTML = `
        <div class="rule-highlight">
          <h3>⚡ 15초 핵심 요약 (이것만 알면 끝!)</h3>
          <ul>
            ${game.rules.highlights.map(h => `<li>${h}</li>`).join('')}
          </ul>
        </div>
        <p style="font-size: 13.5px; color: #cbd5e1;">${game.rules.details}</p>
      `;
    }

    modal.classList.add('open');
  }

  function closeModal() {
    const modal = document.getElementById('rules-modal');
    if (modal) modal.classList.remove('open');
  }

  function bindModal() {
    const closeBtn = document.getElementById('close-rules-btn');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);

    const modal = document.getElementById('rules-modal');
    if (modal) {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) closeModal();
      });
    }

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeModal();
    });
  }

  // DOMContentLoaded
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
