// #08 오델로 — 규칙 엔진 (UMD: 브라우저 전역 OthelloEngine / Node module.exports)
//  · 8×8, board[r][c] = 0 빈칸 / 1 흑 / 2 백, 흑 선공, 초기 중앙 4칸(백 d4,e5 / 흑 e4,d5)
//  · 둘 곳이 없으면 자동 패스, 양쪽 모두 둘 곳이 없으면 종료
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.OthelloEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    const SIZE = 8;
    const EMPTY = 0, BLACK = 1, WHITE = 2;
    const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

    function mulberry32(seed) {
        let a = seed >>> 0;
        const next = function () {
            let t = (a += 0x6d2b79f5);
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        // 진행 상태 읽기/쓰기 (clone이 난수열 위치를 그대로 복사하기 위함)
        next.getState = () => a;
        next.setState = (v) => { a = v >>> 0; };
        return next;
    }

    const inBounds = (r, c) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;
    const other = (p) => (p === BLACK ? WHITE : BLACK);

    class OthelloGame {
        constructor(opts) {
            const seed = opts && Number.isFinite(opts.seed) ? opts.seed >>> 0 : 1;
            this.seed = seed;
            this.rng = mulberry32(seed); // AI/외부에서 쓰는 재현 가능한 난수원
            this.board = Array.from({ length: SIZE }, () => new Array(SIZE).fill(EMPTY));
            this.board[3][3] = WHITE; this.board[3][4] = BLACK;
            this.board[4][3] = BLACK; this.board[4][4] = WHITE;
            this.turn = BLACK;
            this.isOver = false;
            this.moveCount = 0;
            this.passCount = 0;
            this.log = []; // { type:'move'|'pass', player, r, c, flipped }
        }

        _flipsAt(r, c, player) {
            const flips = [];
            if (!inBounds(r, c) || this.board[r][c] !== EMPTY) return flips;
            const opp = other(player);
            for (const [dr, dc] of DIRS) {
                const line = [];
                let rr = r + dr, cc = c + dc;
                while (inBounds(rr, cc) && this.board[rr][cc] === opp) {
                    line.push([rr, cc]);
                    rr += dr; cc += dc;
                }
                if (line.length && inBounds(rr, cc) && this.board[rr][cc] === player) {
                    for (const f of line) flips.push(f);
                }
            }
            return flips;
        }

        legalMoves(player = this.turn) {
            const moves = [];
            if (this.isOver) return moves;
            for (let r = 0; r < SIZE; r++) {
                for (let c = 0; c < SIZE; c++) {
                    if (this.board[r][c] !== EMPTY) continue;
                    const flips = this._flipsAt(r, c, player);
                    if (flips.length) moves.push({ r, c, flips });
                }
            }
            return moves;
        }

        play(r, c) {
            const fail = { success: false, flipped: [], passed: false, over: this.isOver };
            if (this.isOver || !Number.isInteger(r) || !Number.isInteger(c)) return fail;
            const flips = this._flipsAt(r, c, this.turn);
            if (!flips.length) return fail;
            const me = this.turn;
            this.board[r][c] = me;
            for (const [fr, fc] of flips) this.board[fr][fc] = me;
            this.moveCount++;
            this.log.push({ type: 'move', player: me, r, c, flipped: flips.length });

            let passed = false;
            const opp = other(me);
            if (this.legalMoves(opp).length) {
                this.turn = opp;
            } else if (this.legalMoves(me).length) {
                passed = true; // 상대 자동 패스, 내가 계속
                this.passCount++;
                this.log.push({ type: 'pass', player: opp });
            } else {
                this.isOver = true;
            }
            return { success: true, flipped: flips, passed, over: this.isOver };
        }

        score() {
            let black = 0, white = 0;
            for (const row of this.board) for (const v of row) {
                if (v === BLACK) black++; else if (v === WHITE) white++;
            }
            return { black, white };
        }

        get winner() {
            if (!this.isOver) return null;
            const s = this.score();
            return s.black > s.white ? BLACK : s.white > s.black ? WHITE : 0;
        }

        clone() {
            const g = Object.create(OthelloGame.prototype);
            g.seed = this.seed;
            g.rng = mulberry32(this.seed);
            if (typeof this.rng.getState === 'function') g.rng.setState(this.rng.getState()); // 진행 위치 복사
            g.board = this.board.map((row) => row.slice());
            g.turn = this.turn;
            g.isOver = this.isOver;
            g.moveCount = this.moveCount;
            g.passCount = this.passCount;
            g.log = this.log.map((e) => Object.assign({}, e));
            return g;
        }

        getStateSnapshot() {
            return {
                board: this.board.map((row) => row.slice()),
                turn: this.turn,
                isOver: this.isOver,
                moveCount: this.moveCount,
                passCount: this.passCount,
                score: this.score(),
                winner: this.winner,
                log: this.log.map((e) => Object.assign({}, e)),
            };
        }
    }

    return { OthelloGame, mulberry32, SIZE, EMPTY, BLACK, WHITE, DIRS };
});
