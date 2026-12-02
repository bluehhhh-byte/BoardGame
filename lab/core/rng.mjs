// 결정적 난수 도구 (runner·metrics 공용)

/** mulberry32: 32비트 시드 → [0,1) 난수 함수 (결정적) */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** deriveSeed: 마스터 시드와 이름 조각들을 FNV-1a로 섞어 uint32 시드를 만든다 (같은 인자 → 같은 시드) */
export function deriveSeed(master, ...parts) {
  let h = 0x811c9dc5;
  for (const ch of [String(master), ...parts.map(String)].join('|')) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
