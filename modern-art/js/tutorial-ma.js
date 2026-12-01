/**
 * Modern Art Interactive Tutorial
 * BoardGame Suite #05
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ModernArtTutorial = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  let currentStep = 0;
  const STEPS = [
    {
      title: '모던아트(Modern Art)에 오신 것을 환영합니다! 🎨',
      text: '모던아트는 미술품 경매의 거장이 되어 5명의 화가 작품을 <strong>5가지 경매 방식</strong>으로 사고팔아 4라운드 후 가장 많은 현금을 보유한 사람이 우승하는 명작입니다.'
    },
    {
      title: '1. 5대 경매 방식 🔨',
      text: '• <strong>공개 경매</strong>: 자유롭게 호가를 올립니다.<br/>• <strong>일주 경매</strong>: 경매사 왼쪽부터 시계 방향으로 딱 1번씩만 입찰/패스합니다.<br/>• <strong>비공개 경매</strong>: 손에 돈을 쥐고 동시에 공개합니다.<br/>• <strong>고정가 경매</strong>: 경매사가 가격을 정하고 차례대로 살지 말지 결정합니다.<br/>• <strong>더블 경매</strong>: 같은 화가의 그림 2장을 한꺼번에 출품합니다!'
    },
    {
      title: '2. 경매 대금의 이동 💰',
      text: '다른 사람이 낙찰받으면 그 낙찰 대금은 <strong>경매사에게 전액 지급</strong>됩니다! 단, 경매사가 직접 낙찰받으면 돈은 <strong>은행으로 회수</strong>됩니다.'
    },
    {
      title: '3. 화가별 시세 누적의 법칙 📈',
      text: '라운드 종료 시 가장 많이 팔린 1위 화가는 +$30k, 2위는 +$20k, 3위는 +$10k 토큰을 받습니다. <strong>이 토큰들은 다음 라운드에도 계속 누적</strong>되어 4라운드에는 1점당 $100k 이상의 거액으로 폭등합니다!'
    },
    {
      title: '4. 5번째 출품 즉시 라운드 종료 🚨',
      text: '어떤 화가의 5번째 그림이 출품되는 순간 해당 라운드는 그 자리에서 즉시 종료됩니다(5번째 카드는 경매하지 않음). 과열되는 시세를 읽고 최고의 부를 거머쥐세요!'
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
