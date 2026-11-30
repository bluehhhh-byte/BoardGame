# 🎲 BoardGame Suite — Tabletop Collection

명작 보드게임을 실제 테이블 앞에 앉은 감성 그대로 웹과 모바일에서 즐길 수 있는 **BoardGame Suite**입니다.

## 🌐 바로 플레이하기 (GitHub Pages)

- **#01 라스베가스 (Las Vegas)**: https://bluehhhh-byte.github.io/BoardGame/
- **#02 하이 소사이어티 (High Society — Belle Époque Salon Edition)**: https://bluehhhh-byte.github.io/BoardGame/high-society/

---

## 🎰 #01 LAS VEGAS
- **공식 규칙 완벽 구현**: 6개 카지노, 54장 공식 지폐 덱, 동점 상쇄(Tie Elimination), 공식 흰색 중립 주사위 변형 규칙 지원
- **단일 화면 피지컬 테이블탑**: 원목 프레임, 에메랄드 카지노 펠트, 종이 지폐 카드, 3D 아크릴 주사위, 모바일 하단 고정 트레이
- **인게임 튜토리얼**: 상단 `튜토리얼` 버튼 (첫 방문 시 안내). 주사위 3개짜리 연습 판을 직접 해 보며 굴리기·배치·동점 상쇄·정산을 배웁니다
- **검증**: `node tests/sim-eval.mjs` (1,000판 헤드리스 시뮬레이션 100% 통과)

## 🎩 #02 HIGH SOCIETY (Belle Époque Salon Edition)
- **벨 에포크 아르누보 16장 카드 일러스트**: 명품 `I~X`, 명예 `×2` 3장, 불명예 3장(`Faux Pas`·`Passé`·`Scandale`) 전용 일러스트 탑재
- **공식 규칙 & 역경매 완벽 구현**: 11종 프랑 지폐(`1k~25k`, 총 `106,000F`, 거스름돈 없음), 일반 상승 경매 vs 불명예 회피 역경매, 4번째 종료 트리거 즉시 종료 및 **최빈자 탈락(Cast Out)**
- **4대 실시간 심리전 시각화**: 종료 카드 출현 확률 게이지, 최빈자 탈락 감시 막대(오픈 분석 / 살롱 암기 모드 전환), 실시간 명성 수식, 실시간 호가 계단 차트 & 역경매 조명 반전
- **인게임 튜토리얼**: 상단 `튜토리얼` 버튼 (첫 방문 시 안내). 카드 4장짜리 연습 판으로 일반 경매·역경매·종료 카드·최빈자 탈락을 배웁니다
- **검증**: `node tests/hs-sim-eval.mjs` (룰 픽스처 5종 + 1,000판 4성향 AI 밸런스 시뮬레이션 100% 통과)
