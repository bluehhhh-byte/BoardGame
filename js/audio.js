// Procedural Web Audio API Sound Engine for Las Vegas Tabletop
class SoundController {
    constructor() {
        this.ctx = null;
        this.muted = false;
    }

    init() {
        if (!this.ctx) {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            if (AudioContext) {
                this.ctx = new AudioContext();
            }
        }
        if (this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
        }
    }

    toggleMute() {
        this.muted = !this.muted;
        return this.muted;
    }

    // 아크릴 주사위가 나무/펠트 트레이 위를 구르는 다중 타격음
    playDiceRoll(diceCount = 6) {
        if (this.muted) return;
        this.init();
        if (!this.ctx) return;

        const now = this.ctx.currentTime;
        const hits = Math.min(14, Math.max(6, diceCount * 2));

        for (let i = 0; i < hits; i++) {
            const delay = (i * 0.032) + Math.random() * 0.025;
            const t = now + delay;
            const decay = 1 - (i / hits) * 0.6;

            // 짧은 우드/아크릴 클릭 공명
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'triangle';
            const baseFreq = 900 + Math.random() * 1400;
            osc.frequency.setValueAtTime(baseFreq, t);
            osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.35, t + 0.028);

            gain.gain.setValueAtTime(0.14 * decay, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);

            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.032);

            // 미세한 마찰 노이즈
            const bufLen = Math.floor(this.ctx.sampleRate * 0.022);
            const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
            const data = buf.getChannelData(0);
            for (let j = 0; j < bufLen; j++) data[j] = (Math.random() * 2 - 1) * 0.5;

            const noise = this.ctx.createBufferSource();
            noise.buffer = buf;
            const filter = this.ctx.createBiquadFilter();
            filter.type = 'bandpass';
            filter.frequency.setValueAtTime(1600 + Math.random() * 1000, t);
            filter.Q.setValueAtTime(2.5, t);

            const nGain = this.ctx.createGain();
            nGain.gain.setValueAtTime(0.11 * decay, t);
            nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.022);

            noise.connect(filter);
            filter.connect(nGain);
            nGain.connect(this.ctx.destination);
            noise.start(t);
        }
    }

    // 카지노 펠트 매트 위에 주사위 착지음
    playDicePlace(count = 1) {
        if (this.muted) return;
        this.init();
        if (!this.ctx) return;

        const now = this.ctx.currentTime;
        const taps = Math.min(4, Math.max(1, count));

        for (let i = 0; i < taps; i++) {
            const t = now + i * 0.045;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(220 + i * 35, t);
            osc.frequency.exponentialRampToValueAtTime(55, t + 0.07);

            gain.gain.setValueAtTime(0.22, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);

            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.08);
        }
    }

    // 지폐 및 상금 획득 사운드 (밝은 카지노 벨/코인 화음)
    playCashWin() {
        if (this.muted) return;
        this.init();
        if (!this.ctx) return;

        const now = this.ctx.currentTime;
        const notes = [587.33, 739.99, 880.0, 1174.66]; // D5, F#5, A5, D6
        notes.forEach((freq, idx) => {
            const t = now + idx * 0.055;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, t);

            gain.gain.setValueAtTime(0.14, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);

            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.3);
        });
    }

    // 동점 상쇄 탈락음 (긴장감 있는 하강 버저)
    playEliminate() {
        if (this.muted) return;
        this.init();
        if (!this.ctx) return;

        const now = this.ctx.currentTime;
        [190, 145].forEach((freq, idx) => {
            const t = now + idx * 0.09;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(freq, t);
            osc.frequency.exponentialRampToValueAtTime(freq * 0.65, t + 0.12);

            const filter = this.ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(750, t);

            gain.gain.setValueAtTime(0.12, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);

            osc.connect(filter);
            filter.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.14);
        });
    }

    // 부드러운 UI 클릭음
    playClick() {
        if (this.muted) return;
        this.init();
        if (!this.ctx) return;

        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(620, now);
        osc.frequency.exponentialRampToValueAtTime(940, now + 0.025);

        gain.gain.setValueAtTime(0.06, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);

        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.035);
    }

    // 라운드 종료 / 최종 우승 팡파르
    playFanfare() {
        if (this.muted) return;
        this.init();
        if (!this.ctx) return;

        const now = this.ctx.currentTime;
        const melody = [
            { f: 523.25, t: 0.00, d: 0.12 },
            { f: 659.25, t: 0.11, d: 0.12 },
            { f: 783.99, t: 0.22, d: 0.12 },
            { f: 1046.50, t: 0.34, d: 0.45 }
        ];

        melody.forEach(m => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(m.f, now + m.t);

            gain.gain.setValueAtTime(0.18, now + m.t);
            gain.gain.exponentialRampToValueAtTime(0.001, now + m.t + m.d);

            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(now + m.t);
            osc.stop(now + m.t + m.d + 0.02);
        });
    }
}

window.sound = new SoundController();
