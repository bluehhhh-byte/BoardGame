// Triad 검출력 실험용 변형: 성향 노이즈 0.1 (클수록 순환 변이 약해진다)
import { makeTriadAdapter } from '../../adapters/_triad-common.mjs';
export default makeTriadAdapter({ id: 'triad-n10', name: 'Triad noise 0.1', events: false, noise: 0.1 });
