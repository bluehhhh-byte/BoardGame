// 샘플 실행용: 성향 a가 압도하는 지배 전략 스텁 (불합격이 나와야 정상).
import { makeStub } from './stub-game.mjs';
export default makeStub({ id: 'stub-dominant', name: '지배 스텁', seats: 3, strengths: { a: 6, b: 1, c: 1, d: 1 }, randomWeight: 0.02 });
