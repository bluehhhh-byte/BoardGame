/* 전략 연구소 — 브라우저 학습 워커. 알고리즘은 core.js(Node와 공용). 화면이 멈추지 않도록 별도 스레드에서 돈다. */
/* global importScripts, StrategyLab */
importScripts('../azul/js/engine.js?v=20261204-sl1', '../azul/js/ai.js?v=20261204-sl1',
  '../rose-king/js/engine.js?v=20261204-sl1', '../rose-king/js/ai.js?v=20261204-sl1', 'core.js?v=20261204-sl1');

const GAMES = StrategyLab.makeGames(self.AzulEngine, self.AzulAI, self.RoseEngine, self.RoseAI);

self.onmessage = (e) => {
  const opts = e.data && e.data.opts;
  try {
    const result = StrategyLab.train({ ...opts, quiet: true }, GAMES, (p) => self.postMessage({ type: 'progress', ...p }));
    self.postMessage({ type: 'done', result });
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err && err.message || err) });
  }
};
