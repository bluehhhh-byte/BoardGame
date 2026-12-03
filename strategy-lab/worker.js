/* 전략 연구소 — 브라우저 학습 워커. 알고리즘은 core.js(Node와 공용). 화면이 멈추지 않도록 별도 스레드에서 돈다.
   아줄·장미전쟁은 기본 내장, 새 게임은 adapters/<게임>.js(파일 목록 + register)를 불러 붙인다. */
/* global importScripts, StrategyLab */
const V = '?v=20261204-sl2';
importScripts('core.js' + V);

self.onmessage = (e) => {
  const opts = e.data && e.data.opts;
  try {
    if (opts.game === 'azul' || opts.game === 'rose') {
      importScripts('../azul/js/engine.js' + V, '../azul/js/ai.js' + V, '../rose-king/js/engine.js' + V, '../rose-king/js/ai.js' + V);
    } else {
      importScripts(`adapters/${opts.game}.js` + V);
      const ad = self.StrategyLabAdapters[opts.game];
      importScripts(...ad.files.map((f) => '../' + f + V));
      ad.register(StrategyLab);
    }
    const GAMES = StrategyLab.makeGames(self);
    const result = StrategyLab.train({ ...opts, quiet: true }, GAMES, (p) => self.postMessage({ type: 'progress', ...p }));
    self.postMessage({ type: 'done', result });
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err && err.message || err) });
  }
};
