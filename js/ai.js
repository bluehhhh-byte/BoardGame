// Tactical AI Engine for Las Vegas Board Game
// Uses live casino simulation, tie-weaponization (neutral dice), and personality weighting

// 성향별 몬테카를로(미래 예측) 가중치: 0이면 기존 휴리스틱만 사용
const LV_AI_TUNING = window.LV_AI_TUNING = {
    aggressive: { mcWeight: 0,   dieValue: 9000, samples: 0 },
    greedy:     { mcWeight: 0,   dieValue: 9000, samples: 0 },
    tactical:   { mcWeight: 3.0, dieValue: 7500, samples: 24 },
    balanced:   { mcWeight: 1.0, dieValue: 7500, samples: 12 }
};

class LasVegasAI {
    // 내 차례 이후 상대(및 중립) 주사위가 어디에 떨어질지 간단한 규칙으로 여러 번 시뮬레이션한다.
    // 반환: samples[i][casinoNumber] = { [playerId|neutral]: count }
    sampleOpponentFutures(game, player, count) {
        const players = game.players;
        const myIdx = players.findIndex(p => p.id === player.id);
        const order = [];
        for (let k = 1; k < players.length; k++) order.push(players[(myIdx + k) % players.length]);
        const NEU = window.NEUTRAL_ID;
        const samples = [];
        for (let s = 0; s < count; s++) {
            const add = [null, {}, {}, {}, {}, {}, {}];
            const rem = order.map(p => ({ id: p.id, own: p.diceRemaining, neu: p.neutralRemaining }));
            let guard = 0;
            while (rem.some(r => r.own + r.neu > 0) && guard++ < 60) {
                for (const r of rem) {
                    if (r.own + r.neu <= 0) continue;
                    const oc = [0, 0, 0, 0, 0, 0, 0], nc = [0, 0, 0, 0, 0, 0, 0];
                    for (let i = 0; i < r.own; i++) oc[1 + Math.floor(Math.random() * 6)]++;
                    for (let i = 0; i < r.neu; i++) nc[1 + Math.floor(Math.random() * 6)]++;
                    let bestF = 1, bestV = -1;
                    for (let f = 1; f <= 6; f++) {
                        const c = oc[f] + nc[f];
                        if (c === 0) continue;
                        const v = c * (1 + (game.casinos[f - 1].bills[0] || 0) / 30000) + Math.random() * 0.4;
                        if (v > bestV) { bestV = v; bestF = f; }
                    }
                    if (oc[bestF] > 0) add[bestF][r.id] = (add[bestF][r.id] || 0) + oc[bestF];
                    if (nc[bestF] > 0) add[bestF][NEU] = (add[bestF][NEU] || 0) + nc[bestF];
                    r.own -= oc[bestF];
                    r.neu -= nc[bestF];
                }
            }
            samples.push(add);
        }
        return samples;
    }

    // 한 카지노 최종 상태에서 내 상금 (동점 상쇄 규칙 포함)
    payoutFor(casino, myId, extraOwn, extraNeutral, add) {
        const NEU = window.NEUTRAL_ID;
        const counts = {};
        for (const id in casino.dice) counts[id] = casino.dice[id] || 0;
        counts[myId] = (counts[myId] || 0) + extraOwn;
        if (extraNeutral) counts[NEU] = (counts[NEU] || 0) + extraNeutral;
        if (add) for (const id in add) counts[id] = (counts[id] || 0) + add[id];
        const freq = {};
        for (const id in counts) if (counts[id] > 0) freq[counts[id]] = (freq[counts[id]] || 0) + 1;
        const mine = counts[myId] || 0;
        if (mine <= 0 || freq[mine] > 1) return 0;
        let rank = 1;
        for (const id in counts) {
            const c = counts[id];
            if (c > mine && freq[c] === 1) rank++;
        }
        return casino.bills[rank - 1] || 0;
    }

    // 미래 예측 기반 한계 기대 상금: (이번 배치 후 기대 상금) - (이번 배치 없이 기대 상금)
    marginalFutureValue(game, player, num, grp, samples) {
        const casino = game.casinos[num - 1];
        let withSum = 0, withoutSum = 0;
        for (const smp of samples) {
            withSum += this.payoutFor(casino, player.id, grp.ownCount, grp.neutralCount, smp[num]);
            withoutSum += this.payoutFor(casino, player.id, 0, 0, smp[num]);
        }
        return (withSum - withoutSum) / samples.length;
    }

