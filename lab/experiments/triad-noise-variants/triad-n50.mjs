// Triad 검출력 실험용 변형: 성향 노이즈 0.5 (클수록 순환 변이 약해진다)
import { makeTriadAdapter } from '../../adapters/_triad-common.mjs';
export default makeTriadAdapter({ id: 'triad-n50', name: 'Triad noise 0.5', events: false, noise: 0.5 });
