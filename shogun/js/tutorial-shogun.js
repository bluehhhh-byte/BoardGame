// 쇼군 (Shogun) — 1분 체험 튜토리얼 (지도 최상단 v2 UI)
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.BGTutorial) return;

  const STORAGE_KEY = 'boardgame-tutorial-shogun-v2';

  const steps = [
    {
      title: '① 한 줄 목표: 2년 뒤 점수 1등!',
      body: '전국시대 영주가 되어 <b>땅(1점) + 건물(1점) + 지역별 건물 1등 보너스(성3·사찰2·극장1)</b>를 가장 많이 모으면 이깁니다. 위 안내 바가 매 순간 지금 할 일을 알려줍니다.',
      target: '#s-coach'
    },
    {
      title: '② 지도에서 금색 테두리가 내 땅!',
      body: '반짝이는 <b>금색 테두리</b>가 내가 다스리는 땅입니다. 각 칸의 큰 숫자는 병사 수, 아래는 수확할 수 있는 쌀(🌾)과 세금(🪙)입니다.',
      target: '#s-map'
    },
    {
      title: '③ 내 땅 탭 → 시킬 일 1개 선택!',
      body: '내 땅을 누르고 아래에서 <b>쌀·세금·징병·건설·진군</b> 중 하나를 고르세요. 처음엔 <b>✨ AI 추천</b>을 눌러 AI가 어떻게 짜는지 구경하는 것도 좋습니다!',
      target: '#s-panel'
    },
    {
      title: '④ 입찰 & 계획 확정',
      body: '맨 아래 <b>입찰</b>에 돈을 걸수록 이번 라운드에서 <b>먼저 행동</b>하고 유리한 특수 카드를 고릅니다. 배정이 끝나면 <b>계획 확정 ▶</b>을 누르세요.',
      target: '.commit-dock'
    },
    {
      title: '⑤ 큐브 타워 전투 & 겨울 반란',
      body: '공격하면 병사 큐브가 <b>🗼 큐브 타워</b>로 쏟아져 승패가 결정됩니다. 타워 안에 걸린 큐브는 다음 전투에 갑자기 쏟아질 수 있어요! 또 겨울엔 <b>내 땅 개수만큼 쌀</b>이 필요하니 틈틈이 쌀을 모아두세요.',
      target: '#tower-btn'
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
    setTimeout(() => tutorial.start(), 180);
  }
})();
