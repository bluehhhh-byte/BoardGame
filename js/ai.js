// Tactical AI Engine for Las Vegas Board Game
// Uses live casino simulation, tie-weaponization (neutral dice), and personality weighting

class LasVegasAI {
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
