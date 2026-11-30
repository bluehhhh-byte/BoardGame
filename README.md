# 🎲 BoardGame Suite — Tabletop Collection

명작 보드게임을 실제 테이블 앞에 앉은 감성 그대로 웹과 모바일에서 즐길 수 있는 **BoardGame Suite**입니다.

## 🌐 바로 플레이하기 (GitHub Pages)

- **#01 라스베가스 (Las Vegas)**: https://bluehhhh-byte.github.io/BoardGame/
- **#02 하이 소사이어티 (High Society — Belle Époque Salon Edition)**: https://bluehhhh-byte.github.io/BoardGame/high-society/
- **#03 라이어스 다이스 (Liar's Dice — Smugglers' Tavern Edition)**: https://bluehhhh-byte.github.io/BoardGame/liars-dice/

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

## 🎲 #03 LIAR'S DICE (Smugglers' Tavern Edition)
- **표준 규칙(Perudo/Dudo 계열)**: 2~5인, 주사위 5개씩, **1은 만능**, 1 입찰은 절반(올림)·1에서 다른 눈은 ×2+1, 첫 입찰은 1 금지(1개 남았을 땐 가능), 도전 패자가 주사위 1개를 잃고 다음 라운드 시작, 마지막 1명 우승. 옵션 **정확히(Calza)** 규칙 지원
- **4성향 AI**: 계산형·허세형·소심형·추적형 (상대 컵은 보지 않고 확률과 입찰 기록만 사용). 로비에서 AI 성향 선택
- **확률 힌트**: 상대 주장과 내 입찰이 참일 확률을 실시간 막대로 표시 (끌 수 있음)
- **인게임 튜토리얼**: 상단 `튜토리얼` 버튼 (첫 방문 시 안내). 정해진 한 라운드로 입찰·1의 만능·거짓말! 도전과 컵 공개를 배웁니다
- **검증**: `node tests/ld-sim-eval.mjs` (규칙 픽스처 11종 + 1,000판 4성향 AI 시뮬레이션, AI 불법 행동 0건)
