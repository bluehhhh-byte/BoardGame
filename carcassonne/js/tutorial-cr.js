/**
 * Carcassonne (카르카손) Interactive Tutorial Module
 * 5-Step interactive guide with ?tutorial=1 deep link support
 * Designed by Codex, Claude & Gemini; Coded by Hermes
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CarcassonneTutorial = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STEPS = [
    {
      title: '1단계: 72장의 타일과 중세 지도 구축',
      desc: '카르카손은 중앙의 <strong>시작 타일(D: 성곽과 꺾인 길)</strong>을 기점으로 타일을 한 장씩 뽑아 붙여나가는 명작 타일 배치 게임입니다. 72장의 타일이 모두 놓이면 게임이 끝납니다.'
    },
    {
      title: '2단계: 타일 회전(↻)과 변(Edge) 매칭',
      desc: '타일은 0°, 90°, 180°, 270°로 자유롭게 회전할 수 있습니다.<br/>단, 이미 놓인 타일과 맞닿는 모든 변은 <strong>도로는 도로끼리, 성곽은 성곽끼리, 들판은 들판끼리</strong> 완벽하게 일치해야만 놓을 수 있습니다.'
    },
    {
      title: '3단계: 미플(Meeple)의 4대 역할',
      desc: '타일을 놓은 직후, 원한다면 내 미플 1개를 방금 놓은 타일 위에 배치할 수 있습니다.<br/>• 🏰 <strong>기사 (Knight)</strong>: 성곽 구역에 배치<br/>• 🛣️ <strong>도둑 (Thief)</strong>: 도로 구역에 배치<br/>• ⛪ <strong>수도사 (Monk)</strong>: 수도원 구역에 배치'
    },
    {
      title: '4단계: 미플 선점 제한 (가장 중요!)',
      desc: '이미 다른 미플(내 미플이든 상대 미플이든)이 점유하고 있는 연결된 도로나 성곽에는 <strong>새 미플을 직접 놓을 수 없습니다!</strong><br/>떨어져 있던 두 성곽이나 도로에 각자 미플을 놓은 뒤, 나중에 타일을 이어 붙여 합치는 것은 합법적인 고급 쟁탈 전술입니다.'
    },
    {
      title: '5단계: 완성 즉시 점수 &amp; 미플 회수',
      desc: '• <strong>도로 완성 (양 끝 막힘)</strong>: 타일당 1점 + 미플 즉시 회수<br/>• <strong>성곽 완성 (사방 폐쇄)</strong>: 타일당 2점 + 방패(문장)당 2점 + 미플 즉시 회수<br/>• <strong>수도원 완성 (주변 8타일 둘러싸임)</strong>: 총 9점 + 미플 즉시 회수<br/>가장 많은 미플을 둔 사람이 점수를 독식하며, 동점이면 전원 점수를 받습니다!'
    }
  ];

  let currentStep = 0;
  let overlayEl = null;

  function createOverlay() {
    if (overlayEl) return;
    overlayEl = document.createElement('div');
    overlayEl.className = 'cr-tut-overlay';
    overlayEl.innerHTML = `
      <div class="cr-tut-modal">
        <div class="cr-tut-header">
          <span class="cr-tut-kicker">CARCASSONNE 1분 마스터 가이드</span>
          <h3 id="cr-tut-title" class="cr-tut-title"></h3>
        </div>
        <div id="cr-tut-body" class="cr-tut-body"></div>
        <div class="cr-tut-footer">
          <button type="button" id="cr-tut-prev-btn" class="cr-tut-btn">이전</button>
          <span id="cr-tut-step-chip" class="cr-tut-step-chip">1 / 5</span>
          <button type="button" id="cr-tut-next-btn" class="cr-tut-btn cr-tut-btn-primary">다음</button>
          <button type="button" id="cr-tut-close-btn" class="cr-tut-btn cr-tut-btn-close">닫기</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlayEl);

    document.getElementById('cr-tut-prev-btn').addEventListener('click', prev);
    document.getElementById('cr-tut-next-btn').addEventListener('click', next);
    document.getElementById('cr-tut-close-btn').addEventListener('click', close);
  }

  function renderStep() {
    const s = STEPS[currentStep];
    document.getElementById('cr-tut-title').innerHTML = s.title;
    document.getElementById('cr-tut-body').innerHTML = `<p>${s.desc}</p>`;
    document.getElementById('cr-tut-step-chip').textContent = `${currentStep + 1} / ${STEPS.length}`;

    const prevBtn = document.getElementById('cr-tut-prev-btn');
    const nextBtn = document.getElementById('cr-tut-next-btn');
    prevBtn.disabled = (currentStep === 0);
    nextBtn.textContent = (currentStep === STEPS.length - 1) ? '튜토리얼 완료' : '다음 단계';
  }

  function start() {
    createOverlay();
    currentStep = 0;
    renderStep();
    overlayEl.classList.add('open');
  }

  function next() {
    if (currentStep < STEPS.length - 1) {
      currentStep++;
      renderStep();
    } else {
      close();
    }
  }

  function prev() {
    if (currentStep > 0) {
      currentStep--;
      renderStep();
    }
  }

  function close() {
    if (overlayEl) overlayEl.classList.remove('open');
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('DOMContentLoaded', () => {
      const params = new URLSearchParams(window.location.search);
      if (params.get('tutorial') === '1') {
        setTimeout(start, 400);
      }
    });
  }

  return {
    start,
    close
  };
}));
