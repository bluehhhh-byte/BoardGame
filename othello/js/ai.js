// #08 오델로 — AI 성향 (UMD: 브라우저 전역 OthelloAI / Node module.exports)
//  OthelloAI.chooseMove(game, personaId, rng, options) → { r, c } (항상 합법수)
//  · 내부에서 보드를 Int8Array(64)로 복사해 쓰므로 엔진 객체는 읽기만 한다.
//  · rng: () => [0,1). 생략하면 game.rng, 그것도 없으면 Math.random.
//  · options.noise (0~1): 그 확률로 성향이 고른 수 대신 다른 합법수를 무작위로 둔다(난이도용).
//  · options.depth: minimax 깊이(기본 4), options.exactEmpties: 완전 탐색 빈칸 수(기본 10).
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.OthelloAI = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    const EMPTY = 0;
    const PERSONAS = ['random', 'greedy', 'positional', 'mobility', 'corner_hunter', 'stable', 'minimax'];

    // ---------- 보드 기초 (Int8Array 64, idx = r*8+c) ----------
    const DR = [-1, -1, -1, 0, 0, 1, 1, 1], DC = [-1, 0, 1, -1, 1, -1, 0, 1];
    const RAYS = []; // RAYS[idx][dir] = [idx...]
    for (let i = 0; i < 64; i++) {
        const r = (i >> 3), c = (i & 7), rays = [];
        for (let d = 0; d < 8; d++) {
            const ray = [];
            let rr = r + DR[d], cc = c + DC[d];
            while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) { ray.push(rr * 8 + cc); rr += DR[d]; cc += DC[d]; }
            rays.push(ray);
        }
        RAYS.push(rays);
    }
    const CORNERS = [0, 7, 56, 63];
    const X_OF = { 0: 9, 7: 14, 56: 49, 63: 54 };           // 모서리 → X칸
    const C_OF = { 0: [1, 8], 7: [6, 15], 56: [48, 57], 63: [55, 62] }; // 모서리 → C칸
    const IS_CORNER = new Uint8Array(64); for (const k of CORNERS) IS_CORNER[k] = 1;
    const SQ_KIND = new Uint8Array(64); // 1 = X칸, 2 = C칸
    const CORNER_FOR = new Int8Array(64).fill(-1);
    for (const k of CORNERS) {
        SQ_KIND[X_OF[k]] = 1; CORNER_FOR[X_OF[k]] = k;
        for (const s of C_OF[k]) { SQ_KIND[s] = 2; CORNER_FOR[s] = k; }
    }

    // 위치 가중치표 (모서리 높음, X칸 낮음)
    const W = new Int16Array([
        120, -20, 20, 5, 5, 20, -20, 120,
        -20, -40, -5, -5, -5, -5, -40, -20,
        20, -5, 15, 3, 3, 15, -5, 20,
        5, -5, 3, 3, 3, 3, -5, 5,
        5, -5, 3, 3, 3, 3, -5, 5,
        20, -5, 15, 3, 3, 15, -5, 20,
        -20, -40, -5, -5, -5, -5, -40, -20,
        120, -20, 20, 5, 5, 20, -20, 120,
    ]);

    function boardFrom(game) {
        const b = new Int8Array(64);
        for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) b[r * 8 + c] = game.board[r][c];
        return b;
    }

    function flipsAt(b, idx, p) {
        if (b[idx] !== EMPTY) return null;
        const opp = 3 - p;
        let out = null;
        for (let d = 0; d < 8; d++) {
            const ray = RAYS[idx][d];
            let n = 0;
            while (n < ray.length && b[ray[n]] === opp) n++;
            if (n > 0 && n < ray.length && b[ray[n]] === p) {
                if (!out) out = [];
                for (let k = 0; k < n; k++) out.push(ray[k]);
            }
        }
        return out;
    }

    function listMoves(b, p) {
        const moves = [];
        for (let i = 0; i < 64; i++) {
            if (b[i] !== EMPTY) continue;
            const f = flipsAt(b, i, p);
            if (f) moves.push({ idx: i, flips: f });
        }
        return moves;
    }

    function countMoves(b, p) {
        let n = 0;
        for (let i = 0; i < 64; i++) if (b[i] === EMPTY && flipsAt(b, i, p)) n++;
        return n;
    }

    function applyMove(b, m, p) {
        const nb = b.slice();
        nb[m.idx] = p;
        for (const f of m.flips) nb[f] = p;
        return nb;
    }

    function counts(b) {
        let me1 = 0, me2 = 0;
        for (let i = 0; i < 64; i++) { if (b[i] === 1) me1++; else if (b[i] === 2) me2++; }
        return [me1, me2];
    }

    // ---------- 안정 돌 (절대 안 뒤집히는 돌) ----------
    // 4개 축 모두에서 (그 줄이 가득 찼거나, 한쪽 이웃이 벽이거나 같은 색 안정 돌)이면 안정.
    const AXES = [[0, 7], [1, 6], [2, 5], [3, 4]]; // DR/DC 방향 쌍 (반대 방향끼리)
    function stableSet(b) {
        const st = new Uint8Array(64);
        // 축별 '가득 찬 줄' 판정
        const full = new Uint8Array(64 * 4);
        for (let i = 0; i < 64; i++) {
            for (let a = 0; a < 4; a++) {
                let ok = b[i] !== EMPTY;
                if (ok) {
                    for (const d of AXES[a]) { for (const j of RAYS[i][d]) if (b[j] === EMPTY) { ok = false; break; } if (!ok) break; }
                }
                full[i * 4 + a] = ok ? 1 : 0;
            }
        }
        let changed = true;
        while (changed) {
            changed = false;
            for (let i = 0; i < 64; i++) {
                if (st[i] || b[i] === EMPTY) continue;
                let all = true;
                for (let a = 0; a < 4 && all; a++) {
                    if (full[i * 4 + a]) continue;
                    let axisOk = false;
                    for (const d of AXES[a]) {
                        const ray = RAYS[i][d];
                        if (ray.length === 0 || (st[ray[0]] && b[ray[0]] === b[i])) { axisOk = true; break; }
                    }
                    if (!axisOk) all = false;
                }
                if (all) { st[i] = 1; changed = true; }
            }
        }
        return st;
    }

    // ---------- 공통 선택 보조 ----------
    function pickBest(moves, scores, rng) {
        let best = -Infinity;
        for (const s of scores) if (s > best) best = s;
        const ties = [];
        for (let i = 0; i < moves.length; i++) if (scores[i] === best) ties.push(moves[i]);
        return ties.length === 1 ? ties[0] : ties[Math.floor(rng() * ties.length) % ties.length];
    }

    // ---------- 성향별 전략 ----------
    // 각 함수는 (b, me, moves, rng, opts) → 선택된 move 객체 {idx, flips}

    function pickRandom(b, me, moves, rng) {
        return moves[Math.floor(rng() * moves.length) % moves.length];
    }

    // 즉시 뒤집는 돌 수만 본다.
    function pickGreedy(b, me, moves, rng) {
        return pickBest(moves, moves.map((m) => m.flips.length), rng);
    }

    // 위치 가중치표 기준 '착수 후 보드 가치': 내 돌의 가중치 합 − 상대 돌의 가중치 합 (기동력·탐색 없음).
    function pickPositional(b, me, moves, rng) {
        const scores = moves.map((m) => {
            const nb = applyMove(b, m, me);
            let v = 0;
            for (let i = 0; i < 64; i++) { if (nb[i] === me) v += W[i]; else if (nb[i] !== EMPTY) v -= W[i]; }
            return v;
        });
        return pickBest(moves, scores, rng);
    }

    // 1수 앞: 착수 직후 내 기동력(다시 둘 수 있는 곳)과 상대 기동력의 차.
    function pickMobility(b, me, moves, rng) {
        const opp = 3 - me;
        const scores = moves.map((m) => {
            const nb = applyMove(b, m, me);
            const oppMob = countMoves(nb, opp);
            if (oppMob === 0) return 1000 + countMoves(nb, me); // 상대를 패스시키는 수
            return 2 * countMoves(nb, me) - 3 * oppMob;
        });
        return pickBest(moves, scores, rng);
    }

    // 모서리 우선 규칙표: 모서리 확보 > 상대에게 모서리를 내주지 않기 > X/C칸 회피 > 적게 뒤집기.
    function pickCornerHunter(b, me, moves, rng) {
        const opp = 3 - me;
        const oppCornersBefore = CORNERS.filter((k) => flipsAt(b, k, opp)).length;
        const scores = moves.map((m) => {
            if (IS_CORNER[m.idx]) return 10000 - m.flips.length;
            const nb = applyMove(b, m, me);
            const oppCornersAfter = CORNERS.filter((k) => flipsAt(nb, k, opp)).length;
            let s = -50 * Math.max(0, oppCornersAfter - oppCornersBefore) * 100;
            const kind = SQ_KIND[m.idx];
            if (kind) {
                const corner = CORNER_FOR[m.idx];
                if (b[corner] === EMPTY) s -= kind === 1 ? 600 : 300; // 모서리가 비었을 때만 위험
            }
            // 내가 이후 모서리를 노릴 수 있도록 내 모서리 접근권도 약간 보상
            s += 40 * CORNERS.filter((k) => flipsAt(nb, k, me)).length;
            return s - m.flips.length; // 조용한 수(적게 뒤집기)
        });
        return pickBest(moves, scores, rng);
    }

    // 안정 돌 차이를 키우고, 초반에는 돌을 적게 가진다.
    function pickStable(b, me, moves, rng) {
        const opp = 3 - me;
        const [n1, n2] = counts(b);
        const discs = n1 + n2;
        const early = discs < 36;
        const scores = moves.map((m) => {
            const nb = applyMove(b, m, me);
            const st = stableSet(nb);
            let mine = 0, theirs = 0, myDiscs = 0, oppDiscs = 0;
            for (let i = 0; i < 64; i++) {
                if (nb[i] === me) { myDiscs++; if (st[i]) mine++; }
                else if (nb[i] === opp) { oppDiscs++; if (st[i]) theirs++; }
            }
            let s = 30 * (mine - theirs);
            s += early ? -2 * (myDiscs - oppDiscs) : (myDiscs - oppDiscs);
            return s;
        });
        return pickBest(moves, scores, rng);
    }

    // ---------- minimax (알파-베타 + 반복 심화 + 종반 완전 탐색) ----------
    const WIN = 100000;
    function evalBoard(b, me) {
        const opp = 3 - me;
        let pos = 0, mc = 0, oc = 0;
        for (let i = 0; i < 64; i++) {
            if (b[i] === me) { pos += W[i]; mc++; }
            else if (b[i] === opp) { pos -= W[i]; oc++; }
        }
        const mm = countMoves(b, me), om = countMoves(b, opp);
        const empties = 64 - mc - oc;
        const mobTerm = (mm + om) ? 100 * (mm - om) / (mm + om + 2) : 0;
        const discTerm = empties < 20 ? (mc - oc) * (20 - empties) * 0.5 : 0;
        // 모서리를 잃은 X칸은 가중치표가 이미 벌점을 주지만, 모서리 점유 후에는 그 벌점을 풀어준다.
        let fix = 0;
        for (const k of CORNERS) {
            if (b[k] === EMPTY) continue;
            const sign = b[k] === me ? 1 : -1;
            const x = X_OF[k];
            if (b[x] === b[k]) fix += sign * 30;
        }
        return pos + mobTerm * 3 + discTerm + fix;
    }

    function orderMoves(moves, first) {
        return moves.sort((a, b) => {
            if (first >= 0) { if (a.idx === first) return -1; if (b.idx === first) return 1; }
            return W[b.idx] - W[a.idx];
        });
    }

    function makeSearcher(budget) {
        const st = { nodes: 0, aborted: false };
        const ABORT = {};
        // exact=true면 말단에서 돌 수 차이(최종 결과)로 평가
        function negamax(b, me, depth, alpha, beta, exact) {
            if (++st.nodes > budget) { st.aborted = true; throw ABORT; }
            const moves = listMoves(b, me);
            if (!moves.length) {
                const oppMoves = listMoves(b, 3 - me);
                if (!oppMoves.length) { // 종료
                    const [n1, n2] = counts(b);
                    const diff = me === 1 ? n1 - n2 : n2 - n1;
                    return diff > 0 ? WIN + diff : diff < 0 ? -WIN + diff : 0;
                }
                return -negamax(b, 3 - me, depth, -beta, -alpha, exact); // 패스(깊이 유지)
            }
            if (!exact && depth <= 0) return evalBoard(b, me);
            orderMoves(moves, -1);
            let best = -Infinity;
            for (const m of moves) {
                const v = -negamax(applyMove(b, m, me), 3 - me, depth - 1, -beta, -alpha, exact);
                if (v > best) best = v;
                if (v > alpha) alpha = v;
                if (alpha >= beta) break;
            }
            return best;
        }
        function searchRoot(b, me, moves, depth, exact, firstIdx) {
            orderMoves(moves, firstIdx);
            let alpha = -Infinity, bestMove = null, bestVal = -Infinity;
            const vals = [];
            for (const m of moves) {
                // 루트는 값 동률 비교를 위해 창을 (alpha-1)로 둔다(동률 수도 같은 값으로 평가).
                const v = -negamax(applyMove(b, m, me), 3 - me, depth - 1, -Infinity, -(alpha - 1), exact);
                vals.push([m, v]);
                if (v > bestVal) { bestVal = v; bestMove = m; }
                if (v > alpha) alpha = v;
            }
            return { bestMove, bestVal, vals };
        }
        return { st, searchRoot, ABORT };
    }

    function pickMinimax(b, me, moves, rng, opts) {
        if (moves.length === 1) return moves[0];
        const maxDepth = (opts && opts.depth) || 4;
        const exactEmpties = (opts && opts.exactEmpties) || 10;
        const [n1, n2] = counts(b);
        const empties = 64 - n1 - n2;

        // 종반: 완전 탐색 (노드 예산 안에서 끝나면 그 결과를 쓴다)
        if (empties <= exactEmpties) {
            const s = makeSearcher(700000);
            try {
                const res = s.searchRoot(b, me, moves.slice(), empties + 2, true, -1);
                return chooseTop(res.vals, rng);
            } catch (e) { if (e !== s.ABORT) throw e; }
        }

        // 일반: 반복 심화 (노드 예산 안에서 끝낸 가장 깊은 결과)
        const s = makeSearcher(250000);
        let best = null, firstIdx = -1;
        for (let d = 1; d <= maxDepth; d++) {
            try {
                const res = s.searchRoot(b, me, moves.slice(), d, false, firstIdx);
                best = res; firstIdx = res.bestMove.idx;
            } catch (e) { if (e !== s.ABORT) throw e; break; }
        }
        return best ? chooseTop(best.vals, rng) : pickPositional(b, me, moves, rng);
    }
    // 최고 평가값과 같은(루트 창 때문에 동률 구분이 정확한) 수들 중 무작위
    function chooseTop(vals, rng) {
        let best = -Infinity;
        for (const [, v] of vals) if (v > best) best = v;
        const top = vals.filter(([, v]) => v === best).map(([m]) => m);
        return top.length === 1 ? top[0] : top[Math.floor(rng() * top.length) % top.length];
    }

    const PICKERS = {
        random: pickRandom, greedy: pickGreedy, positional: pickPositional, mobility: pickMobility,
        corner_hunter: pickCornerHunter, stable: pickStable, minimax: pickMinimax,
    };

    function chooseMove(game, personaId, rng, options) {
        const picker = PICKERS[personaId];
        if (!picker) throw new Error('unknown Othello persona: ' + personaId);
        const rand = typeof rng === 'function' ? rng : (game.rng || Math.random);
        const me = game.turn;
        const b = boardFrom(game);
        const moves = listMoves(b, me);
        if (!moves.length) throw new Error('no legal moves for player ' + me);
        let pick = picker(b, me, moves, rand, options);
        const noise = options && Number.isFinite(options.noise) ? options.noise : 0;
        if (noise > 0 && moves.length > 1 && rand() < noise) {
            const others = moves.filter((m) => m.idx !== pick.idx);
            pick = others[Math.floor(rand() * others.length) % others.length];
        }
        return { r: pick.idx >> 3, c: pick.idx & 7 };
    }

    return { chooseMove, PERSONAS };
});
