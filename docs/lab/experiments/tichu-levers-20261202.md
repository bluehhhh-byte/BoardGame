# 티츄 AI 레버 실험

기준: `balanced` 팀과 대결(변형 팀 승률, 50%가 동일). 변형당 600판, 좌석 교대, 95% 윌슨 CI. CI가 50%를 포함하면 영향 없음으로 본다.

| 변형 | 승률 | 95% CI | 판수 | 유의 |
|---|---|---|---|---|
| grandThreshold=18 | 49.0% | [45.0, 53.0] | 600 | · |
| grandThreshold=45 | 51.5% | [47.5, 55.5] | 600 | · |
| smallThreshold=12 | 27.8% | [24.4, 31.6] | 600 | ▼ 불리 |
| smallThreshold=45 | 54.5% | [50.5, 58.4] | 600 | ▲ 유리 |
| comboWeight=8 | 40.0% | [36.2, 44.0] | 600 | ▼ 불리 |
| comboWeight=80 | 38.0% | [34.2, 41.9] | 600 | ▼ 불리 |
| rankPenalty=0 | 42.7% | [38.8, 46.7] | 600 | ▼ 불리 |
| rankPenalty=40 | 39.5% | [35.7, 43.5] | 600 | ▼ 불리 |
| bombHoldPenalty=0 | 49.8% | [45.8, 53.8] | 600 | · |
| bombHoldPenalty=4000 | 51.7% | [47.7, 55.6] | 600 | · |
| bombTriggerPts=0 | 47.3% | [43.4, 51.3] | 600 | · |
| bombTriggerPts=60 | 51.5% | [47.5, 55.5] | 600 | · |
| bombTriggerOppCards=1 | 51.8% | [47.8, 55.8] | 600 | · |
| bombTriggerOppCards=10 | 52.3% | [48.3, 56.3] | 600 | · |
| yieldPartnerRank=4 | 44.3% | [40.4, 48.3] | 600 | ▼ 불리 |
| yieldPartnerRank=14 | 48.0% | [44.0, 52.0] | 600 | · |
| leadMahjongBonus=0 | 42.7% | [38.8, 46.7] | 600 | ▼ 불리 |
| leadMahjongBonus=500 | 51.3% | [47.3, 55.3] | 600 | · |
| supportPartnerTichu=0.2 | 51.7% | [47.7, 55.6] | 600 | · |
| supportPartnerTichu=1 | 51.7% | [47.7, 55.6] | 600 | · |
| passDragonToPartner=true | 49.3% | [45.3, 53.3] | 600 | · |
