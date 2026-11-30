/**
 * Splendor Interactive Tutorial
 * BoardGame Suite #04
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SplendorTutorial = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  let currentStep = 0;
  const STEPS = [
    {
      title: '스플렌더에 오신 것을 환영합니다! 💎',
      text: '스플렌더는 르네상스 보석 상인이 되어 보석 토큰을 모으고 카드를 구매해 <strong>15점</strong>을 먼저 달성하는 게임입니다. [다음]을 눌러보세요.'
    },
    {
      title: '1. 보석 토큰 수집하기 🪙',
      text: '차례마다 <strong>서로 다른 3색 보석 각 1개</strong> 또는 <strong>같은 색 보석 2개(은행에 4개 이상 남았을 때)</strong>를 가져올 수 있습니다. 다이아, 사파이어, 에메랄드를 각각 1개씩 클릭해 보세요!'
    },
    {
      title: '2. 개발 카드 구매와 영구 할인 📜',
      text: '보유한 토큰으로 시장의 카드를 구매합니다. 구매한 카드는 상단에 <strong>영구 보석 보너스</strong>를 제공하여 이후 모든 카드를 상시 할인받습니다!'
    },
    {
      title: '3. 귀족 후원자 유치 👑',
      text: '상단에 놓인 귀족 타일은 요구하는 영구 보석 카드를 모으면 차례 종료 시 자동으로 방문하여 <strong>추가 3점</strong>을 안겨줍니다.'
    },
    {
      title: '4. 15점 선착승과 동점 승리 법칙 🏆',
      text: '누군가 15점에 도달하면 해당 라운드 끝까지 진행 후 점수가 가장 높은 사람이 승리합니다. 점수가 같으면 <strong>카드를 가장 적게 구매한 사람</strong>이 승리합니다!'
    }
  ];

  function showStep(index) {
    currentStep = index;
    const step = STEPS[currentStep];

    let overlay = document.getElementById('tutorial-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'tutorial-overlay';
      overlay.className = 'tutorial-modal-backdrop';
      document.body.appendChild(overlay);
    }

    overlay.innerHTML = `
      <div class="tutorial-card">
        <div class="tutorial-head">
          <span class="tut-step-kicker">TUTORIAL STEP ${currentStep + 1} / ${STEPS.length}</span>
          <h3>${step.title}</h3>
        </div>
        <div class="tutorial-body">
          <p>${step.text}</p>
        </div>
        <div class="tutorial-foot">
          <button type="button" id="btn-tut-skip" class="btn-tut-skip">건너뛰기</button>
          <button type="button" id="btn-tut-next" class="btn-tut-next">${currentStep === STEPS.length - 1 ? '시작하기 ▶' : '다음 단계 →'}</button>
        </div>
      </div>
    `;

    overlay.classList.add('open');

    document.getElementById('btn-tut-skip').onclick = close;
    document.getElementById('btn-tut-next').onclick = () => {
      if (currentStep < STEPS.length - 1) {
        showStep(currentStep + 1);
      } else {
        close();
      }
    };
  }

  function close() {
    const overlay = document.getElementById('tutorial-overlay');
    if (overlay) overlay.classList.remove('open');
  }

  return {
    start() {
      showStep(0);
    }
  };
});
