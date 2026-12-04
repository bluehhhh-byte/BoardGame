// 쇼군 (Shogun) — 1분 체험 튜토리얼 (v4 페이즈별 전장 지휘 UI)
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.BGTutorial) return;

  const STORAGE_KEY = 'boardgame-tutorial-shogun-v4';

  const steps = [
    {
      title: '① 페이즈 0 → 1 → 2 → 3 순차 진행!',
      body: '상단 스테퍼가 현재 단계(<b>거점 선포 → 군사 회의 → 입찰·칙령 → 전장 전개</b>)를 보여줍니다. 각 단계에서 지금 해야 할 일만 집중해서 진행하세요.',
      target: '#s-stepper'
    },
    {
      title: '② 전국시대 고지도에서 내 가문 깃발 확인',
      body: '가문 문장(<b>織·武·上·徳·毛</b>)과 금색 테두리가 내가 다스리는 영토입니다. 각 원 안의 숫자가 병사 수입니다.',
      target: '#s-map'
    },
    {
      title: '③ Phase 1 · 군사 회의 (1탭 명령)',
      body: '내 영토를 탭하고 아래에서 <b>쌀·세금·징병·건설·진군</b> 중 하나를 고르세요. 처음엔 <b>✨ AI 추천</b>으로 감을 익힌 뒤 <b>군령 선포 ▶</b>을 눌러보세요!',
      target: '#s-panel'
    },
    {
      title: '④ Phase 2~3 · 칙령 공개 & 실시간 전장 전개',
      body: '입찰 순위대로 특수 카드를 고르면 일본 전역에서 전투·징발·축성 일러스트와 함께 실시간으로 전황이 펼쳐집니다. 전투는 <b>🗼 큐브 타워</b>로 결판납니다!',
      target: '#tower-btn'
    },
    {
      title: '⑤ 겨울 결산 & 천하 통일',
      body: '겨울마다 <b>내 영토 수만큼 쌀</b>이 필요하며(부족 시 농민 반란), <b>영토 1점 + 건물 1점 + 지역별 최다 건물(성3·사찰2·극장1)</b>로 승점을 합산해 2년 뒤 쇼군을 가립니다!',
      target: '#s-players'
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
    setTimeout(() => tutorial.start(), 200);
  }
})();
