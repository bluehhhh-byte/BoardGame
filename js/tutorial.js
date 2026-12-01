// BoardGame Suite — 공용 인게임 튜토리얼 엔진
// 실제 게임 화면 위에 스포트라이트 + 말풍선을 띄우고, 정해진 연습 판을 직접 해 보며 규칙을 배웁니다.
// 사용: window.BGTutorial.create({ storageKey, steps, onStart, onExit })
(function () {
    'use strict';

    const POLL_MS = 150;
    const PAD = 6;

    function safeGet(key) {
        try { return window.localStorage.getItem(key); } catch (e) { return null; }
    }
    function safeSet(key, value) {
        try { window.localStorage.setItem(key, value); } catch (e) { /* 저장 불가 환경은 무시 */ }
    }

    function create(config) {
        const steps = config.steps;
        let active = false;
        let index = -1;
        let step = null;
        let pollTimer = null;
        let advanceTimer = null;
        let stepEnteredAt = 0;

        const root = document.createElement('div');
        root.className = 'bgt-root';
        root.setAttribute('aria-live', 'polite');
        root.hidden = true;
        root.innerHTML = [
            '<div class="bgt-block bgt-block-top"></div>',
            '<div class="bgt-block bgt-block-bottom"></div>',
            '<div class="bgt-block bgt-block-left"></div>',
            '<div class="bgt-block bgt-block-right"></div>',
            '<div class="bgt-ring"></div>',
            '<div class="bgt-bubble" role="dialog" aria-label="튜토리얼 안내">',
            '  <div class="bgt-progress"><span class="bgt-progress-text"></span><div class="bgt-progress-bar"><i></i></div></div>',
            '  <h3 class="bgt-title"></h3>',
            '  <div class="bgt-body"></div>',
            '  <div class="bgt-hint"></div>',
            '  <div class="bgt-actions">',
            '    <button type="button" class="bgt-skip">건너뛰기</button>',
            '    <span class="bgt-spacer"></span>',
            '    <button type="button" class="bgt-prev">이전</button>',
            '    <button type="button" class="bgt-next">다음</button>',
            '  </div>',
            '</div>'
        ].join('');
        document.body.appendChild(root);

        const blocks = {
            top: root.querySelector('.bgt-block-top'),
            bottom: root.querySelector('.bgt-block-bottom'),
            left: root.querySelector('.bgt-block-left'),
            right: root.querySelector('.bgt-block-right')
        };
        const ring = root.querySelector('.bgt-ring');
        const bubble = root.querySelector('.bgt-bubble');
        const titleEl = root.querySelector('.bgt-title');
        const bodyEl = root.querySelector('.bgt-body');
        const hintEl = root.querySelector('.bgt-hint');
        const progressText = root.querySelector('.bgt-progress-text');
        const progressBar = root.querySelector('.bgt-progress-bar i');
        const nextBtn = root.querySelector('.bgt-next');
        const prevBtn = root.querySelector('.bgt-prev');
        const skipBtn = root.querySelector('.bgt-skip');

        function resolveText(value) {
            return typeof value === 'function' ? value() : (value || '');
        }

        // target은 선택자 문자열, 선택자 배열, 또는 (게임 상태에 따라 고르는) 함수를 쓸 수 있다
        function targetElements(sel) {
            if (typeof sel === 'function') sel = sel();
            if (!sel) return [];
            const list = Array.isArray(sel) ? sel : [sel];
            const out = [];
            list.forEach(s => {
                document.querySelectorAll(s).forEach(el => {
                    const r = el.getBoundingClientRect();
                    if (r.width > 0 && r.height > 0) out.push(el);
                });
            });
            return out;
        }

        function unionRect(els) {
            let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
            els.forEach(el => {
                const rc = el.getBoundingClientRect();
                l = Math.min(l, rc.left);
                t = Math.min(t, rc.top);
                r = Math.max(r, rc.right);
                b = Math.max(b, rc.bottom);
            });
            return { left: l, top: t, right: r, bottom: b };
        }

        function setBlock(el, l, t, w, h) {
            el.style.left = l + 'px';
            el.style.top = t + 'px';
            el.style.width = Math.max(0, w) + 'px';
            el.style.height = Math.max(0, h) + 'px';
        }

        // 스포트라이트 구멍과 말풍선 위치를 계산해서 배치
        function layout() {
            if (!active || !step) return;
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const els = targetElements(step.target);
            let hole = null;
            if (els.length) {
                const u = unionRect(els);
                const l = Math.max(0, u.left - PAD);
                const t = Math.max(0, u.top - PAD);
                const r = Math.min(vw, u.right + PAD);
                const b = Math.min(vh, u.bottom + PAD);
                if (r > l && b > t) hole = { l, t, r, b };
            }

            const interactive = step.mode === 'wait';
            if (hole) {
                // 일반 단계: 구멍 주변을 어둡게 + 클릭 차단. 행동 단계: 구멍 안만 클릭 가능.
                setBlock(blocks.top, 0, 0, vw, hole.t);
                setBlock(blocks.bottom, 0, hole.b, vw, vh - hole.b);
                setBlock(blocks.left, 0, hole.t, hole.l, hole.b - hole.t);
                setBlock(blocks.right, hole.r, hole.t, vw - hole.r, hole.b - hole.t);
                ring.style.display = 'block';
                ring.style.left = hole.l + 'px';
                ring.style.top = hole.t + 'px';
                ring.style.width = (hole.r - hole.l) + 'px';
                ring.style.height = (hole.b - hole.t) + 'px';
                ring.classList.toggle('is-action', interactive);
            } else {
                setBlock(blocks.top, 0, 0, vw, vh);
                setBlock(blocks.bottom, 0, 0, 0, 0);
                setBlock(blocks.left, 0, 0, 0, 0);
                setBlock(blocks.right, 0, 0, 0, 0);
                ring.style.display = 'none';
            }

            // 말풍선 크기 측정 후 위/아래 중 공간이 더 넓은 쪽에 배치
            const margin = 12;
            const bw = Math.min(360, vw - margin * 2);
            bubble.style.width = bw + 'px';
            const bh = bubble.offsetHeight;
            let left = Math.round((vw - bw) / 2);
            let top;
            if (!hole) {
                top = Math.round((vh - bh) / 2);
            } else {
                const spaceAbove = hole.t;
                const spaceBelow = vh - hole.b;
                if (spaceBelow >= bh + margin) {
                    top = hole.b + margin;
                } else if (spaceAbove >= bh + margin) {
                    top = hole.t - bh - margin;
                } else {
                    // 어느 쪽도 부족하면 더 넓은 쪽 가장자리에 붙인다 (강조 영역과 일부 겹칠 수 있음)
                    top = spaceBelow >= spaceAbove ? vh - bh - margin : margin;
                }
                const cx = (hole.l + hole.r) / 2;
                left = Math.round(Math.min(Math.max(margin, cx - bw / 2), vw - bw - margin));
            }
            top = Math.min(Math.max(margin, top), Math.max(margin, vh - bh - margin));
            bubble.style.left = left + 'px';
            bubble.style.top = top + 'px';
        }

        function render() {
            titleEl.textContent = resolveText(step.title);
            bodyEl.innerHTML = resolveText(step.text);
            const total = steps.length;
            progressText.textContent = (index + 1) + ' / ' + total;
            progressBar.style.width = (((index + 1) / total) * 100) + '%';

            const isWait = step.mode === 'wait';
            nextBtn.style.display = isWait ? 'none' : 'inline-flex';
            nextBtn.textContent = step.nextLabel || (index === total - 1 ? '튜토리얼 마치기' : '다음');
            prevBtn.style.display = 'none'; // 연습 판은 되감을 수 없으므로 이전 버튼은 쓰지 않는다
            hintEl.style.display = isWait ? 'block' : 'none';
            hintEl.innerHTML = isWait ? (resolveText(step.hint) || '직접 해 보세요!') : '';
            root.classList.toggle('is-wait', isWait);
            root.classList.toggle('is-last', index === total - 1);
            skipBtn.textContent = index === total - 1 ? '' : '건너뛰기';
            skipBtn.style.visibility = index === total - 1 ? 'hidden' : 'visible';
        }

        function scrollTargetIntoView() {
            const els = targetElements(step.target);
            if (!els.length) return;
            const rc = els[0].getBoundingClientRect();
            const vh = window.innerHeight;
            if (rc.top < 0 || rc.bottom > vh) {
                try { els[0].scrollIntoView({ block: 'center', behavior: 'auto' }); } catch (e) { /* 무시 */ }
            }
        }

        function enter(i) {
            if (advanceTimer) { clearTimeout(advanceTimer); advanceTimer = null; }
            index = i;
            step = steps[i];
            stepEnteredAt = Date.now();
            if (typeof step.onEnter === 'function') {
                try { step.onEnter(api); } catch (e) { console.error('[tutorial] onEnter 실패', e); }
            }
            render();
            scrollTargetIntoView();
            layout();
        }

        function next() {
            if (!active) return;
            if (step && typeof step.onLeave === 'function') {
                try { step.onLeave(api); } catch (e) { console.error('[tutorial] onLeave 실패', e); }
            }
            if (index >= steps.length - 1) {
                finish(true);
                return;
            }
            enter(index + 1);
        }

        function tick() {
            if (!active || !step) return;
            // 동적 문구는 게임 상태에 따라 바뀔 수 있으므로 주기적으로 갱신
            if (typeof step.text === 'function') {
                const html = step.text();
                if (html !== bodyEl.innerHTML) bodyEl.innerHTML = html;
            }
            if (step.mode === 'wait' && !advanceTimer && typeof step.waitFor === 'function') {
                let done = false;
                try { done = Boolean(step.waitFor(api)); } catch (e) { done = false; }
                if (done) {
                    advanceTimer = setTimeout(() => { advanceTimer = null; next(); }, step.delay != null ? step.delay : 500);
                }
            }
            layout();
        }

        function onKeydown(e) {
            if (!active) return;
            if (e.key === 'Escape') {
                finish(false);
                e.stopPropagation();
                return;
            }
            // 안내 단계(다음 버튼 대기)에서는 게임 단축키(Space, Enter, 1~6)가 새 행동을 일으키지 않게 막는다
            if (step && step.mode !== 'wait') {
                if (e.key === 'Enter' || e.key === ' ') {
                    if (document.activeElement !== nextBtn && document.activeElement !== skipBtn) {
                        e.preventDefault();
                        e.stopPropagation();
                        next();
                    }
                } else if (/^[1-6]$/.test(e.key)) {
                    e.stopPropagation();
                }
            }
        }

        function start() {
            if (active) return;
            active = true;
            root.hidden = false;
            document.body.classList.add('bgt-active');
            if (typeof config.onStart === 'function') config.onStart(api);
            window.addEventListener('resize', layout);
            window.addEventListener('scroll', layout, true);
            document.addEventListener('keydown', onKeydown, true);
            pollTimer = setInterval(tick, POLL_MS);
            enter(0);
            nextBtn.focus({ preventScroll: true });
        }

        function finish(completed) {
            if (!active) return;
            active = false;
            root.hidden = true;
            document.body.classList.remove('bgt-active');
            if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
            if (advanceTimer) { clearTimeout(advanceTimer); advanceTimer = null; }
            window.removeEventListener('resize', layout);
            window.removeEventListener('scroll', layout, true);
            document.removeEventListener('keydown', onKeydown, true);
            safeSet(config.storageKey, completed ? 'done' : 'skipped');
            if (typeof config.onExit === 'function') config.onExit(api, completed);
        }

        nextBtn.addEventListener('click', next);
        skipBtn.addEventListener('click', () => finish(false));

        const api = {
            start,
            next,
            exit: () => finish(false),
            isActive: () => active,
            hasSeen: () => safeGet(config.storageKey) !== null,
            markSeen: () => safeSet(config.storageKey, 'skipped')
        };
        return api;
    }

    // 첫 방문자에게 튜토리얼을 권유하는 작은 카드 (한 번만 표시)
    function offer(tutorial, opts) {
        // 허브의 '튜토리얼' 버튼(?tutorial=1)으로 들어오면 안내 카드 없이 바로 튜토리얼을 시작한다
        try {
            if (new URLSearchParams(window.location.search).get('tutorial') === '1') {
                setTimeout(() => { if (!tutorial.isActive()) tutorial.start(); }, 400);
                return;
            }
        } catch (e) { /* 주소를 읽을 수 없는 환경은 무시 */ }
        if (tutorial.hasSeen()) return;
        const card = document.createElement('div');
        card.className = 'bgt-offer';
        card.setAttribute('role', 'dialog');
        card.setAttribute('aria-label', '튜토리얼 안내');
        card.innerHTML = [
            '<strong class="bgt-offer-title">처음이신가요?</strong>',
            '<p class="bgt-offer-text">' + opts.text + '</p>',
            '<div class="bgt-offer-actions">',
            '  <button type="button" class="bgt-offer-skip">괜찮아요</button>',
            '  <button type="button" class="bgt-offer-go">튜토리얼 시작</button>',
            '</div>'
        ].join('');
        document.body.appendChild(card);
        const close = () => { card.remove(); };
        card.querySelector('.bgt-offer-skip').addEventListener('click', () => {
            tutorial.markSeen();
            close();
        });
        card.querySelector('.bgt-offer-go').addEventListener('click', () => {
            close();
            tutorial.start();
        });
    }

    window.BGTutorial = { create, offer };
})();
