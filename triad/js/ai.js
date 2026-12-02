(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TriadAI = factory().TriadAI;
  }
}(this, function () {
  const TriadAI = {
    PERSONAS: ['random', 'rush', 'boom', 'turtle', 'reader'],

    chooseAllocation(game, playerIdx, personaId, rng, options = {}) {
      if (!this.PERSONAS.includes(personaId)) throw new Error(`Unknown persona: ${personaId}`);
      const noise = options.noise === undefined ? 0.1 : options.noise;
      const E = game.effectiveIncome(playerIdx);

      if (personaId !== 'random' && noise > 0 && rng() < noise) {
        return this.uniformRandomAllocation(E, rng);
      }

      switch (personaId) {
        case 'random':
          return this.uniformRandomAllocation(E, rng);
        case 'rush':
          return this.clamp(E, 0.9 * E, 0);
        case 'boom':
          return game.round <= 4 ? this.clamp(E, 0, 0) : this.clamp(E, E, 0);
        case 'turtle':
          return this.clamp(E, 0.25 * E, 0.75 * E);
        case 'reader':
          return this.readerAllocation(game, playerIdx, E);
        default:
          throw new Error(`Unknown persona: ${personaId}`);
      }
    },

    uniformRandomAllocation(E, rng) {
      const allocations = [];
      for (let a = 0; a <= E; a++) {
        for (let d = 0; d <= E - a; d++) {
          allocations.push({ a, d, i: E - a - d });
        }
      }
      return allocations[Math.floor(rng() * allocations.length)];
    },

    clamp(E, a, d) {
      a = Math.round(a);
      d = Math.round(d);
      a = Math.max(0, Math.min(a, E));
      d = Math.max(0, Math.min(d, E - a));
      return { a, d, i: E - a - d };
    },

    readerAllocation(game, playerIdx, E) {
      const opponentIdx = 1 - playerIdx;
      const history = game.history;
      if (history.length === 0) {
        return this.clamp(E, E / 3, E / 3);
      }

      const o = history[history.length - 1].allocs[opponentIdx];
      if (o.a >= o.d && o.a >= o.i) {
        return this.clamp(E, 0, 0.8 * E);
      } else if (o.i >= o.a && o.i >= o.d) {
        return this.clamp(E, 0.85 * E, 0);
      } else {
        return this.clamp(E, 0, 0);
      }
    }
  };

  return { TriadAI };
}));
