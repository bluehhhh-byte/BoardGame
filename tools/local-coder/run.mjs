#!/usr/bin/env node
// 로컬 Ollama 모델로 "코드 생성 -> 파일 저장 -> 테스트 -> 실패 시 오류를 붙여 재시도"를 반복한다.
// 도구 호출(tool calling)을 쓰지 않고 글로 받은 코드를 이 스크립트가 직접 저장하므로,
// 도구 호출 형식이 안 맞는 로컬 모델에서도 동작한다. Claude 사용량은 쓰지 않는다.
//
// 사용법:
//   node tools/local-coder/run.mjs --dir <작업폴더> --task <지시서.md> --files a.mjs,b.mjs \
//        --test "node a.test.mjs" [--context x.mjs,y.mjs] [--model qwen2.5-coder-heretic:14b] [--retries 3] [--ctx 8192] [--host http://localhost:11434]
//
// 안전장치: 모델은 --files에 적힌 파일만 쓸 수 있다(작업폴더 밖·다른 파일 쓰기 거부).
// 성공(테스트 통과) 종료 코드 0, 실패 1. 테스트를 고치거나 건너뛰지 않는다(테스트 파일은 쓰기 금지).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

function parseArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) a[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
  }
  return a;
}

const args = parseArgs(process.argv.slice(2));
const dir = path.resolve(args.dir || '.');
const model = args.model || 'qwen2.5-coder-heretic:14b';
const host = args.host || 'http://localhost:11434';
const retries = Number(args.retries ?? 3);
const writable = new Set(String(args.files || '').split(',').map((s) => s.trim()).filter(Boolean));
const contextFiles = String(args.context || '').split(',').map((s) => s.trim()).filter(Boolean);
const testCmd = args.test;
if (!args.task || !writable.size || !testCmd) {
  console.error('필수 인자: --task --files --test (예시는 파일 맨 위 주석)');
  process.exit(2);
}

const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
const task = fs.existsSync(path.resolve(args.task)) ? fs.readFileSync(path.resolve(args.task), 'utf8') : read(args.task);

const SYSTEM = [
  '너는 정확한 코드를 작성하는 개발자다. 도구를 호출하지 말고, 요청받은 파일의 전체 내용을 글로만 출력한다.',
  '출력 형식(반드시 지킨다): 파일마다 한 줄 `### FILE: <파일명>` 다음에 코드 블록(```)으로 전체 내용을 쓴다.',
  '설명·사과·요약은 쓰지 않는다. 파일 일부만 쓰지 말고 항상 전체를 쓴다.',
  '허용된 파일명 외에는 출력하지 않는다. 테스트 파일은 절대 출력하지 않는다.',
].join('\n');

function buildPrompt(feedback) {
  let p = `## 지시서\n${task}\n\n## 작성해야 할 파일\n${[...writable].join(', ')}\n`;
  for (const f of [...contextFiles, ...(args.tests ? String(args.tests).split(',') : [])]) {
    if (fs.existsSync(path.join(dir, f))) p += `\n## 참고 파일: ${f}\n\`\`\`\n${read(f)}\n\`\`\`\n`;
  }
  for (const f of writable) {
    if (fs.existsSync(path.join(dir, f))) p += `\n## 현재 ${f} 내용\n\`\`\`\n${read(f)}\n\`\`\`\n`;
  }
  if (feedback) p += `\n## 직전 시도의 테스트 실패 출력 (이것을 고쳐라)\n\`\`\`\n${feedback}\n\`\`\`\n`;
  return p;
}

async function ask(prompt) {
  // 스트리밍으로 받는다: 비스트리밍은 생성이 길면 fetch 헤더 대기 제한(300초)에 걸려 끊긴다
  const res = await fetch(`${host}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: true,
      options: { temperature: 0.2, num_ctx: Number(args.ctx || 8192) },
      messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`Ollama 오류 ${res.status}: ${await res.text()}`);
  const dec = new TextDecoder();
  let buf = '', out = '';
  for await (const chunk of res.body) {
    buf += dec.decode(chunk, { stream: true });
    let nl;
    while ((nl = buf.indexOf(String.fromCharCode(10))) >= 0) {
      const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
      if (!line) continue;
      const j = JSON.parse(line);
      if (j.error) throw new Error(`Ollama 오류: ${j.error}`);
      if (j.message && j.message.content) out += j.message.content;
    }
  }
  return out;
}

// `### FILE: name` 뒤의 첫 코드 블록을 꺼낸다.
function extractFiles(text) {
  const out = {};
  const re = /###\s*FILE:\s*([^\n]+)\n+```[^\n]*\n([\s\S]*?)\n```/g;
  let m;
  while ((m = re.exec(text))) out[m[1].trim().replace(/^`|`$/g, '')] = m[2];
  return out;
}

function runTests() {
  const r = spawnSync(testCmd, { cwd: dir, shell: true, encoding: 'utf8', timeout: 120000 });
  return { ok: r.status === 0, out: `${r.stdout || ''}${r.stderr || ''}`.slice(-3000) };
}

let feedback = '';
const t0 = Date.now();
for (let attempt = 1; attempt <= retries + 1; attempt++) {
  console.log(`[시도 ${attempt}/${retries + 1}] ${model} 호출 중...`);
  let text;
  try { text = await ask(buildPrompt(feedback)); } catch (e) { console.error(String(e)); process.exit(1); }
  try { fs.writeFileSync(path.join(dir, '.local-coder-last.txt'), text); } catch { /* 무시 */ }
  const files = extractFiles(text);
  const names = Object.keys(files);
  if (!names.length) { feedback = '출력에서 `### FILE: 이름` 다음 코드 블록을 찾지 못했다. 형식을 지켜라.'; console.log('  형식 오류: 파일을 못 찾음'); continue; }
  let rejected = false;
  for (const raw of names) {
    const n = writable.has(raw) ? raw : path.basename(raw);
    files[n] = files[raw];
    const target = path.resolve(dir, n);
    if (!writable.has(n) || path.dirname(target) !== dir) { console.log(`  거부: 허용되지 않은 파일 ${n}`); rejected = true; continue; }
    fs.writeFileSync(target, files[n].endsWith('\n') ? files[n] : files[n] + '\n');
  }
  const missing = [...writable].filter((f) => !fs.existsSync(path.join(dir, f)));
  if (missing.length) { feedback = `다음 파일이 아직 없다: ${missing.join(', ')}`; console.log(`  누락: ${missing.join(', ')}`); continue; }
  const t = runTests();
  console.log(t.ok ? '  테스트 통과' : '  테스트 실패');
  if (t.ok && !rejected) {
    console.log(`성공: ${attempt}번째 시도, ${((Date.now() - t0) / 1000).toFixed(0)}초`);
    process.exit(0);
  }
  feedback = t.out || '테스트 실패(출력 없음)';
}
console.log(`실패: ${retries + 1}번 시도 후에도 테스트를 통과하지 못했다. 마지막 출력:\n${feedback}`);
process.exit(1);