    chooseBestNumber(game, player, roll) {
        const groups = game.getRollGroups(roll);
        const numbers = Object.keys(groups).map(Number);
        if (numbers.length === 1) return numbers[0];

        // 현재 선두 라이벌 파악
        const maxOpponentCash = Math.max(
            0,
            ...game.players.filter(p => p.id !== player.id).map(p => p.cash)
        );

        let bestNum = numbers[0];
        let bestScore = -Infinity;

        const tune = LV_AI_TUNING[player.personality] || LV_AI_TUNING.balanced;
        const futures = tune.mcWeight > 0 ? this.sampleOpponentFutures(game, player, tune.samples) : null;

        numbers.forEach(num => {
            const grp = groups[num];
            const sim = game.simulatePlacement(player.id, num, grp.ownCount, grp.neutralCount);
            const casino = game.casinos[num - 1];

            let score = 0;

            // 1. 순수 예상 수익 변화 (가장 중요한 기준)
            score += (sim.cashDelta / 1000) * 1.8;

            // 2. 최종 예상 획득 금액 자체에 대한 가산점
            score += (sim.afterCash / 1000) * 0.7;

            // 3. 주사위 소모 효율 (적은 주사위로 큰 돈을 먹으면 보너스, 헛소모는 페널티)
            if (sim.afterCash > 0) {
                score += (sim.afterCash / (grp.totalCount * 10000)) * 9;
            } else {
                // 수익이 0인데 내 주사위를 많이 태우는 것은 큰 손해
                score -= grp.ownCount * 18;
            }

            // 4. 동점 상쇄(Tie Elimination) 처리
            if (sim.isMyTieAfter) {
                // 내 주사위가 동점으로 상쇄되는 경우
                score -= 42;
                // 단, 공격형 성향이면서 고액($70K+) 선두 라이벌을 같이 끌어내리는 물귀신 작전이면 보너스
                if (sim.newlyEliminatedOpponents.length > 0 && casino.bills[0] >= 70000) {
                    const hitLeader = sim.newlyEliminatedOpponents.some(o => o.player.cash >= maxOpponentCash);
                    if (player.personality === 'aggressive' && hitLeader) {
                        score += 55;
                    } else if (player.personality === 'tactical') {
                        score += 20;
                    }
                }
            } else if (sim.newlyEliminatedOpponents.length > 0) {
                // 나는 안 죽고 중립 주사위 등으로 상대방만 동점 탈락시켰다면 대박!
                score += 48 + (casino.bills[0] / 10000) * 4;
            }

            // 5. 중립 주사위만 털어내기 전략 (내 주사위는 아끼면서 턴 넘기기)
            if (grp.ownCount === 0 && grp.neutralCount > 0) {
                score += 24;
            }

            // 6. 성향별 가중치
            if (player.personality === 'greedy') {
                if (casino.bills[0] >= 80000) score += 26;
                if (sim.myRankAfter === 1) score += 16;
            } else if (player.personality === 'tactical') {
                // 빈 카지노 선점 및 2등 상금 노리기
                if (sim.before.entries.length === 0) score += 18;
                if (casino.bills.length >= 2 && sim.afterCash >= 30000) score += 14;
            } else if (player.personality === 'aggressive') {
                // 선두 경쟁자 견제
                const humanInCasino = (casino.dice[0] || 0) > 0;
                if (humanInCasino && sim.myRankAfter === 1) score += 18;
            }

            // 7. 미래 예측(몬테카를로): 남은 상대 주사위까지 고려한 한계 기대 상금에서 주사위 소모 기회비용을 뺀다
            if (futures) {
                const ev = this.marginalFutureValue(game, player, num, grp, futures);
                score += tune.mcWeight * (ev - tune.dieValue * grp.ownCount) / 1000 * 1.5;
            }

            // 미세한 노이즈로 매 판 단조로움 방지
            score += Math.random() * 4;

            if (score > bestScore) {
                bestScore = score;
                bestNum = num;
            }
        });

        return bestNum;
    }
}

window.aiEngine = new LasVegasAI();
