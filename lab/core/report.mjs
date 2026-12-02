// AI Lab 리포트 (spec §7): 게임별 JSON + 마크다운, 그리고 전체 비교표 summary.md
import fs from 'node:fs';
import path from 'node:path';

const f2 = (v) => (v === null || v === undefined || Number.isNaN(v) ? 'n/a' : Number(v).toFixed(2));
const pct = (v) => (v === null || v === undefined ? 'n/a' : `${(v * 100).toFixed(1)}%`);
const ci = (c) => (c ? `[${f2(c[0])}, ${f2(c[1])}]` : 'n/a');
const mark = (b) => (b ? '합격' : '**불합격**');
const opText = (c) => `${c.op} ${["viableCount", "invariantFailures"].includes(c.id) ? c.threshold : f2(c.threshold)}`;

export function yyyymmdd(d = new Date()) {
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

/** 분석 결과(analyze 산출) → 마크다운 문자열 */
export function renderMarkdown(a) {
  const d = a.diversity, L = [];
  L.push(`# AI Lab 리포트 — ${a.name} (${a.game})`, '');
  L.push(`**판정: ${a.pass ? '합격' : '불합격'}** — ${a.interpretation}`, '');
  L.push(`- 좌석 ${a.seats}, 시드 ${a.seed}, 셀당 목표 ${a.gamesPerCell}판 → **실제 baseline ${a.cellSizes.baseline}판**(총 ${a.totalGames}판 실행), 사전 측정 결정 수 중앙값 L=${a.preplayL}`);
  L.push(`- 휴리스틱 성향(A·B 대상): ${a.personas.join(', ')} / random 기준선 \`${a.randomPersona}\`${a.baselinePersonas.length ? ` / 천장 기준선 ${a.baselinePersonas.join(', ')} (A 제외)` : ''}`);
  L.push(`- 불변식 실패 ${a.invariantFailures.total}판 (지표 계산에서 제외)`);
  for (const w of a.warnings) L.push(`- ⚠ ${w}`);
  L.push('', '## 지표별 합격/불합격', '', '| 지표 | 값 | 기준 | 결과 |', '|---|---|---|---|');
  for (const c of a.criteria) L.push(`| ${c.label} | ${["viableCount","invariantFailures"].includes(c.id) ? c.value : f2(c.value)} | ${opText(c)} | ${mark(c.pass)} |`);

  L.push('', '## A. 성향별 rel (기대값 1.0, 95% 신뢰구간)', '', '| 성향 | 표본 좌석 | rel | 95% CI | fieldRate |', '|---|---|---|---|---|');
  for (const p of d.ranking) { const s = d.stats[p]; L.push(`| ${p} | ${s.n} | ${f2(s.rel)} | ${ci(s.ci)} | ${pct(s.rate)} |`); }
  L.push('', `viableCount ${d.viableCount}, entropy ${f2(d.entropy)}, 상성 순환 삼각(cycles) ${d.cycles} (정보 지표)`);

  L.push('', '### 상성 행렬 (행이 열을 이긴 비율)', '', `| | ${a.personas.join(' | ')} |`, `|---|${a.personas.map(() => '---').join('|')}|`);
  for (const p of a.personas) L.push(`| **${p}** | ${a.personas.map((q) => (p === q ? '·' : f2(d.matchupMatrix[p][q]))).join(' | ')} |`);

  L.push('', '## B. 회복력 (중간 전략 전환 X→Y)', '');
  if (!a.recovery.length) L.push('전환 쌍을 만들 수 없음(성향 1개).');
  for (const r of a.recovery) {
    L.push(`### ${r.role}: ${r.x} → ${r.y}`, '', `X 단독 fieldRate ${pct(r.rateXSolo)}, Y 단독 ${pct(r.rateYSolo)}`, '', '| f | 표본 | fieldRate | recovery | recovery 95% CI |', '|---|---|---|---|---|');
    for (const [f, v] of Object.entries(r.byF)) L.push(`| ${f} | ${v.n} | ${pct(v.rate)} | ${f2(v.recovery)} | ${ci(v.recoveryCi)} |`);
    L.push('', `lossFromBadStart: Y 대비 손실 ${f2(r.lossVsY)} (= Y 단독 − X→Y@0.25), X 단독 대비 이득 ${f2(r.gainOverX)} (= X→Y@0.25 − X 단독)`, '');
  }
  if (a.comeback) L.push(`comeback(중반 최하위 좌석 승점 비율): ${pct(a.comeback.rate)} (표본 ${a.comeback.n})`, '');
  else L.push('comeback: 어댑터가 midRank를 주지 않아 생략', '');

  if (a.baselinePersonas.length) {
    L.push('### 기준선 대 휴리스틱 (A 지표에서 제외, 값 = 기준선이 열을 이긴 비율)', '', `| 기준선 | 표본 | ceilingRel | 95% CI | ceilingGap | ${a.personas.join(' | ')} |`, `|---|---|---|---|---|${a.personas.map(() => '---').join('|')}|`);
    for (const [b, v] of Object.entries(a.baselines)) L.push(`| ${b} | ${v.n} | ${f2(v.ceilingRel)} | ${ci(v.ci)} | ${f2(v.ceilingGap)} | ${a.personas.map((h) => f2(v.vs[h])).join(' | ')} |`);
    L.push('', 'ceilingRel = 기준선이 휴리스틱 풀과 앉았을 때 rel, ceilingGap = ceilingRel − dominance (기준선이 최고 휴리스틱보다 얼마나 강한가, 정보 지표)', '');
  }
  L.push('## C. 운 대비 실력', '');
  if (a.random) L.push('| randomRel | 95% CI | skillGap(최고 휴리스틱 − random) | 표본 |', '|---|---|---|---|', `| ${f2(a.random.randomRel)} | ${ci(a.random.ci)} | ${f2(a.random.skillGap)} | ${a.random.n} |`);
  else L.push('random 셀 없음');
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

/** summary.md: 게임별 핵심 지표 한 표 + 건너뛴 게임 목록 */
export function renderSummary(analyses, skipped = []) {
  const get = (a, id) => a.criteria.find((c) => c.id === id);
  const cell = (a, id) => { const c = get(a, id); return c ? `${f2(c.value)}${c.pass ? '' : ' ✗'}` : '-'; };
  const L = ['# AI Lab 요약 비교표', '', '| 게임 | 좌석 | dominance | weakest | viable | entropy | recov@0.5 | recov@0.75 | randomRel | skillGap | 실패 | 판정 | 해석 |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const a of analyses) {
    L.push(`| ${a.name} (${a.game}) | ${a.seats} | ${cell(a, 'dominance')} | ${cell(a, 'weakest')} | ${cell(a, 'viableCount')} | ${cell(a, 'entropy')} | ${cell(a, 'recovery@0.5')} | ${cell(a, 'recovery@0.75')} | ${cell(a, 'randomRel')} | ${cell(a, 'skillGap')} | ${a.invariantFailures.total} | ${a.pass ? '합격' : '불합격'} | ${a.interpretation} |`);
  }
  L.push('', '✗ = 해당 기준 불합격. 기준값은 lab/config.json.');
  if (skipped.length) L.push('', `건너뛴 게임(어댑터 없음 또는 실행 실패): ${skipped.join(', ')}`);
  return L.join('\n') + '\n';
}
