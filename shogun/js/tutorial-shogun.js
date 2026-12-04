// 쇼군 (Shogun) — 1분 튜토리얼 (v8 완성본)
(function () {
  'use strict';
  if (typeof document === 'undefined' || !window.BGTutorial) return;

  const STORAGE_KEY = 'boardgame-tutorial-shogun-v8';

  const steps = [
    {
      title: '① 상시 실시간 천하 시황 차트',
      body: '위쪽 시황판에서 각 가문의 <b>종합·경제·군사·문화 격차</b>가 주식 차트처럼 실시간으로 흔들리는 것을 보며 판세를 읽습니다.',
      target: '#live-chart-dock'
    },
    {
      title: '② 행동 순서 1~10 리본 (1~5 공개)',
      body: '매 계절 10개 행동 중 <b>앞 5개는 미리 공개</b>되고 6~10번은 비밀(?)입니다. 순서를 보고 내 성에 어떤 명령을 내릴지 수읽기하세요!',
      target: '#order-ribbon'
    },
    {
      title: '③ 세로형 일본 열도 — 금색 테두리가 내 성!',
      body: '금색 테두리 성을 탭하면 명령 시트가 올라옵니다. 하단 <b>✨추천</b>을 눌러 AI의 추천 배정을 본 뒤 <b>선포 ▶</b>을 눌러보세요.',
      target: '#map-stage'
    },
    {
      title: '④ AI 승률 분석 & 시뮬레이션 모드',
      body: '공격·반란 시 <b>실시간 큐브 타워 승률(%)</b>이 자동 계산됩니다. 언제든 우측 상단 <b>↻ 버튼</b>으로 다시 시작하거나 <b>🤖 AI 관전 시뮬레이션 / 📊 100판 전략 분석</b>을 실행할 수 있습니다!',
      target: '.restart-btn'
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
