/**
 * Tichu (티츄) Interactive Tutorial Module
 * 5-Step interactive guide with ?tutorial=1 deep link support
 * Designed by Codex, Claude & Gemini; Coded by Hermes
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TichuTutorial = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STEPS = [
    {
      title: '1단계: 4인 2:2 파트너십과 1,000점 승부',
      desc: '티츄는 <strong>나(남쪽)와 마주 보는 파트너(북쪽)</strong>가 한 팀이 되어 동서 상대 팀과 맞서는 정통 트릭테이킹입니다. 56장의 카드로 점수를 획득해 <strong>1,000점</strong>에 먼저 도달하는 팀이 승리합니다.'
    },
    {
      title: '2단계: 그랜드 티츄 &amp; 스몰 티츄 선언',
      desc: '• <strong>그랜드 티츄 (+200 / -200점)</strong>: 첫 8장만 본 상태에서 내가 1등으로 손을 털 수 있다고 선언합니다.<br/>• <strong>스몰 티츄 (+100 / -100점)</strong>: 14장을 모두 받고 첫 카드를 내기 전에 선언할 수 있습니다.'
    },
    {
      title: '3단계: 3장의 카드 교환 (Pass)',
      desc: '모든 플레이어는 비밀리에 <strong>왼쪽 상대, 파트너, 오른쪽 상대에게 각각 1장씩</strong> 카드를 줍니다.<br/>• 파트너에게는 에이스, 용, 봉황 등 핵심 카드를 밀어주고<br/>• 상대에게는 짝이 없는 낮은 쓰레기 패를 넘기는 것이 정석입니다.'
    },
    {
      title: '4단계: 4대 특수패의 규칙',
      desc: '• 🀄 <strong>참새(1점)</strong>: 첫 트릭의 선을 잡으며 특정 숫자(2~A) 소원을 선언합니다. 해당 숫자를 낼 수 있는 사람은 반드시 내야 합니다.<br/>• 🐕 <strong>개(0점)</strong>: 단독 선일 때만 내며, 선을 파트너에게 양보합니다.<br/>• 🪶 <strong>봉황(-25점)</strong>: 싱글 시 직전 카드보다 +0.5 높은 수로 이기며, 조합 시 조커가 됩니다.<br/>• 🐲 <strong>용(+25점)</strong>: 가장 강한 싱글이지만, 이기면 <strong>트릭 점수를 상대에게 헌납</strong>해야 합니다!'
    },
    {
      title: '5단계: 폭탄(Bomb)과 1-2위 완승 (Double Victory)',
      desc: '• 💣 <strong>폭탄</strong>: 포카드(같은 숫자 4장) 또는 스트레이트 플러시(같은 무늬 5장 연속)는 <strong>자신의 차례가 아니어도 즉시 끼어들어</strong> 모든 일반 족보를 박살냅니다!<br/>• 🏆 <strong>원투 완승</strong>: 우리 팀이 1위와 2위를 독식하면 카드 점수 계산 없이 <strong>+200점을 독식</strong>합니다!'
    }
  ];

  let currentStep = 0;
  let overlayEl = null;

  function createOverlay() {
    if (overlayEl) return;
    overlayEl = document.createElement('div');
    overlayEl.className = 'tc-tut-overlay';
    overlayEl.innerHTML = `
      <div class="tc-tut-modal">
        <div class="tc-tut-header">
          <span class="tc-tut-kicker">TICHU 1분 마스터 가이드</span>
          <h3 id="tc-tut-title" class="tc-tut-title"></h3>
        </div>
        <div id="tc-tut-body" class="tc-tut-body"></div>
        <div class="tc-tut-footer">
          <button type="button" id="tc-tut-prev-btn" class="tc-tut-btn">이전</button>
          <span id="tc-tut-step-chip" class="tc-tut-step-chip">1 / 5</span>
          <button type="button" id="tc-tut-next-btn" class="tc-tut-btn tc-tut-btn-primary">다음</button>
          <button type="button" id="tc-tut-close-btn" class="tc-tut-btn tc-tut-btn-close">닫기</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlayEl);

    document.getElementById('tc-tut-prev-btn').addEventListener('click', prev);
    document.getElementById('tc-tut-next-btn').addEventListener('click', next);
    document.getElementById('tc-tut-close-btn').addEventListener('click', close);
  }

  function renderStep() {
    const s = STEPS[currentStep];
    document.getElementById('tc-tut-title').innerHTML = s.title;
    document.getElementById('tc-tut-body').innerHTML = `<p>${s.desc}</p>`;
    document.getElementById('tc-tut-step-chip').textContent = `${currentStep + 1} / ${STEPS.length}`;

    const prevBtn = document.getElementById('tc-tut-prev-btn');
    const nextBtn = document.getElementById('tc-tut-next-btn');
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

  // Check URL query param ?tutorial=1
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
