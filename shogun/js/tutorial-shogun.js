// 쇼군 (Shogun) — 1분 튜토리얼 (v5 노부나가의 야망 풀스크린 전장)
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.BGTutorial) return;

  const STORAGE_KEY = 'boardgame-tutorial-shogun-v5';

  const steps = [
    {
      title: '① 전체 화면 일본 열도 — 드래그·줌 지원!',
      body: '일본 지도를 손가락으로 <b>드래그해 이동</b>하고 우측 <b>+/− 버튼</b>으로 확대할 수 있습니다. 깃발(<b>織·武·上·徳·毛</b>)이 꽂힌 성곽이 각 다이묘의 영토입니다.',
      target: '#map-stage'
    },
    {
      title: '② 금색 테두리 내 성을 탭해 명령!',
      body: '반짝이는 <b>금색 테두리 성</b>을 탭하면 아래에서 명령 시트가 올라옵니다. 쌀·세금·징병·건설·진군 중 하나를 고르세요. 처음엔 하단 <b>✨추천</b>을 눌러도 됩니다.',
      target: '#hud-bottom'
    },
    {
      title: '③ 다이묘 컷인 & 실시간 행군 애니메이션',
      body: '<b>선포 ▶</b>을 누르면 입찰 순위대로 특수 카드를 고른 뒤, 각 다이묘의 <b>초상화 컷인 대사</b>와 함께 군대가 일본 열도를 실제로 행군·격돌합니다!',
      target: '#cutin'
    },
    {
      title: '④ 큐브 타워 전투 & 겨울 결산',
      body: '전투가 벌어지면 <b>🗼 큐브 타워 극장</b>이 열려 큐브 낙하로 승패가 갈립니다. 겨울마다 내 성 개수만큼 쌀이 필요하며, 2년 뒤 가장 높은 점수의 다이묘가 쇼군에 등극합니다!',
      target: '#tower-btn'
    }
  ];

  const tutorial = window.BGTutorial.create({
    storageKey: STORAGE_KEY,
    steps,
    onStart: () => {
      const modal = document.getElementById('modal');
      if (modal) modal.hidden = true;
      if (window.__shogun && !window.__shogun.game) {
        window.__shogun.launchGameFromDraft([12, 13, 15]);
        document.getElementById('setup').hidden = true;
        document.getElementById('game').hidden = false;
      }
    }
  });

  document.querySelectorAll('.tutorial-launch').forEach(btn => {
    btn.addEventListener('click', () => tutorial.start());
  });

  if (typeof location !== 'undefined' && /[?&]tutorial=1/.test(location.search)) {
    setTimeout(() => tutorial.start(), 220);
  }
})();
