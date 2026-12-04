// 게임 화면 공용 룰북 버튼 + 창. 각 게임 index.html에서 rules-data.js 다음에 불러온다.
// 게임 id는 <script data-game="..."> 또는 주소의 폴더 이름에서 얻는다.
(function () {
  'use strict';
  var me = document.currentScript;
  var id = (me && me.dataset.game) || location.pathname.split('/').filter(Boolean).slice(-1)[0];
  var rule = window.RULEBOOK && window.RULEBOOK[id];
  if (!rule) return;

  var css = '' +
    '.rb-btn{position:fixed;right:0;top:50%;transform:translateY(-50%);z-index:9000;writing-mode:vertical-rl;' +
    'font:600 12px/1 Pretendard,system-ui,sans-serif;letter-spacing:.15em;color:#e9e2d4;background:rgba(21,19,15,.78);' +
    'border:1px solid rgba(233,226,212,.25);border-right:0;border-radius:10px 0 0 10px;padding:12px 7px;cursor:pointer;opacity:.85;' +
    'backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}' +
    '.rb-btn:hover{border-color:rgba(233,226,212,.6)}' +
    '.rb-back{position:fixed;inset:0;z-index:9001;background:rgba(0,0,0,.55);display:none;align-items:flex-end;justify-content:center}' +
    '.rb-back.open{display:flex}' +
    '@media (min-width:640px){.rb-back{align-items:center}}' +
    '.rb-card{background:#15130f;color:#e9e2d4;width:100%;max-width:560px;max-height:85dvh;overflow:auto;' +
    'border-radius:16px 16px 0 0;padding:22px 20px calc(22px + env(safe-area-inset-bottom));' +
    'font:15px/1.65 Pretendard,system-ui,sans-serif;border:1px solid #2c2822}' +
    '@media (min-width:640px){.rb-card{border-radius:16px}}' +
    '.rb-card h2{font:700 19px/1.3 "Noto Serif KR",serif;margin:0 0 14px;padding-right:36px}' +
    '.rb-card ol{list-style:none;margin:0;padding:0}' +
    '.rb-card li{padding:10px 0;border-top:1px solid #2c2822}' +
    '.rb-card strong{color:#f0d9c4}' +
    '.rb-card p{margin:14px 0 0;color:#8f877a;font-size:13.5px}' +
    '.rb-x{position:absolute;right:14px;top:14px;width:32px;height:32px;border-radius:50%;border:1px solid #2c2822;' +
    'background:none;color:#e9e2d4;font-size:18px;line-height:1;cursor:pointer}' +
    '.rb-card{position:relative}';
  var st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);

  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'rb-btn';
  btn.textContent = '룰북';
  btn.setAttribute('aria-haspopup', 'dialog');

  var back = document.createElement('div');
  back.className = 'rb-back';
  back.innerHTML = '<div class="rb-card" role="dialog" aria-modal="true" aria-label="룰북">' +
    '<button type="button" class="rb-x" aria-label="닫기">×</button>' +
    '<h2>' + rule.title + '</h2><ol>' +
    rule.highlights.map(function (h) { return '<li>' + h + '</li>'; }).join('') + '</ol>' +
    (rule.details ? '<p>' + rule.details + '</p>' : '') + '</div>';

  function open() { back.classList.add('open'); back.querySelector('.rb-x').focus(); }
  function close() { back.classList.remove('open'); btn.focus(); }
  btn.addEventListener('click', open);
  back.addEventListener('click', function (e) { if (e.target === back || e.target.closest('.rb-x')) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && back.classList.contains('open')) close(); });

  function mount() {
    // 게임에 이미 자체 룰북 버튼이 있으면 띄우지 않는다.
    var own = Array.prototype.some.call(document.querySelectorAll('button,a'), function (b) { return b.textContent.trim() === '룰북'; });
    if (own) return;
    document.body.appendChild(btn); document.body.appendChild(back);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
