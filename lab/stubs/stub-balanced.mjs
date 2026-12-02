// 샘플 실행용: 성향 4개가 비슷한 강도이고 random은 거의 못 이기는 균형 스텁.
//   node lab/run.mjs --game stub-balanced --adapter-dir lab/stubs
import { makeStub } from './stub-game.mjs';
export default makeStub({ id: 'stub-balanced', name: '균형 스텁', seats: 3, strengths: { a: 1.2, b: 1.1, c: 1.0, d: 0.9 }, randomWeight: 0.02 });
