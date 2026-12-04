/* 가로등 골목 (Gaslight Lane) AI — UMD: 전역 GaslightAI, Node module.exports = { choose, DEFAULT_WEIGHTS, FEATURES }
 * 규칙: docs/spec/gaslight-rules.md
 * 완전 정보 게임: game 상태를 절대 변이하지 않으며, 사전 계산 테이블 + O(1) 증분 덩어리/불빛 계산으로 고속 평가한다.
 */
(function (root) {
  'use strict';

  const GaslightEngine = (typeof module !== 'undefined' && module.exports)
    ? require('./engine.js')
    : root.GaslightEngine;

  const { SIZE, PIECES, ORIS } = GaslightEngine;
  const N = SIZE * SIZE; // 36
  const NUM_PIECES = PIECES.length; // 9

  /**
   * 특징 정의 및 탐색 범위 (전략 연구소 strategy-lab 학습용)
   */
  const FEATURES = [
    { key: 'groupW', label: '덩어리 확장', min: 0.4, max: 3.0 },
    { key: 'lightW', label: '불빛 점수', min: 0.4, max: 3.0 },
    { key: 'oppLightDenyW', label: '상대 불빛 억제', min: 0.4, max: 3.0 },
    { key: 'grayW', label: '회색 공용 칸 차지', min: 0.0, max: 2.5 },
    { key: 'blockW', label: '상대 덩어리 견제', min: 0.0, max: 2.5 },
    { key: 'connectW', label: '연결·영역 잠재력', min: 0.0, max: 2.5 },
    { key: 'lampTimingW', label: '가로등 아끼기', min: 0.0, max: 2.5 },
    { key: 'lampSetupW', label: '가로등 자리 준비', min: 0.0, max: 2.0 },
    { key: 'bigFirstW', label: '큰 조각 선배치', min: 0.0, max: 2.0 },
    { key: 'packW', label: '빈틈 관리·배치 효율', min: 0.0, max: 1.8 },
  ];

  /**
   * 기본 평가 가중치 (사람이 설계한 기준선; 전략 연구소가 자기대국으로 최적화)
   */
  const DEFAULT_WEIGHTS = {
    groupW: 1.35,
    lightW: 1.25,
    oppLightDenyW: 1.35,
    grayW: 0.85,
    blockW: 0.90,
    connectW: 0.80,
    lampTimingW: 0.95,
    lampSetupW: 0.65,
    bigFirstW: 0.75,
    packW: 0.45,
  };

  // ---- 모듈 로드 시 1회 사전 계산 (고속·무할당 평가용) ----

  const PIECE_SIZE = Int8Array.from(PIECES.map((p) => p.length));
  // 후반에 끼워 넣기 어려운 조각일수록 큰 값 (0: 1칸 → 1.0: 일자 4칸)
  const PIECE_HARDNESS = Float64Array.from([0.0, 0.25, 0.55, 0.50, 1.0, 0.90, 0.85, 0.95, 0.80]);

  const NB = new Array(N);
  const CENTER_W = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const r = (i / SIZE) | 0;
    const c = i % SIZE;
    const list = [];
    if (r > 0) list.push(i - SIZE);
    if (r < SIZE - 1) list.push(i + SIZE);
    if (c > 0) list.push(i - 1);
    if (c < SIZE - 1) list.push(i + 1);
    NB[i] = Int8Array.from(list);
    CENTER_W[i] = 1 - (Math.abs(r - 2.5) + Math.abs(c - 2.5)) / 5;
  }

  // PLACE_CELLS[piece][ori][at]: 놓이는 칸 배열 (판 밖이면 null)
  // PLACE_ADJ[piece][ori][at]: 놓이는 칸 외부의 고유 상하좌우 이웃 칸 배열
  const PLACE_CELLS = new Array(NUM_PIECES);
  const PLACE_ADJ = new Array(NUM_PIECES);
  for (let p = 0; p < NUM_PIECES; p++) {
    const os = ORIS[p];
    PLACE_CELLS[p] = new Array(os.length);
    PLACE_ADJ[p] = new Array(os.length);
    for (let o = 0; o < os.length; o++) {
      const shape = os[o];
      const cellsByAt = new Array(N);
      const adjByAt = new Array(N);
      for (let at = 0; at < N; at++) {
        const r0 = (at / SIZE) | 0;
        const c0 = at % SIZE;
        let ok = true;
        const cs = new Array(shape.length);
        for (let k = 0; k < shape.length; k++) {
          const r = r0 + shape[k][0];
          const c = c0 + shape[k][1];
          if (r < 0 || r >= SIZE || c < 0 || c >= SIZE) { ok = false; break; }
          cs[k] = r * SIZE + c;
        }
        if (!ok) {
          cellsByAt[at] = null;
          adjByAt[at] = null;
          continue;
        }
        cs.sort((a, b) => a - b);
        const inPiece = new Uint8Array(N);
        for (let k = 0; k < cs.length; k++) inPiece[cs[k]] = 1;
        const seenAdj = new Uint8Array(N);
        const adjList = [];
        for (let k = 0; k < cs.length; k++) {
          const nbs = NB[cs[k]];
          for (let j = 0; j < nbs.length; j++) {
            const nb = nbs[j];
            if (!inPiece[nb] && !seenAdj[nb]) {
              seenAdj[nb] = 1;
              adjList.push(nb);
            }
          }
        }
        cellsByAt[at] = Int8Array.from(cs);
        adjByAt[at] = Int8Array.from(adjList);
      }
      PLACE_CELLS[p][o] = cellsByAt;
      PLACE_ADJ[p][o] = adjByAt;
    }
  }

  // ---- 재사용 작업 버퍼 (choose는 동기 함수이므로 단일 호출 내 안전하게 재사용) ----
  const hasLampAdj = new Uint8Array(N);
  const myUsable = new Uint8Array(N);
  const oppUsable = new Uint8Array(N);
  const myOpenDeg = new Uint8Array(N);
  const oppOpenDeg = new Uint8Array(N);
  const pieceLitMe = new Uint8Array(NUM_PIECES);
  const pieceLitOpp = new Uint8Array(NUM_PIECES);

  const myCompId = new Int8Array(N);
  const myCompSize = new Int8Array(N);
  const oppCompId = new Int8Array(N);
  const oppCompSize = new Int8Array(N);
  const adjOppCompMax = new Int8Array(N);

  const myTerrId = new Int8Array(N);
  const myTerrSize = new Int8Array(N);
  const myMainDist = new Int8Array(N);

  const lampMyGain = new Int8Array(N);
  const lampOppGain = new Int8Array(N);
  const lampMyOnlyEmpty = new Int8Array(N);
  const lampOppOnlyEmpty = new Int8Array(N);
  const lampGrayEmpty = new Int8Array(N);

  const queue = new Int8Array(N);
  const seenStamp = new Int32Array(N);
  const pieceStamp = new Int32Array(NUM_PIECES * 2);
  let globalStamp = 1;

  function nextStamp() {
    globalStamp++;
    if (globalStamp > 1000000000) {
      seenStamp.fill(0);
      pieceStamp.fill(0);
      globalStamp = 1;
    }
    return globalStamp;
  }

  /**
   * 현재 상태에서 최적의 합법 수 하나를 선택한다.
   * game 상태를 절대 변경하지 않는다.
   */
  function choose(game, rng, weights) {
    if (!game || game.isOver) return null;
    const moves = game.legalMoves();
    if (moves.length === 0) return null;
    if (moves.length === 1) return moves[0];

    const rand = rng || Math.random;
    const W = weights ? Object.assign({}, DEFAULT_WEIGHTS, weights) : DEFAULT_WEIGHTS;

    const me = game.current;
    const opp = 1 - me;
    const own = game.own;
    const pid = game.pid;
    const colors = game.colors;
    const usedMe = game.used[me];
    const usedOpp = game.used[opp];
    const myLamps = game.lamps[me];
    const oppLamps = game.lamps[opp];

    // 1. 판 기초 상태 1회 스캔
    pieceLitMe.fill(0);
    pieceLitOpp.fill(0);
    let occupied = 0;

    for (let i = 0; i < N; i++) {
      const o = own[i];
      if (o !== null) occupied++;
      let lampNear = 0;
      const nbs = NB[i];
      for (let j = 0; j < nbs.length; j++) {
        if (own[nbs[j]] === 'L') { lampNear = 1; break; }
      }
      hasLampAdj[i] = lampNear;
      if (o === null) {
        const col = colors[i];
        myUsable[i] = (col === me || col === 2) ? 1 : 0;
        oppUsable[i] = (col === opp || col === 2) ? 1 : 0;
      } else {
        myUsable[i] = 0;
        oppUsable[i] = 0;
        if (lampNear) {
          if (o === me) pieceLitMe[pid[i]] = 1;
          else if (o === opp) pieceLitOpp[pid[i]] = 1;
        }
      }
    }

    for (let i = 0; i < N; i++) {
      let md = 0, od = 0;
      const nbs = NB[i];
      for (let j = 0; j < nbs.length; j++) {
        const nb = nbs[j];
        if (myUsable[nb]) md++;
        if (oppUsable[nb]) od++;
      }
      myOpenDeg[i] = md;
      oppOpenDeg[i] = od;
    }

    // 2. 조각별 사용·불빛·남은 최대 조각 크기 집계
    let myLight = 0, oppLight = 0;
    let myPlacedCells = 0, oppPlacedCells = 0;
    let myUsedCount = 0, oppUsedCount = 0;
    let maxMyRemSize = 0, maxOppRemSize = 0;
    for (let k = 0; k < NUM_PIECES; k++) {
      const sz = PIECE_SIZE[k];
      if (usedMe[k]) {
        myUsedCount++;
        myPlacedCells += sz;
        if (pieceLitMe[k]) myLight += sz;
      } else if (sz > maxMyRemSize) {
        maxMyRemSize = sz;
      }
      if (usedOpp[k]) {
        oppUsedCount++;
        oppPlacedCells += sz;
        if (pieceLitOpp[k]) oppLight += sz;
      } else if (sz > maxOppRemSize) {
        maxOppRemSize = sz;
      }
    }
    const myRemPieces = NUM_PIECES - myUsedCount;
    const oppRemPieces = NUM_PIECES - oppUsedCount;

    // 3. 나와 상대의 건물 연결 요소(덩어리) 계산
    myCompId.fill(-1);
    oppCompId.fill(-1);
    let myCompCount = 0, myMaxGroup = 0;
    let oppCompCount = 0, oppMaxGroup = 0;

    for (let i = 0; i < N; i++) {
      if (own[i] === me && myCompId[i] === -1) {
        const cid = myCompCount++;
        let head = 0, tail = 0;
        queue[tail++] = i;
        myCompId[i] = cid;
        while (head < tail) {
          const cur = queue[head++];
          const nbs = NB[cur];
          for (let j = 0; j < nbs.length; j++) {
            const nb = nbs[j];
            if (own[nb] === me && myCompId[nb] === -1) {
              myCompId[nb] = cid;
              queue[tail++] = nb;
            }
          }
        }
        myCompSize[cid] = tail;
        if (tail > myMaxGroup) myMaxGroup = tail;
      } else if (own[i] === opp && oppCompId[i] === -1) {
        const cid = oppCompCount++;
        let head = 0, tail = 0;
        queue[tail++] = i;
        oppCompId[i] = cid;
        while (head < tail) {
          const cur = queue[head++];
          const nbs = NB[cur];
          for (let j = 0; j < nbs.length; j++) {
            const nb = nbs[j];
            if (own[nb] === opp && oppCompId[nb] === -1) {
              oppCompId[nb] = cid;
              queue[tail++] = nb;
            }
          }
        }
        oppCompSize[cid] = tail;
        if (tail > oppMaxGroup) oppMaxGroup = tail;
      }
    }

    const myScore = myMaxGroup + myLight;
    const oppScore = oppMaxGroup + oppLight;
    const amWinning = (myScore > oppScore) || (myScore === oppScore && myPlacedCells > oppPlacedCells);
    const isExactTie = (myScore === oppScore && myPlacedCells === oppPlacedCells);

    // 상대가 방금 쉬었고 내가 이미 앞서 있다면, 즉시 쉬어 승리를 확정!
    if (game.passes === 1 && amWinning) {
      for (let i = moves.length - 1; i >= 0; i--) {
        if (moves[i].type === 'pass') return moves[i];
      }
    }

    // 4. 내 확장 가능 영역(내 건물 + 내가 놓을 수 있는 빈 칸) 연결 요소 및 주 덩어리까지의 거리
    myTerrId.fill(-1);
    let myTerrCount = 0;
    let myMainTerrId = -1;
    for (let i = 0; i < N; i++) {
      if ((own[i] === me || myUsable[i]) && myTerrId[i] === -1) {
        const tid = myTerrCount++;
        let head = 0, tail = 0;
        queue[tail++] = i;
        myTerrId[i] = tid;
        while (head < tail) {
          const cur = queue[head++];
          if (own[cur] === me && myCompSize[myCompId[cur]] === myMaxGroup && myMaxGroup > 0) {
            myMainTerrId = tid;
          }
          const nbs = NB[cur];
          for (let j = 0; j < nbs.length; j++) {
            const nb = nbs[j];
            if ((own[nb] === me || myUsable[nb]) && myTerrId[nb] === -1) {
              myTerrId[nb] = tid;
              queue[tail++] = nb;
            }
          }
        }
        myTerrSize[tid] = tail;
      }
    }

    myMainDist.fill(99);
    if (myMaxGroup > 0) {
      let head = 0, tail = 0;
      for (let i = 0; i < N; i++) {
        if (own[i] === me && myCompSize[myCompId[i]] === myMaxGroup) {
          myMainDist[i] = 0;
          queue[tail++] = i;
        }
      }
      while (head < tail) {
        const cur = queue[head++];
        const dNext = myMainDist[cur] + 1;
        const nbs = NB[cur];
        for (let j = 0; j < nbs.length; j++) {
          const nb = nbs[j];
          if ((own[nb] === me || myUsable[nb]) && myMainDist[nb] > dNext) {
            myMainDist[nb] = dNext;
            queue[tail++] = nb;
          }
        }
      }
    }

    // 5. 각 빈 칸에 가로등을 세울 때의 정확한 나/상대 불빛 증가량 + 인접 상대 최대 덩어리
    for (let i = 0; i < N; i++) {
      let maxOppAdj = 0;
      const nbs = NB[i];
      if (own[i] !== null) {
        adjOppCompMax[i] = 0;
        lampMyGain[i] = 0;
        lampOppGain[i] = 0;
        continue;
      }
      const st = nextStamp();
      let gMe = 0, gOpp = 0;
      let meEmpty = 0, oppEmpty = 0, grayEmpty = 0;
      for (let j = 0; j < nbs.length; j++) {
        const nb = nbs[j];
        const o = own[nb];
        if (o === me) {
          const k = pid[nb];
          if (!pieceLitMe[k] && pieceStamp[k] !== st) {
            pieceStamp[k] = st;
            gMe += PIECE_SIZE[k];
          }
        } else if (o === opp) {
          const oc = oppCompSize[oppCompId[nb]];
          if (oc > maxOppAdj) maxOppAdj = oc;
          const k = pid[nb];
          const pk = NUM_PIECES + k;
          if (!pieceLitOpp[k] && pieceStamp[pk] !== st) {
            pieceStamp[pk] = st;
            gOpp += PIECE_SIZE[k];
          }
        } else if (o === null) {
          const col = colors[nb];
          if (col === me) meEmpty++;
          else if (col === opp) oppEmpty++;
          else grayEmpty++;
        }
      }
      adjOppCompMax[i] = maxOppAdj;
      lampMyGain[i] = gMe;
      lampOppGain[i] = gOpp;
      lampMyOnlyEmpty[i] = meEmpty;
      lampOppOnlyEmpty[i] = oppEmpty;
      lampGrayEmpty[i] = grayEmpty;
    }

    const hasPieceMoves = moves[0].type === 'piece';
    const progress = occupied >= 26 ? 1 : occupied / 26;
    const earlyFactor = 1 - progress;
    const hasPiece0 = !usedMe[0];
    const oppJustPassed = game.passes === 1;

    // 6. 모든 합법 수 고속 평가
    let bestMove = moves[0];
    let bestScore = -Infinity;
    let ties = 0;

    for (let mi = 0; mi < moves.length; mi++) {
      const m = moves[mi];
      let score = 0;

      if (m.type === 'piece') {
        const piece = m.piece;
        const cs = PLACE_CELLS[piece][m.ori][m.at];
        const adj = PLACE_ADJ[piece][m.ori][m.at];
        const sz = cs.length;
        const st = nextStamp();

        // (a) 정확한 덩어리 증가량
        let mergedSize = 0;
        let touchedComps = 0;
        let openMyNbs = 0;
        let bestLampSetup = 0;

        for (let j = 0; j < adj.length; j++) {
          const nb = adj[j];
          const o = own[nb];
          if (o === me) {
            const cid = myCompId[nb];
            if (seenStamp[cid] !== st) {
              seenStamp[cid] = st;
              mergedSize += myCompSize[cid];
              touchedComps++;
            }
          } else if (o === null) {
            if (myUsable[nb]) openMyNbs++;
            if (myLamps > 0) {
              // 이 조각이 아직 안 밝혀질 경우, nb를 미래 가로등 자리로 봤을 때의 순가치
              const curMy = lampMyGain[nb];
              const curOpp = lampOppGain[nb];
              const netIfLamp = curMy + sz - curOpp;
              if (netIfLamp > 0) {
                let pot = netIfLamp;
                if (curMy > 0) pot += 1.6; // 기존 내 미점등 조각과 함께 한 번에 2조각 이상 점등!
                if (colors[nb] === opp) pot += 0.9; // 상대 색 칸에 가로등을 세우면 내 땅 손실 없음
                if (pot > bestLampSetup) bestLampSetup = pot;
              }
            }
          }
        }

        const newCompSize = sz + mergedSize;
        const newMyGroup = newCompSize > myMaxGroup ? newCompSize : myMaxGroup;
        const dMyGroup = newMyGroup - myMaxGroup;

        // (b) 정확한 불빛 증가량 + 회색 칸·상대 견제·중심·거리 집계
        let litNow = 0;
        let grayBonus = 0;
        let blockBonus = 0;
        let minDist = 99;
        let centerSum = 0;
        let inPieceStamp = nextStamp();

        for (let k = 0; k < sz; k++) {
          const c = cs[k];
          seenStamp[c] = inPieceStamp;
          if (hasLampAdj[c]) litNow = 1;
          centerSum += CENTER_W[c];
          if (myMainDist[c] < minDist) minDist = myMainDist[c];

          if (colors[c] === 2) {
            let gVal = 0.70;
            if (oppOpenDeg[c] >= 1) gVal += 0.25;
            if (hasLampAdj[c]) gVal += 0.55;
            grayBonus += gVal;

            const oppAdj = adjOppCompMax[c];
            if (oppAdj > 0) {
              blockBonus += (oppAdj === oppMaxGroup ? 0.85 : 0.38);
            }
          }
          if (oppLamps > 0) {
            const oppNetLamp = lampOppGain[c] - lampMyGain[c];
            if (oppNetLamp >= 3) {
              blockBonus += oppNetLamp * 0.22;
            }
          }
        }

        const dMyLight = litNow ? sz : 0;

        // 핵심 점수 증가
        score = dMyGroup * W.groupW + dMyLight * W.lightW;
        // 타이브레이커(놓인 칸 수) 기본 가산
        score += sz * 0.14 * W.packW;

        // (c) 연결성·영역 잠재력
        const terrId = myTerrId[cs[0]];
        const terrSz = terrId >= 0 ? myTerrSize[terrId] : sz;
        if (myMaxGroup === 0) {
          const effTerr = terrSz < 16 ? terrSz : 16;
          score += (effTerr * 0.16 + (centerSum / sz) * 0.35) * W.connectW;
        } else {
          if (dMyGroup === 0) {
            if (minDist === 2) {
              score += (sz * 0.34 + (touchedComps > 0 ? 0.25 : 0)) * W.connectW;
            } else if (minDist === 3) {
              score += sz * 0.13 * W.connectW;
            } else if (terrId !== myMainTerrId) {
              score += (terrSz > myMaxGroup ? 0.12 : -0.38) * W.connectW;
            }
          } else {
            // 기존 주 덩어리에 붙어 자랄 때 2개 이상 덩어리 합류 시 추가 보너스
            if (touchedComps >= 2) score += 0.45 * W.connectW;
          }
          const effOpen = openMyNbs < 6 ? openMyNbs : 6;
          score += effOpen * 0.13 * earlyFactor * W.connectW;
          score += (terrSz < 18 ? terrSz : 18) * 0.03 * W.connectW;
        }

        // (d) 회색 칸 차지 & 상대 견제
        if (grayBonus > 0) {
          score += grayBonus * W.grayW * (oppRemPieces > 0 ? 1.0 : 0.25);
        }
        if (blockBonus > 0) {
          score += blockBonus * W.blockW * (oppRemPieces > 0 || oppLamps > 0 ? 1.0 : 0.15);
        }

        // (e) 가로등 자리 준비 (지금 당장 불이 안 켜졌지만 내 가로등이 남았을 때)
        if (!litNow && myLamps > 0 && bestLampSetup > 0) {
          score += Math.min(bestLampSetup, 10) * 0.13 * W.lampSetupW;
        }

        // (f) 큰 조각 선배치 / 작은 조각 아끼기
        score += (PIECE_HARDNESS[piece] - 0.5) * 1.1 * (1 - progress * 0.85) * W.bigFirstW;

        // (g) 빈틈 관리 (고립 1칸 구멍 생성 억제)
        if (W.packW > 0 && myRemPieces > 1) {
          let deadPockets = 0;
          for (let j = 0; j < adj.length; j++) {
            const nb = adj[j];
            if (!myUsable[nb]) continue;
            const deg = myOpenDeg[nb];
            if (deg === 0) continue;
            let covered = 0;
            const nbs2 = NB[nb];
            for (let t = 0; t < nbs2.length; t++) {
              if (seenStamp[nbs2[t]] === inPieceStamp) covered++;
            }
            if (deg - covered === 0) deadPockets++;
          }
          if (deadPockets > 0) {
            score -= deadPockets * (hasPiece0 ? 0.14 : 0.36) * W.packW;
          }
        }

        // 상대가 방금 쉬었고 내가 뒤진 상태라면 즉각 점수 증가를 최우선
        if (oppJustPassed && !amWinning) {
          score += (dMyGroup + dMyLight) * 0.6;
        }
      } else if (m.type === 'lamp') {
        const cell = m.cell;
        const dMyLight = lampMyGain[cell];
        const dOppLight = lampOppGain[cell];

        // (a) 정확한 즉각 불빛 순증가
        score = dMyLight * W.lightW - dOppLight * W.oppLightDenyW;

        // (b) 가로등 주변 빈 칸의 미래 불빛 가치 (상대에게 공짜 불빛을 열어 주면 감점!)
        const meEmp = lampMyOnlyEmpty[cell];
        const oppEmp = lampOppOnlyEmpty[cell];
        const grayEmp = lampGrayEmpty[cell];

        if (meEmp > 0 && myRemPieces > 0) {
          const cap = maxMyRemSize < 3.5 ? maxMyRemSize : 3.5;
          score += (cap * 0.20 + (meEmp - 1) * 0.25) * W.lightW * (0.4 + 0.6 * earlyFactor);
        }
        if (oppEmp > 0 && oppRemPieces > 0) {
          const cap = maxOppRemSize < 3.5 ? maxOppRemSize : 3.5;
          score -= (cap * 0.28 + (oppEmp - 1) * 0.35) * W.oppLightDenyW;
        }
        if (grayEmp > 0 && oppRemPieces > 0) {
          // 상대 차례가 바로 이어지므로 공용 회색 인접 칸은 상대가 먼저 챙길 위험이 큼
          score -= (0.55 + (grayEmp - 1) * 0.25) * W.oppLightDenyW;
        }

        // (c) 칸 색깔에 따른 영토·견제 효과
        const col = colors[cell];
        const oppAdj = adjOppCompMax[cell];
        if (col === opp) {
          score += 0.45 * W.blockW * (oppRemPieces > 0 ? 1.0 : 0.1);
          if (oppAdj > 0 && oppRemPieces > 0) {
            score += (oppAdj === oppMaxGroup ? 0.65 : 0.28) * W.blockW;
          }
        } else if (col === 2) {
          score += 0.35 * W.grayW * (oppRemPieces > 0 ? 1.0 : 0.1);
          if (oppAdj > 0 && oppRemPieces > 0) {
            score += (oppAdj === oppMaxGroup ? 0.45 : 0.20) * W.blockW;
          }
          if (myRemPieces > 0 && myOpenDeg[cell] >= 2 && myMainDist[cell] <= 1) {
            score -= 0.28 * W.connectW;
          }
        } else {
          // 내 색 칸 위에 가로등을 세우면 내 건물 자리를 1칸 소모
          if (myRemPieces > 0) {
            const pinch = (myMainDist[cell] <= 1 && myOpenDeg[cell] >= 2) ? 0.62 : 0.26;
            score -= pinch * W.connectW;
          }
        }

        // (d) 가로등 아끼기 (초중반에는 높은 순이득이 아니면 아껴 두었다가 나중에 다중 점등)
        if (hasPieceMoves && progress < 0.88) {
          const holdCost = (myLamps === 1 ? 3.2 : 2.3) * (1 - progress / 0.88);
          score -= holdCost * W.lampTimingW;
        }

        if (oppJustPassed && !amWinning) {
          score += (dMyLight - dOppLight) * 0.6;
        }
      } else {
        // pass
        if (oppJustPassed) {
          // amWinning인 경우는 위에서 이미 즉시 pass 반환함
          score = isExactTie ? -0.05 : -10000;
        } else {
          // passes === 0: 해로운 가로등 수보다 쉼이 나을 때만 쉬도록 기준선 설정
          score = (amWinning && !hasPieceMoves) ? 0.05 : -0.35;
        }
      }

      if (score > bestScore + 1e-9) {
        bestScore = score;
        bestMove = m;
        ties = 1;
      } else if (Math.abs(score - bestScore) <= 1e-9) {
        ties++;
        if (rand() * ties < 1) bestMove = m;
      }
    }

    return bestMove;
  }

  const api = { choose, DEFAULT_WEIGHTS, FEATURES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GaslightAI = api;
}(typeof self !== 'undefined' ? self : this));
