// Triad 변형: 긴 게임(hp 28, rounds 12, investCost 5). docs/lab/experiments/triad-length-20261203.md 에서 고른 조합.
import { makeTriadAdapter } from '../../adapters/_triad-common.mjs';
export default makeTriadAdapter({ id: 'triad-long', name: 'Triad 긴 게임 (hp 28, investCost 5)', events: false, params: { hp: 28, rounds: 12, investCost: 5 } });
