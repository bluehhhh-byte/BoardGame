// 쇼군 (Shogun) — 인터랙티브 튜토리얼 (공용 엔진: ../js/tutorial.js)
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.BGTutorial) return;

  const STORAGE_KEY = 'boardgame-tutorial-shogun-v1';

  const steps = [
    {
      title: '쇼군(Shogun)에 오신 것을 환영합니다!',
      body: '전국시대 다이묘가 되어 <b>2년(봄·여름·가을 + 겨울, 총 8라운드)</b> 동안 가장 많은 승점을 모으는 전략 보드게임입니다. 핵심 흐름을 순서대로 살펴볼까요?',
      target: '#s-map'
    },
    {
      title: '① 이벤트 후보와 겨울 대비',
      body: '매 라운드 <b>이벤트 후보 3장</b>이 먼저 보이며, 입찰 공개 시 그중 1장이 확정됩니다. 쌀·세금·건설비·행군 제한에 영향을 주므로 미리 확인하세요.',
      target: '#s-info'
    },
    {
      title: '② 행동 순서 트랙 (앞 5장만 공개)',
      body: '10개 행동이 무작위 순서로 배치되며 <b>앞 5장만 공개</b>되고 뒤 5장은 해결 직전에 공개됩니다. 후반 순서의 불확실성을 고려해 계획해야 합니다.',
      target: '#s-order'
    },
    {
      title: '③ 비밀 행동 계획 & 순서 입찰',
      body: '행동 칸을 누른 뒤 보유 지방 카드를 배정하고(1지방 1행동), <b>입찰액</b>을 정하세요. 입찰이 높은 순으로 턴 순서와 특수 카드를 고릅니다. 처음엔 <b>자동 추천</b>도 유용합니다!',
      target: '#s-panel'
    },
    {
      title: '④ 큐브 타워 전투 & 반란',
      body: '진군 전투와 농민 반란은 모두 <b>큐브 타워</b>로 해결됩니다. 타워에 걸려 남은 큐브가 다음 전투에 갑자기 쏟아질 수 있어 극적인 변수를 만듭니다.',
      target: '#s-map'
    },
    {
      title: '⑤ 겨울 결산과 지역 다수결',
      body: '겨울마다 보유 지방 수만큼 쌀이 필요하며(부족 시 반란), <b>지방 1점 + 건물 1점 + 지역별 최다 건물(성 3·사찰 2·극장 1, 동률 -1점)</b>을 합산합니다. 이제 천하 통일에 도전하세요!',
      target: '#s-players'
    }
  ];

  const tutorial = window.BGTutorial.create({
    storageKey: STORAGE_KEY,
    steps,
    onStart: () => {
      const modal = document.getElementById('modal');
      if (modal) modal.hidden = true;
      const setup = document.getElementById('setup');
      if (setup && !setup.hidden) {
        const startBtn = document.querySelector('[data-act="start"]');
        if (startBtn) startBtn.click();
      }
    }
  });

  document.querySelectorAll('.tutorial-launch').forEach(btn => {
    btn.addEventListener('click', () => tutorial.start());
  });

  if (typeof location !== 'undefined' && /[?&]tutorial=1/.test(location.search)) {
    setTimeout(() => tutorial.start(), 160);
  }
})();
