// AI Lab 리포트 (spec §7): 게임별 JSON + 마크다운, 그리고 전체 비교표 summary.md
import fs from 'node:fs';
import path from 'node:path';

const f2 = (v) => (v === null || v === undefined || Number.isNaN(v) ? 'n/a' : Number(v).toFixed(2));
const pct = (v) => (v === null || v === undefined ? 'n/a' : `${(v * 100).toFixed(1)}%`);
const ci = (c) => (c ? `[${f2(c[0])}, ${f2(c[1])}]` : 'n/a');
const INT_IDS = ['viableCount', 'invariantFailures'];
const fv = (c, v) => (INT_IDS.includes(c.id) ? (v === null || v === undefined ? 'n/a' : String(v)) : f2(v));
const VERDICT = { pass: '합격', fail: '**불합격**', inconclusive: '판정 보류' };
const OVERALL = { pass: '합격', fail: '불합격', inconclusive: '판정 보류' };
const SIGN = { pass: '✓', fail: '✗', inconclusive: '?' };

export function yyyymmdd(d = new Date()) {
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

/** 분석 결과(analyze 산출) → 마크다운 문자열 */
export function renderMarkdown(a) {
  const d = a.diversity, L = [];
  const sz = a.cellSizes;
  L.push(`# AI Lab 리포트 — ${a.name} (${a.game})`, '');
  L.push(`**판정: ${OVERALL[a.verdict]}** — ${a.interpretation}`, '');
  L.push(`- 좌석 ${a.seats}, 시드 ${a.seed}, 셀당 목표 ${a.gamesPerCell}판 → **실제 baseline ${sz.baseline}판**(전체 ${a.totalGames}판 실행: 사전 ${sz.pre}, random ${sz.random}, 쌍 셀 ${sz.pairs.map((p) => `${p.soloX}/${p.soloY}/${Object.values(p.pivots).join('/')}`).join(' · ')}), 사전 측정 결정 수 중앙값 L=${a.preplayL}`);
  L.push(`- 휴리스틱 성향: ${a.personas.join(', ')} / random 기준선 \`${a.randomPersona}\`${a.baselinePersonas.length ? ` / 천장 기준선 ${a.baselinePersonas.join(', ')} (A 제외)` : ''}${a.anchorPersonas.length ? ` / 앵커(의도적 약함) ${a.anchorPersonas.join(', ')} (weakest·viableCount·dominance 제외)` : ''}`);
  L.push(`- 판정 방식: 점추정치와 95% CI가 임계값을 사이에 두면 "판정 보류". dominance·weakest·viableCount의 CI는 판 단위 부트스트랩(max/min 선택 편향 반영), recovery의 CI는 같은 인덱스끼리 짝지은 쌍체 부트스트랩`);
  L.push(`- 불변식 실패 ${a.invariantFailures.total}판 (지표 계산에서 제외)`);
  for (const w of a.warnings) L.push(`- ⚠ ${w}`);
  L.push('', '## 지표별 판정', '', '| 지표 | 점추정 | 95% CI | 기준 | 결과 |', '|---|---|---|---|---|');
  for (const c of a.criteria) L.push(`| ${c.label} | ${fv(c, c.value)} | ${c.ci ? `[${fv(c, c.ci[0])}, ${fv(c, c.ci[1])}]` : '-'} | ${c.op} ${fv(c, c.threshold)} | ${VERDICT[c.verdict]}${c.note ? ` (${c.note})` : ''} |`);
  L.push('', '### 정보용 지표 (합격 기준 아님)', '');
  for (const i of a.info) L.push(`- ${i.label}: ${i.id === 'cycles' ? i.value : f2(i.value)} — ${i.note}`);

  L.push('', '## A. 성향별 rel (기대값 1.0, 95% Wilson CI)', '', '| 성향 | 표본 좌석 | rel | 95% CI | fieldRate | 비고 |', '|---|---|---|---|---|---|');
  for (const p of d.ranking) { const s = d.stats[p]; L.push(`| ${p} | ${s.n} | ${f2(s.rel)} | ${ci(s.ci)} | ${pct(s.rate)} | |`); }
  for (const p of a.anchorPersonas) { const s = d.stats[p]; L.push(`| ${p} | ${s.n} | ${f2(s.rel)} | ${ci(s.ci)} | ${pct(s.rate)} | 앵커(별도, 판정 제외) |`); }
  L.push('', `viableCount ${d.viableCount}, entropy ${f2(d.entropy)}(정보용), 성향 간 구분 ${d.indistinct ? '불가(rel 차이가 CI 안)' : '가능'}`);

  const mp = [...d.core, ...a.anchorPersonas];
  L.push('', '### 상성 행렬 (행이 열을 이긴 비율 · 표본 수; 승부가 갈린 판만 분모)', '', `| | ${mp.join(' | ')} |`, `|---|${mp.map(() => '---').join('|')}|`);
  for (const p of mp) L.push(`| **${p}** | ${mp.map((q) => { if (p === q) return '·'; const c = d.matchupMatrix[p][q]; return c ? `${f2(c.rate)} (n=${c.n})` : 'n/a'; }).join(' | ')} |`);
  L.push('', `cycles ${d.cycles}개 (변이 0.5를 CI로 벗어난 경우만 셈)`);
  for (const c of d.cycleList) L.push(`- ${c.map((e) => `${e.from}>${e.to} ${f2(e.rate)}(n=${e.n})`).join(', ')}`);

  if (a.baselinePersonas.length) {
    L.push('', '### 기준선 대 휴리스틱 (A 지표에서 제외, 값 = 기준선이 열을 이긴 비율)', '', `| 기준선 | 표본 | ceilingRel | 95% CI | ceilingGap | ${a.personas.join(' | ')} |`, `|---|---|---|---|---|${a.personas.map(() => '---').join('|')}|`);
    for (const [b, v] of Object.entries(a.baselines)) L.push(`| ${b} | ${v.n} | ${f2(v.ceilingRel)} | ${ci(v.ci)} | ${f2(v.ceilingGap)} | ${a.personas.map((h) => (v.vs[h] ? `${f2(v.vs[h].rate)} (n=${v.vs[h].n})` : 'n/a')).join(' | ')} |`);
    L.push('', 'ceilingRel = 기준선이 휴리스틱 풀과 앉았을 때 rel, ceilingGap = ceilingRel − dominance (정보 지표)');
  }

  L.push('', '## B. 회복력 (중간 전략 전환 X→Y)', '', 'recovery = (rate(X→Y@f) − rate(X)) / (rate(Y) − rate(X)); 0=전환 효과 없음, 1=처음부터 Y와 같음. rawRatio = rate(X→Y@f)/rate(Y)는 정보용. |rate(Y)−rate(X)|가 두 CI 폭의 합보다 작으면 n/a(판정 제외). **판정은 "회복되는 경로가 있는가"(존재 기준)로, 사용 가능한 쌍 중 recovery가 가장 큰 쌍을 쓴다.**', '');
  if (!a.recovery.length) L.push('전환 쌍을 만들 수 없음(성향 1개).');
  for (const r of a.recovery) {
    L.push(`### ${r.role}: ${r.x} → ${r.y}`, '', `X 단독 fieldRate ${pct(r.rateXSolo)} ${ci(r.rateXCi)}, Y 단독 ${pct(r.rateYSolo)} ${ci(r.rateYCi)}${r.naReason ? `\n\n**n/a — ${r.naReason}**` : ''}`, '', '| f | 표본 | fieldRate | recovery | recovery 95% CI (쌍체 부트스트랩) | rawRatio |', '|---|---|---|---|---|---|');
    for (const [f, v] of Object.entries(r.byF)) L.push(`| ${f} | ${v.n} | ${pct(v.rate)} | ${f2(v.recovery)} | ${ci(v.recoveryCi)} | ${f2(v.rawRatio)} |`);
    L.push('', `lossFromBadStart: Y 대비 손실 ${f2(r.lossVsY)} (= Y 단독 − X→Y@0.25), X 단독 대비 이득 ${f2(r.gainOverX)} (= X→Y@0.25 − X 단독)`, '');
  }

  L.push('## C. 운 대비 실력', '');
  if (a.random) L.push('| randomRel | 95% CI | 표본 | skillGap(정보용) |', '|---|---|---|---|', `| ${f2(a.random.randomRel)} | ${ci(a.random.ci)} | ${a.random.n} | ${f2(a.random.skillGap)} |`);
  else L.push('random 셀 없음');
  if (a.randomNote) L.push('', `> 참고: ${a.randomNote}`);
  if (a.invariantFailures.total) {
    L.push('', '## 불변식 실패 샘플', '');
    for (const s of a.invariantFailures.samples) L.push(`- ${s}`);
  }
  return L.join('\n') + '\n';
}

/** writeReport(a, dir, date?) → {json, md} 경로. 같은 입력이면 파일 내용도 같다(시각 정보 없음). */
export function writeReport(a, dir, date = yyyymmdd()) {
  fs.mkdirSync(dir, { recursive: true });
  const base = path.join(dir, `${a.game}-${date}`);
  fs.writeFileSync(`${base}.json`, JSON.stringify(a, null, 2) + '\n');
  fs.writeFileSync(`${base}.md`, renderMarkdown(a));
  return { json: `${base}.json`, md: `${base}.md` };
}

/** summary.md: 게임별 점추정치 + 95% CI + 판정(✓ 합격 ✗ 불합격 ? 보류) 한 표 + 건너뛴 게임 목록 */
export function renderSummary(analyses, skipped = []) {
  const cell = (a, id) => {
    const c = a.criteria.find((x) => x.id === id);
    if (!c) return '-';
    return `${fv(c, c.value)}${c.ci ? ` [${fv(c, c.ci[0])}, ${fv(c, c.ci[1])}]` : ''} ${SIGN[c.verdict]}`;
  };
  const L = ['# AI Lab 요약 비교표', '', '| 게임 | 좌석 | 실제 판수(baseline) | dominance | weakest | viable | recov@0.5 | recov@0.75 | randomRel | 실패 | 판정 | 해석 |', '|---|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const a of analyses) {
    L.push(`| ${a.name} (${a.game}) | ${a.seats} | ${a.cellSizes.baseline} | ${cell(a, 'dominance')} | ${cell(a, 'weakest')} | ${cell(a, 'viableCount')} | ${cell(a, 'recovery@0.5')} | ${cell(a, 'recovery@0.75')} | ${cell(a, 'randomRel')} | ${a.invariantFailures.total} | ${OVERALL[a.verdict]} | ${a.interpretation} |`);
  }
  L.push('', '값 = 점추정치 [95% CI], ✓ 합격(CI 전체가 기준을 만족) · ✗ 불합격(CI 전체가 기준 위반) · ? 판정 보류(CI가 기준을 걸침). 기준값은 lab/config.json. entropy·skillGap·comeback·cycles는 정보용이라 각 게임 리포트에만 있다.');
  if (skipped.length) L.push('', `건너뛴 게임(어댑터 없음 또는 실행 실패): ${skipped.join(', ')}`);
  return L.join('\n') + '\n';
}
