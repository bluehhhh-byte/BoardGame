// 쇼군 (Shogun) — 인터랙티브 튜토리얼 (공용 엔진: ../js/tutorial.js)
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.BGTutorial || !window.ShogunUI) return;

  const STORAGE_KEY = 'boardgame-tutorial-shogun-v1';
  const UI = window.ShogunUI;

  const steps = [
    {
      title: '쇼군(Shogun)에 오신 것을 환영합니다!',
      body: '전국시대 다이묘가 되어 <b>2년(봄·여름·가을 + 겨울)</b> 동안 가장 많은 승점을 모으는 전략 보드게임입니다. 3인 연습 판으로 핵심 흐름을 익혀볼까요?',
      target: '#japan-map'
    },
    {
      title: '① 행동 순서 트랙 (앞 5장만 공개)',
      body: '매 계절 10개 행동이 무작위 순서로 배치됩니다. <b>앞 5장만 공개</b>되고 뒤 5장은 해결 직전에 공개되므로, 순서 불확실성을 고려해 계획해야 합니다.',
      target: '#order-strip'
    },
    {
      title: '② 동시 행동 계획 (프로그래밍)',
      body: '보유한 각 지방은 라운드당 <b>최대 1개 행동 칸</b>에만 배정할 수 있습니다. 행동 칸을 탭한 뒤, 내 지방을 지도나 목록에서 골라 보세요. 막막하면 <b>✨ 자동 추천</b>을 눌러도 됩니다!',
      target: '#view-planning'
    },
    {
      title: '③ 턴 순서 입찰 & 특수 카드',
      body: '오른쪽 아래 <b>순서 입찰</b>에 금을 걸면, 많이 건 다이묘부터 1~5번 턴 순서와 라운드 보너스(선공·금·쌀·건설할인 등) 카드를 먼저 고릅니다.',
      target: '.commit-bar'
    },
    {
      title: '④ 큐브 타워 전투 (기억되는 무작위성)',
      body: '전투가 벌어지면 양측 병력이 <b>큐브 타워(🗼)</b>에 떨어집니다. 타워 안에 걸린 큐브는 다음 전투에 갑자기 쏟아질 수 있어 극적인 변수를 만듭니다!',
      target: '#tower-btn'
    },
    {
      title: '⑤ 쌀 비축과 겨울 결산',
      body: '쌀·세금을 징발하면 <b>반란 표지(🔥)</b>가 쌓이고, 2개가 되면 농민 반란이 일어납니다. 겨울에는 <b>보유 지방 수만큼 쌀</b>이 필요하며, 이후 <b>지방 1점 + 건물 1점 + 지역별 건물 다수결(성 3·사찰 2·극장 1)</b>을 얻습니다. 이제 실전을 시작해 보세요!',
      target: '#daimyo-strip'
    }
  ];

  const tutorial = window.BGTutorial.create({
    storageKey: STORAGE_KEY,
    steps,
    onStart: () => {
      document.getElementById('start-modal').hidden = true;
      document.getElementById('rules-modal').hidden = true;
      UI.startPractice(2026);
    }
  });

  document.querySelectorAll('.tutorial-launch').forEach(btn => {
    btn.addEventListener('click', () => tutorial.start());
  });

  if (typeof location !== 'undefined' && /[?&]tutorial=1/.test(location.search)) {
    setTimeout(() => tutorial.start(), 120);
  }
})();
