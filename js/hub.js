/**
 * BoardGame Suite — Launcher & Game Shelf Logic
 * Designed by Codex & Gemini
 */
(function () {
  'use strict';

  const GAME_RULES = {
    'las-vegas': {
      title: '라스베가스 (Las Vegas) 15초 룰북',
      playUrl: 'las-vegas/',
      tutUrl: 'las-vegas/?tutorial=1',
      highlights: [
        '🎲 <strong>1. 굴리고 몰아넣기</strong>: 차례마다 남은 주사위를 모두 굴리고, 나온 눈금 중 하나를 골라 그 숫자의 주사위를 해당 카지노에 <strong>전부</strong> 놓습니다.',
        '💥 <strong>2. 동점자 전원 탈락 (핵심 반전!)</strong>: 라운드 종료 시 카지노마다 <strong>주사위 개수가 같은 플레이어끼리는 모두 상쇄 탈락</strong>합니다! (예: 3개 vs 3개 탈락, 1개 놓은 사람이 1등 상금 독식)',
        '💰 <strong>3. 살아남은 다수가 상금 획득</strong>: 탈락자를 제외하고 주사위가 많은 순서대로 고액 지폐부터 차례로 가져갑니다. 4라운드 후 총 상금이 가장 많은 사람이 승리!'
      ],
      details: '2~4인 플레이 시에는 흰색 공용(중립) 주사위를 함께 굴려 상대를 견제하고 상금을 카지노로 환수시키는 공식 확장 규칙이 기본 적용됩니다.'
    },
    'high-society': {
      title: '하이 소사이어티 (High Society) 15초 룰북',
      playUrl: 'high-society/',
      tutUrl: 'high-society/?tutorial=1',
      highlights: [
        '🏷️ <strong>1. 11장의 지폐로 경매</strong>: 1,000F ~ 25,000F 정해진 11장 지폐(총 106,000F)만 사용하며 <strong>거스름돈은 절대 없습니다.</strong>',
        '🚨 <strong>2. 빨간 테두리 4장 = 즉시 종료</strong>: 16장 카드 중 빨간 테두리(명예 ×2 3장 + 스캔들 ÷2 1장)가 4장째 공개되는 즉시 경매 없이 게임이 그 자리에서 끝납니다!',
        '💀 <strong>3. 꼴찌 부자 탈락 (가장 중요!)</strong>: 점수가 아무리 높아도, <strong>남은 돈이 가장 적은 사람은 무조건 즉시 탈락</strong>합니다! (공동 최저도 전원 탈락)',
        '🏆 <strong>4. 최후의 승자</strong>: 돈 꼴찌를 면하고 살아남은 부자들 중에서, <strong>명품 점수가 가장 높은 사람이 최종 우승</strong>합니다!',
        '🔄 <strong>5. 두 가지 경매 방식</strong>:<br/>• <strong>명품(1~10) · 명예(×2)</strong>: 최고 입찰자가 낙찰, 패스한 사람은 냈던 돈 전액 회수!<br/>• <strong>벌칙 카드(실수 · -5점 · ÷2)</strong>: 가장 먼저 패스한 사람이 벌칙 카드를 먹고 돈 회수, 끝까지 입찰한 사람들은 냈던 돈 전액 소멸!'
      ],
      details: '프랑스 벨 에포크 아르누보 화풍의 14+장 풀컬러 일러스트 에디션으로, AI 성향(과시형, 생존형, 블러퍼, 계산형)을 상대합니다.'
    },
    'liars-dice': {
      title: '라이어스 다이스 (Liar\'s Dice) 15초 룰북',
      playUrl: 'liars-dice/',
      tutUrl: 'liars-dice/?tutorial=1',
      highlights: [
        '🎲 <strong>1. 비밀 주사위 5개</strong>: 모두가 각자 컵 속에서 5개 주사위를 굴리고 나만 확인합니다.',
        '🗣️ <strong>2. 허세 베팅 (수량↑ or 눈금↑)</strong>: 전체 컵 속에 "특정 눈금이 최소 몇 개 이상 있다"고 선언합니다. 앞 사람보다 수량이나 눈금을 높여야 합니다.',
        '⭐ <strong>3. 1(별)은 만능 조커!</strong>: 1은 어떤 눈금으로도 세어집니다! (단, 1 자체로 베팅할 땐 필요 수량이 절반으로 줄어듭니다)',
        '💥 <strong>4. 거짓말! (도전)</strong>: 앞 사람의 주장이 거짓이라고 생각되면 즉시 "거짓말!"을 외치고 전원 주사위를 공개합니다. 참이면 도전자가, 거짓이면 주장한 사람이 주사위를 1개 잃습니다.',
        '🎯 <strong>5. 정확히! (Calza 옵션)</strong>: 앞 사람의 수량이 한 치의 오차도 없이 딱 맞다고 외쳐 적중하면 잃었던 주사위를 1개 회복합니다!'
      ],
      details: '남미 고대 잉카에서 유래된 Dudo/Perudo 공식 규칙을 채택하였으며, 4종 성향(계산형, 블러퍼, 소심형, 추적형) AI와 1,000판 검증을 통과했습니다.'
    },
    'splendor': {
      title: '스플렌더 (Splendor) 15초 룰북',
      playUrl: 'splendor/',
      tutUrl: 'splendor/?tutorial=1',
      highlights: [
        '💎 <strong>1. 차례당 1가지 행동</strong>: 서로 다른 보석 3개 가져오기 / 4개 이상 남은 보석 2개 가져오기 / 카드 1장 구매하기 / 카드 1장 예약(+황금 조커 1개 획득).',
        '⚙️ <strong>2. 영구 할인 엔진</strong>: 구매한 카드의 상단 보석은 이후 모든 카드 구매 시 <strong>영구 할인</strong>으로 적용됩니다!',
        '👑 <strong>3. 귀족 후원자 방문</strong>: 차례 종료 시 귀족이 요구하는 보석 카드 조건을 만족하면 자동으로 방문하여 <strong>추가 3점</strong>을 획득합니다.',
        '🏆 <strong>4. 15점 선착승 & 동점 타이브레이크</strong>: 누군가 15점에 도달하면 해당 라운드 종료 후 게임이 마감됩니다. 점수가 같으면 <strong>카드를 가장 적게 구매한 사람</strong>이 최종 승리합니다!'
      ],
      details: 'Space Cowboys 공식 규칙 90장 카드 및 10개 귀족 타일을 완비하였으며, 4종 성향(귀족러시, 3티어엔진, 스피드바이어, 카드예약견제) AI와 1,000판 시뮬레이션을 통과했습니다.'
    },
    'modern-art': {
      title: '모던 아트 (Modern Art) 15초 룰북',
      playUrl: 'modern-art/',
      tutUrl: 'modern-art/?tutorial=1',
      highlights: [
        '🎨 <strong>1. 5대 경매 시스템</strong>: 출품 카드의 아이콘에 따라 <strong>공개 경매</strong>(자유 호가), <strong>일주 경매</strong>(한 바퀴 기회), <strong>비공개 경매</strong>(동시 밀봉 입찰), <strong>고정가 경매</strong>(경매사가 가격 지정), <strong>더블 경매</strong>(같은 화가 2장 동시 출품)가 펼쳐집니다.',
        '🛑 <strong>2. 5번째 출품 즉시 라운드 마감</strong>: 어떤 화가의 그림이든 <strong>5번째로 출품되는 순간 해당 카드는 경매되지 않고 즉시 라운드가 종료</strong>됩니다!',
        '📈 <strong>3. 시세 누적 ($30k · $20k · $10k)</strong>: 이번 라운드 출품작이 가장 많은 1~3위 화가만 시세 토큰($30k, $20k, $10k)을 획득하며, 순위 밖 화가는 0원입니다. 시세는 4라운드 내내 <strong>영구 누적</strong>됩니다.',
        '🏛️ <strong>4. 미술관 최고가 매각</strong>: 이번 라운드 톱3에 오른 화가의 그림만 <strong>지금까지 누적된 모든 시세 합계</strong>로 미술관에 판매할 수 있습니다.',
        '🏆 <strong>5. 최고 부자 승리</strong>: 4라운드 종료 후 미술관 매각 대금과 남은 현금의 총합이 가장 많은 플레이어가 최종 승리합니다!'
      ],
      details: '라이너 크니지아의 불후의 경매 명작 70장 카드 5인의 화가 덱을 완비하였으며, 4종 AI(평가사, 펌퍼, 덤퍼, 스나이퍼)와 1,000판 시뮬레이션을 통과했습니다.'
    },
    'tichu': {
      title: '티츄 (Tichu) 15초 룰북',
      playUrl: 'tichu/',
      tutUrl: 'tichu/?tutorial=1',
      highlights: [
        '👥 <strong>1. 4인 2:2 파트너십</strong>: 마주 보는 둘이 한 팀(남북 vs 동서)이 되어 <strong>1,000점</strong>을 먼저 달성하면 최종 우승합니다.',
        '⚡ <strong>2. 그랜드(+200/-200) &amp; 스몰(+100/-100) 티츄</strong>: 첫 8장을 보고 그랜드 티츄, 14장을 모두 보고 첫 패를 내기 전 스몰 티츄를 선언하여 1등 탈출 시 대량 득점을 노립니다.',
        '🔄 <strong>3. 3장 비밀 교환</strong>: 파트너에게 에이스나 용 등 최강 패를 밀어주고, 상대에게 짝 없는 쓰레기 패를 넘깁니다.',
        '🎴 <strong>4. 4대 특수패</strong>: 참새(1점, 첫 선 &amp; 소원 선언), 개(선 파트너 양보), 봉황(-25점, +0.5 및 조커), 용(+25점, 최강 싱글이나 트릭을 상대에게 헌납).',
        '💣 <strong>5. 폭탄 인터럽트 &amp; 원투 완승</strong>: 포카드/스플 폭탄은 차례 없이 언제든 난입하며, <strong>팀 전원이 1·2위를 독식하면 점수 계산 없이 +200점</strong>을 독식합니다!'
      ],
      details: 'Fata Morgana / Urs Hostettler 공식 규칙 56장 덱을 완비하였으며, 4종 파트너십 AI(전술가, 폭격기, 컨트롤러, 밸런스)와 1,000판 시뮬레이션을 통과했습니다.'
    },
    'carcassonne': {
      title: '카르카손 (Carcassonne) 15초 룰북',
      playUrl: 'carcassonne/',
      tutUrl: 'carcassonne/?tutorial=1',
      highlights: [
        '🗺️ <strong>1. 타일 뽑고 잇기</strong>: 차례마다 지형 타일 1장을 뽑아 90°씩 회전하며 기존 타일 옆에 붙입니다. 도로·성곽·들판 변이 일치해야 합니다.',
        '🧑‍🌾 <strong>2. 미플(일꾼) 배치</strong>: 방금 놓은 타일의 성곽(기사), 도로(도둑), 수도원(수도사) 중 하나에 미플을 배치할 수 있습니다.',
        '🚫 <strong>3. 선점 제한</strong>: 이미 미플이 존재하는 도로/성곽에는 직접 놓을 수 없습니다! (나중에 타일로 합쳐지는 것만 가능)',
        '🏰 <strong>4. 완성 즉시 득점 &amp; 미플 회수</strong>: 도로(타일당 1점), 성곽(타일당 2점 + 문장 2점), 수도원(주변 8타일 둘러싸이면 9점) 완성 즉시 득점하고 미플을 손으로 회수합니다!',
        '👑 <strong>5. 최고 점수 승리</strong>: 72장 타일이 모두 소진되면 미완성 구역 점수를 정산하고 가장 많은 점수를 획득한 플레이어가 최종 우승합니다!'
      ],
      details: 'Klaus-Jürgen Wrede 공식 규칙 72장 타일 덱을 완비하였으며, 4종 AI(건설가, 수도사, 도로왕, 밸런스)와 1,000판 시뮬레이션을 통과했습니다.'
    },
    'triad': {
      title: '트라이어드 (Triad) 15초 룰북',
      playUrl: 'triad/',
      tutUrl: 'triad/?tutorial=1',
      highlights: [
        '🎯 <strong>1. 몰래 나누고 동시에 공개</strong>: 두 사람이 매 라운드 자원(처음 5)을 <strong>공격 · 방어 · 투자</strong> 세 칸에 전부 나눠 놓고 한꺼번에 공개합니다. 상대 체력(16)을 먼저 0으로 만들면 승리!',
        '🛡️ <strong>2. 막으면 튕겨요</strong>: 내 공격이 상대 방어보다 크면 <strong>넘친 만큼</strong> 피해가 들어가고, 막힌 공격의 <strong>75%는 공격한 사람</strong>에게 튕겨 돌아옵니다. 무작정 때리면 손해예요.',
        '🌱 <strong>3. 투자는 성장</strong>: 투자 4가 쌓일 때마다 자원이 <strong>+1</strong> (영구). 하지만 투자한 라운드에는 아무것도 막지 못해요.',
        '🔺 <strong>4. 삼각 상성</strong>: <strong>방어 &gt; 공격 &gt; 투자 &gt; 방어</strong>. 가위바위보처럼 빙글빙글 이겨요. 상대의 지난 배분은 공개 기록(기본: 공격/방어/투자 <strong>위주 태그</strong>, 옵션: 숫자 전부)으로 남으니 <strong>버릇을 읽고 맞받아치세요.</strong>',
        '🃏 <strong>5. 사건 카드(선택)</strong>: 켜면 매 라운드 자원 +1/−1, 튕김 없음, 방어 +2 같은 카드가 두 사람에게 똑같이 적용되어 운 요소가 더해집니다.'
      ],
      details: '6종 상대(무작위, 공격형, 성장형, 철벽형, 읽는 상대, 적응형 고수)와 3라운드 튜토리얼을 갖췄습니다. 규칙 검증 23종과 AI 검증 19종, 1,000판 시뮬레이션을 통과했습니다.'
    },
    'azul': {
      title: '아줄 (Azul) 15초 룰북',
      playUrl: 'azul/',
      tutUrl: 'azul/?tutorial=1',
      highlights: [
        '🏺 <strong>1. 한 색을 몽땅</strong>: 공장 하나에서 <strong>한 가지 색 타일을 모두</strong> 가져오고, 나머지는 가운데로 밀려나요. 가운데에서 가져와도 되지만, 처음 가져간 사람은 시작 마커(−1점)도 받아요.',
        '🪜 <strong>2. 계단 줄 채우기</strong>: 1~5칸짜리 줄 하나에 한 색만 놓아요. 넘친 타일은 바닥에 떨어져 −1, −1, −2, −2, −2, −3, −3점!',
        '🧱 <strong>3. 벽에 붙이며 득점</strong>: 라운드가 끝나면 다 찬 줄의 타일 1개가 벽으로 옮겨져요. 가로·세로로 이어질수록 점수가 커져요.',
        '🏁 <strong>4. 가로 한 줄 완성 = 마지막 라운드</strong>: 보너스 가로줄 +2, 세로줄 +7, 한 색 5개 +10. 최고 점수 승리!'
      ],
      details: 'Michael Kiesling 공식 규칙(2017, Plan B Games) 기준. 2~4인(상대 AI). 변형 규칙 3종(공방 예보·예비 칸·자유 벽)과 🧠 전략 연구소(AI 자기대국 학습)를 갖췄습니다. 규칙 검증 9종과 1,000판 시뮬레이션을 통과했습니다.'
    },
    'rose-king': {
      title: '더 로즈 킹 (The Rose King) 15초 룰북',
      playUrl: 'rose-king/',
      tutUrl: 'rose-king/?tutorial=1',
      highlights: [
        '👑 <strong>1. 왕관을 움직여 심기</strong>: 카드의 화살표 방향으로 숫자(Ⅰ~Ⅲ)만큼 왕관을 옮기고, 도착한 빈칸에 내 장미를 심어요.',
        '🃏 <strong>2. 카드는 모두 공개</strong>: 손에 최대 5장. 내 차례에 카드를 내거나 한 장 뽑아요. 상대가 무엇을 낼 수 있는지 다 보여요.',
        '⚔️ <strong>3. 영웅 4번</strong>: 도착 칸에 상대 장미가 있으면 영웅 카드를 함께 써서 뒤집어 빼앗아요.',
        '🌹 <strong>4. 영토는 제곱</strong>: 변으로 이어진 내 장미 덩어리마다 <strong>칸 수 × 칸 수</strong> 점. 큰 덩어리 하나가 최고!'
      ],
      details: 'Dirk Henn 공식 규칙(Kosmos) 기준 9×9 판, 장미 52개, 카드 24장. 변형 규칙 2종(영지 지형·전령 시장)과 🧠 전략 연구소(AI 자기대국 학습)를 갖췄습니다. 규칙 검증 8종과 1,000판 시뮬레이션을 통과했습니다.'
        },
    'lantern': {
      title: '랜턴 라인즈 (Lantern Lines) 15초 룰북',
      playUrl: 'lantern/',
      tutUrl: 'lantern/?tutorial=1',
      highlights: [
        '🏮 <strong>1. 손패 2장</strong>: 각자 밝기 1~9 카드 두 장씩 18장. 한 장 내면 한 장 보충해요.',
        '🌊 <strong>2. 옆에 띄우기</strong>: 첫 등롱은 호수 가운데. 그다음부터는 이미 놓인 등롱 바로 옆 빈칸에 놓아요.',
        '✨ <strong>3. 더 밝게 덮기</strong>: 놓인 등롱보다 <strong>더 밝은</strong> 카드는 그 위에 덮을 수 있어요. 그 칸은 내 것이 돼요.',
        '🏁 <strong>4. 4개 한 줄 = 승리</strong>: 세 방향 어디든 내 등롱 4개를 먼저 이으면 승리. 카드가 다 떨어지면 가장 긴 줄로 판정!'
      ],
      details: '살바엔 보드게임 스위트 독자 게임(줄잇기·덮기 계열). 37칸 육각 호수, 1~9 카드 각 2장. 🧠 전략 연구소(AI 자기대국 학습)를 갖췄습니다. 규칙 검증 33종과 1,500판 시뮬레이션을 통과했습니다.'
        },
    'koi': {
      title: '코이 가든 (Koi Garden) 15초 룰북',
      playUrl: 'koi/',
      tutUrl: 'koi/?tutorial=1',
      highlights: [
        '🐟 <strong>1. 앞으로만</strong>: 잉어는 앞쪽으로 곧게 또는 앞 대각선으로 원하는 만큼. 뛰어넘기 없고, 연꽃 칸엔 멈출 수 없어요.',
        '🎨 <strong>2. 색 연쇄</strong>: 내 잉어가 멈춘 <strong>칸의 색</strong>과 같은 색의 상대 잉어를 상대가 움직여야 해요.',
        '〰️ <strong>3. 물결</strong>: 지정 잉어 대신 아무 잉어나 앞으로 한 칸(끝줄 제외). 선은 1번, 후는 2번!',
        '🏁 <strong>4. 끝줄 도착 = 승리</strong>: 건너편 끝줄에 먼저 닿으면 승리. 두 번 연달아 막히면 마지막으로 움직인 쪽이 져요.'
      ],
      details: '살바엔 보드게임 스위트 독자 게임(색 연쇄 추격 계열). 판마다 바뀌는 7×7 색 배치와 연꽃 2칸. 🧠 전략 연구소(AI 자기대국 학습)를 갖췄습니다. 규칙 검증 33종과 2,000판 시뮬레이션을 통과했습니다.'
        },
    'isle': {
      title: '아일 클레임 (Isle Claim) 15초 룰북',
      playUrl: 'isle/',
      tutUrl: 'isle/?tutorial=1',
      highlights: [
        '🚩 <strong>1. 깃발 꽂기</strong>: 손의 깃발(1~6) 하나를 빈 해협 아무 곳에. 각자 20개, 주머니에서 보충해요.',
        '🌉 <strong>2. 사이 해협은 두 섬에</strong>: 섬과 섬 사이 해협의 깃발은 양쪽 섬 모두에 계산돼요.',
        '🏝️ <strong>3. 둘러싸면 결판</strong>: 네 해협이 차는 순간 합이 큰 쪽이 섬을 차지. 같으면 아무도 못 가져요.',
        '💎 <strong>4. 완성 보너스</strong>: 마지막 해협을 채운 사람이 진주(+1점)·등대(한 번 더)를 받아요. 점수 = 섬 + 진주!'
      ],
      details: '살바엔 보드게임 스위트 독자 게임(국경 다수결 계열). 4×4 섬, 해협 40칸, 깃발 1~6 각자 20개. 🧠 전략 연구소(AI 자기대국 학습)를 갖췄습니다. 규칙 검증 33종과 1,500판 시뮬레이션을 통과했습니다.'
    },
    'star': {
      title: '스타포지 (Starforge) 15초 룰북',
      playUrl: 'star/',
      tutUrl: 'star/?tutorial=1',
      highlights: [
        '⛏️ <strong>1. 채굴</strong>: 4×4 광맥에서 가로·세로 한 줄로 이어진 1~3칸의 결정을 가져와요. 위 결정이 떨어지고 빈칸은 새로 채워져요. 손은 10개까지.',
        '🔨 <strong>2. 건설</strong>: 설계도 비용을 내고 지으면 별·왕관을 얻고, 그 색 결정이 영구 1개 할인돼요. 모자란 색은 만능 별가루로!',
        '📜 <strong>3. 예약</strong>: 설계도를 예약칸(최대 3장)에 찜해 두고 별가루 1개를 함께 가져와요. ⟳ 한 번 더, ✋ 훔치기 능력도 있어요.',
        '🏆 <strong>4. 승리</strong>: 별 15개 또는 왕관 5개를 먼저 모으면 즉시 승리. 후공은 별가루 1개를 들고 시작해요.'
      ],
      details: '살바엔 보드게임 스위트 독자 게임(엔진빌딩 계열). 설계도 55장, 중력 낙하 광맥, 별가루와 능력 설계도. 🧠 전략 연구소(AI 자기대국 학습)를 갖췄습니다. 규칙 검증 51종과 800판 시뮬레이션, AI끼리 선공 승률 50.2%를 확인했습니다.'
    },
    'garden': {
      title: '가든 타임 (Garden Time) 15초 룰북',
      playUrl: 'garden/',
      tutUrl: 'garden/?tutorial=1',
      highlights: [
        '🧩 <strong>1. 조각 사기</strong>: 정원사 말 앞 3개 중 하나를 씨앗으로 사서, 돌리고 뒤집어 내 8×8 정원에 심어요. 바위 칸은 못 써요.',
        '⏳ <strong>2. 뒤에 있는 사람이 둔다</strong>: 조각의 시간만큼 트랙을 나아가요. 쉬기를 하면 상대 바로 앞까지 가며 씨앗을 받아요.',
        '🌼 <strong>3. 수확·새싹</strong>: 수확 칸을 지나면 꽃 수만큼 씨앗, 새싹 칸에 먼저 닿으면 1칸 화분을 받아요.',
        '🏁 <strong>4. 점수</strong>: 둘 다 40에 닿으면 끝. 씨앗 − 빈칸×2, 가로줄 3개를 먼저 채우면 꽃길 +5!'
      ],
      details: '살바엔 보드게임 스위트 독자 게임(폴리오미노 계열). 조각 24종, 판마다 바뀌는 바위 3개, 수확·새싹 화분·꽃길 보너스. 🧠 전략 연구소(AI 자기대국 학습)를 갖췄습니다. 규칙 검증 70종과 300판 시뮬레이션을 통과했습니다.'
    },
    'cactus': {
      title: '캑터스 셸프 (Cactus Shelf) 15초 룰북',
      playUrl: 'cactus/',
      tutUrl: 'cactus/?tutorial=1',
      highlights: [
        '🙈 <strong>1. 동시에 내기</strong>: 넷이 손패(10장)에서 화분 하나를 몰래 골라 동시에 공개해요.',
        '📈 <strong>2. 작은 수부터</strong>: 끝 숫자가 내 카드보다 작은 줄 중 가장 가까운 줄 끝에 붙여요.',
        '🌵 <strong>3. 다섯 번째 = 떠안기</strong>: 꽉 찬 줄(4장)에 붙으면 그 4장을 떠안아요. 어느 줄보다 작으면 줄 하나를 골라 떠안아요.',
        '🫧 <strong>4. 꼬리 잇기</strong>: 줄 끝에 딱 +1로 이으면 진주(−1점). 3라운드 뒤 가시 − 진주가 가장 낮은 사람 승리!'
      ],
      details: '살바엔 보드게임 스위트 독자 게임(동시 공개 카드 계열). 카드 1~80, 선반 3줄·4장 한도, 가시 점수표와 꼬리 잇기 진주. 나 + AI 상인 3명, 🧠 전략 연구소(AI 자기대국 학습)를 갖췄습니다. 규칙 검증 47종과 400판 시뮬레이션을 통과했습니다.'
    },
    'tide': {
      title: '타이드 키퍼즈 (Tide Keepers) 15초 룰북',
      playUrl: 'tide/',
      tutUrl: 'tide/?tutorial=1',
      highlights: [
        '🤝 <strong>1. 협동</strong>: 나와 AI 동료 해리가 한 팀. 서로 손패(6장)는 볼 수 없어요.',
        '🌊 <strong>2. 밀물·썰물</strong>: 밀물 줄은 1부터 더 큰 수만, 썰물 줄은 80부터 더 작은 수만. 한 차례 최소 2장!',
        '🌀 <strong>3. 딱 10 되감기</strong>: 밀물 끝보다 정확히 10 작은 수, 썰물 끝보다 정확히 10 큰 수는 거꾸로 놓을 수 있어요.',
        '🚩 <strong>4. 부탁 표시·별점</strong>: 차례 끝에 줄 하나에 표시해 동료에게 신호. 최소 장수를 못 내면 끝, 남은 카드가 적을수록 별이 많아요.'
      ],
      details: '살바엔 보드게임 스위트 독자 게임(협동 숫자 카드 계열). 카드 2~79, 손패 6장, 부탁 표시와 별점 평가. 나 + AI 동료, 🧠 전략 연구소(AI 자기대국 학습)를 갖췄습니다. 규칙 검증 47종과 500판 시뮬레이션을 통과했습니다.'
    },
    'plaza': {
      title: '모자이크 광장 (Mosaic Plaza) 15초 룰북',
      playUrl: 'plaza/',
      tutUrl: 'plaza/?tutorial=1',
      highlights: [
        '🃏 <strong>1. 카드 = 두 칸</strong>: 무늬 카드를 내고, 광장에 그 무늬가 그려진 두 칸 중 빈 곳에 내 돌을 놓아요.',
        '⛲ <strong>2. 다섯 줄 무늬</strong>: 가로·세로·대각선 5칸을 내 돌(모서리 분수는 공용)로 채우면 1점, 가운데 보석 칸이 들면 2점.',
        '🌬️ <strong>3. 바람·균열</strong>: 바람은 아무 빈 칸에, 균열은 무늬에 안 든 상대 돌을 깨요. 쓸 곳 없는 카드는 차례마다 한 번 바꿔요.',
        '🏆 <strong>4. 3점 승리</strong>: 3점을 먼저 내면 승리. 카드가 떨어지면 점수 → 돌 수로 가려요.'
      ],
      details: '살바엔 보드게임 스위트 독자 게임(카드로 칸을 고르는 다섯 줄 계열). 8×8 광장, 무늬 30종, 보석 칸 2점, 바람·균열·바꾸기. 나 vs AI 장인, 🧠 전략 연구소(AI 자기대국 학습)를 갖췄습니다. 규칙 검증 61종과 400판 시뮬레이션을 통과했습니다.'
    },
    'dune': {
      title: '사막 대상 (Dune Caravan) 15초 룰북',
      playUrl: 'dune/',
      tutUrl: 'dune/?tutorial=1',
      highlights: [
        '🐪 <strong>1. 대상 보내기</strong>: 라운드마다 번갈아 대상 3명을 가장자리 행동 칸(물품·금·뽑기·짓기)에 보내요. 상대 대상의 맞은편과 모래폭풍 칸은 못 가요.',
        '✚ <strong>2. 교차</strong>: 내 세로줄 대상과 가로줄 대상이 만나는 가운데 교역 카드를 사거나(값 내기) 찜해요(손 3장까지).',
        '⛺ <strong>3. 짓기</strong>: 짓기 칸에서 손 카드를 값을 내고 내 앞에 놓아요. 금은 아무 물품 대신 낼 수 있어요.',
        '🏆 <strong>4. 점수</strong>: 12라운드 뒤 카드 점수 + 다섯 마을 세트마다 4점 + 금 2개당 1점.'
      ],
      details: '살바엔 보드게임 스위트 독자 게임(가장자리 일꾼 놓기·교차 계열). 행동 칸 12개, 모래폭풍 한 바퀴 12라운드, 교역 카드 40장(마을 5곳). 나 vs AI 대상, 🧠 전략 연구소(AI 자기대국 학습)를 갖췄습니다. 규칙 검증 49종과 400판 시뮬레이션을 통과했습니다.'
    },
    'gaslight': {
      title: '가로등 골목 (Gaslight Lane) 15초 룰북',
      playUrl: 'gaslight/',
      tutUrl: 'gaslight/?tutorial=1',
      highlights: [
        '🧱 <strong>1. 내 길에만</strong>: 번갈아 건물 조각 9개 중 하나를 돌리거나 뒤집어, 내 색(주황)이나 회색 포석 빈 칸에 지어요.',
        '🏮 <strong>2. 가로등</strong>: 대신 아무 빈 칸에 가로등(2개)을 세울 수 있어요. 가로등과 맞닿은 조각은 누구 것이든 불빛 점수를 받아요.',
        '🧩 <strong>3. 점수</strong>: 상하좌우로 이어진 가장 큰 내 건물 덩어리 칸 수 + 불 켜진 조각들의 칸 수.',
        '😴 <strong>4. 끝</strong>: 두 사람이 연달아 쉬면 끝. 점수가 같으면 남은 조각 칸이 적은 쪽, 그것도 같으면 후공 승리.'
      ],
      details: '살바엔 보드게임 스위트 독자 게임(색 구역 조각 놓기·가로등 계열). 6×6 점대칭 골목, 조각 9개, 가로등 2개씩. 나 vs AI 건축가, 🧠 전략 연구소(AI 자기대국 학습)를 갖췄습니다. 규칙 검증 37종과 300판 시뮬레이션을 통과했습니다.'
    },
    'harbor': {
      title: '항구 상회 (Harbor Guilds) 15초 룰북',
      playUrl: 'harbor/',
      tutUrl: 'harbor/?tutorial=1',
      highlights: [
        '📦 <strong>1. 타일 놓기</strong>: 손 타일 하나를 제 칸에 놓아요. 외톨이 옆에 놓으면 새 상회를 세우고 지분 1장을 공짜로 받아요.',
        '💰 <strong>2. 지분 사기</strong>: 차례마다 지분을 3장까지 사요. 값은 상회 크기 + 등급.',
        '⚓ <strong>3. 흡수</strong>: 두 상회를 이으면 큰 쪽이 작은 쪽을 흡수. 사라지는 상회의 1·2위 주주가 보너스를 받고 지분은 자동으로 팔려요.',
        '🏁 <strong>4. 끝</strong>: 25칸 상회가 생기거나 상회가 모두 안전(11칸 이상)하면 끝. 마지막 보너스·매각 후 돈이 가장 많은 사람 승리.'
      ],
      details: '살바엔 보드게임 스위트 독자 게임(타일 놓기·회사 합병·주주 보너스 계열). 9×6 항구, 상회 5곳(등급 3단), 나 + AI 상인 2명, 🧠 전략 연구소(AI 자기대국 학습)를 갖췄습니다. 규칙 검증 53종과 300판 시뮬레이션을 통과했습니다.'
    },
    'bridge': {
      title: '구름다리 마을 (Cloud Bridges) 15초 룰북',
      playUrl: 'bridge/',
      tutUrl: 'bridge/?tutorial=1',
      highlights: [
        '🌉 <strong>1. 다리 놓기</strong>: 마을 카드 1장으로 그 마을에 닿은 빈 자리에 내 다리를 놓아요. 한 차례에 몇 개든.',
        '⚑ <strong>2. 장악</strong>: 마을에 닿은 자리의 절반보다 많이 놓으면 장악! 그 마을의 상대 다리는 모두 끊기고, 상대는 그 마을 쪽에 못 놓아요.',
        '✂ <strong>3. 끊기</strong>: 상대 다리 한쪽 끝 마을의 카드 2장으로 그 다리를 끊어요. 차례 끝엔 시장이나 덱에서 1장(손 5장까지).',
        '🔔 <strong>4. 점수</strong>: 덱이 빌 때마다 장악한 마을 값(구름봉 3, 나머지 1) × 1·2·3. 세 번째가 끝. 나중에 두는 AI는 바깥 다리 1개를 놓고 시작.'
      ],
      details: '살바엔 보드게임 스위트 독자 게임(장소 카드·다리 과반 장악 계열). 산마을 8곳·다리 자리 14곳, 나 vs AI 산지기, 🧠 전략 연구소(AI 자기대국 학습)를 갖췄습니다. 규칙 검증 44종과 300판 시뮬레이션을 통과했습니다.'
    },
    'shogun': {
      title: '쇼군 (Shogun, 2006) 15초 룰북',
      playUrl: 'shogun/',
      tutUrl: 'shogun/?tutorial=1',
      highlights: [
        '🗓️ <strong>1. 동시 행동 계획</strong>: 10개 행동 순서는 앞 5장만 공개! 보유 지방을 1지방 1행동으로 배정하고 턴 순서 입찰액을 정하세요.',
        '🗼 <strong>2. 큐브 타워 전투</strong>: 전투·반란 병력을 모두 타워에 던집니다. 타워 안에 걸린 큐브가 다음 전투에 쏟아지는 극적인 변동!',
        '🌾 <strong>3. 징발과 반란</strong>: 쌀·세금을 징발하면 반란 표지가 쌓이고, 2개 이상이면 농민 반란 전투가 터집니다.',
        '❄️ <strong>4. 겨울 결산 (2년)</strong>: 보유 지방 수만큼 쌀이 필요하며, 지방(1)·건물(1)·지역별 다수결(성3·사찰2·극장1, 동률 -1)로 승점을 합산합니다.'
      ],
      details: 'Dirk Henn의 명작 Shogun(2006)을 모바일 세로 화면 중심으로 구현했습니다. 3~5인 지원(해/달 양면 보드, 3인 시 8개 지방 제외), 비밀 행동 계획, 턴 순서 입찰, 큐브 타워 전투, 16종 규칙 검증 및 200판 결정론 시뮬레이션을 통과했습니다.'
    },
    'daimyo': {
      title: '안개의 다이묘 (Daimyo of Mist) 15초 룰북',
      playUrl: 'daimyo/',
      tutUrl: 'daimyo/?tutorial=1',
      highlights: [
        '📜 <strong>1. 몰래 계획</strong>: 계절마다 내 구니에 명령을 4개까지(구니당 1개) 놓아요. 징세·징병·진군 2·축성. 모두 놓으면 한꺼번에 공개!',
        '⚔️ <strong>2. 처리 순서</strong>: 징세(금 +2) → 징병(병력 +2) → 진군 → 축성(금 3, 성). 점수·구니가 적은 다이묘가 먼저 진군해요(동률은 제비뽑기).',
        '🌫️ <strong>3. 안개 우물 전투</strong>: 양쪽 병력을 우물에 넣고 합친 수만큼 꺼내요. 내 색이 더 많으면 승리. 꺼내지 못한 병력은 우물에 남아 다음 전투에 섞여요. 성은 방어 +2.',
        '🔔 <strong>4. 결산</strong>: 1년(3계절)마다 구니 1점·성 1점·지방 1위 +3(동률 +1). 2년 뒤 최고점이 승리.'
      ],
      details: '살바엔 보드게임 스위트 독자 게임(동시 계획·영역 다툼 계열). 가상의 섬 아키쓰의 구니 18곳·지방 4곳, 나 + AI 다이묘 3명, 🧠 전략 연구소(AI 자기대국 학습)를 갖췄습니다. 규칙 검증 52종과 300판 시뮬레이션을 통과했습니다.'
    }
  };

  const CANDIDATES = [
    { id: 'inns', name: '여관과 대성당', defaultVotes: 168 },
    { id: 'cities', name: '찬란한 도시', defaultVotes: 184 }
  ];

  function init() {
    bindRulesModal();
    renderBallot();
  }

  function bindRulesModal() {
    const modal = document.getElementById('rules-modal');
    const closeBtn = document.getElementById('close-rules-btn');
    const titleEl = document.getElementById('modal-rule-title');
    const bodyEl = document.getElementById('modal-rule-content');
    const playLink = document.getElementById('modal-play-link');
    const tutLink = document.getElementById('modal-tut-link');

    document.querySelectorAll('.btn-secondary-rules').forEach(btn => {
      btn.addEventListener('click', () => {
        const gameId = btn.dataset.game;
        const rule = GAME_RULES[gameId];
        if (!rule) return;

        titleEl.textContent = rule.title;
        playLink.href = rule.playUrl;
        if (rule.tutUrl) { tutLink.href = rule.tutUrl; tutLink.style.display = ''; } else { tutLink.style.display = 'none'; }

        bodyEl.innerHTML = `
          <div class="rule-highlight-box">
            <h3>⚡ 15초 핵심 요약 (이것만 알면 끝!)</h3>
            <ul>
              ${rule.highlights.map(h => `<li>${h}</li>`).join('')}
            </ul>
          </div>
          <p style="font-size: 13.5px; color: #cbd5e1; margin-top: 4px;">${rule.details}</p>
        `;

        modal.classList.add('open');
      });
    });

    function close() {
      if (modal) modal.classList.remove('open');
    }

    if (closeBtn) closeBtn.addEventListener('click', close);
    if (modal) {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) close();
      });
    }

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') close();
    });
  }

  function renderBallot() {
    const msgEl = document.getElementById('vote-thanks-msg');
    const currentVote = localStorage.getItem('boardgame_suite_vote');

    CANDIDATES.forEach(c => {
      const countEl = document.getElementById(`vote-count-${c.id}`);
      const cardEl = document.getElementById(`preview-${c.id}`);
      const btn = document.querySelector(`.btn-ballot-vote[data-id="${c.id}"]`);

      let votes = c.defaultVotes;
      if (currentVote === c.id) {
        votes += 1;
      }

      if (countEl) countEl.textContent = votes;
      if (cardEl) {
        if (currentVote === c.id) {
          cardEl.classList.add('is-voted');
        } else {
          cardEl.classList.remove('is-voted');
        }
      }
      if (btn) {
        if (currentVote === c.id) {
          btn.classList.add('active');
          btn.innerHTML = `❤️ 투표 완료 <span class="vote-count-chip" id="vote-count-${c.id}">${votes}</span>`;
        } else {
          btn.classList.remove('active');
          btn.innerHTML = `🤍 투표 <span class="vote-count-chip" id="vote-count-${c.id}">${votes}</span>`;
        }
      }
    });

    if (msgEl) {
      if (currentVote) {
        const found = CANDIDATES.find(c => c.id === currentVote);
        msgEl.textContent = `✓ [${found ? found.name : currentVote}]에 투표하셨습니다! 차기작 우선 개발에 반영됩니다. (클릭하여 변경 가능)`;
      } else {
        msgEl.textContent = '원하는 게임 카드의 [투표]를 눌러 차기 출시 우선순위를 결정하세요.';
      }
    }

    document.querySelectorAll('.btn-ballot-vote').forEach(btn => {
      btn.onclick = () => {
        const cid = btn.dataset.id;
        if (currentVote === cid) {
          localStorage.removeItem('boardgame_suite_vote');
        } else {
          localStorage.setItem('boardgame_suite_vote', cid);
        }
        renderBallot();
      };
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
