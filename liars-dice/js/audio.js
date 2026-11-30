// #03 라이어스 다이스 — 절차적(Web Audio) 효과음. 외부 파일 없이 합성합니다.
(function () {
    'use strict';

    function LiarsDiceSound() {
        this.context = null;
        this.muted = false;
    }

    LiarsDiceSound.prototype.toggleMute = function () {
        this.muted = !this.muted;
        return this.muted;
    };

    LiarsDiceSound.prototype.ready = function () {
        if (this.muted) return false;
        try {
            if (!this.context) {
                const Ctx = window.AudioContext || window.webkitAudioContext;
                if (!Ctx) return false;
                this.context = new Ctx();
            }
            if (this.context.state === 'suspended') this.context.resume();
            return true;
        } catch (e) {
            return false;
        }
    };

    LiarsDiceSound.prototype.tone = function (freq, start, dur, type, gain, slideTo) {
        const ctx = this.context;
        const t0 = ctx.currentTime + start;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(freq, t0);
        if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
        g.gain.setValueAtTime(gain || 0.15, t0);
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + dur + 0.02);
    };

    // 컵 안에서 주사위가 달그락거리는 소리
    LiarsDiceSound.prototype.noiseBurst = function (start, dur, gain) {
        const ctx = this.context;
        const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const src = ctx.createBufferSource();
        const filter = ctx.createBiquadFilter();
        const g = ctx.createGain();
        filter.type = 'bandpass';
        filter.frequency.value = 1800;
        g.gain.value = gain || 0.12;
        src.buffer = buf;
        src.connect(filter);
        filter.connect(g);
        g.connect(ctx.destination);
        src.start(ctx.currentTime + start);
    };

    LiarsDiceSound.prototype.vibrate = function (ms) {
        try {
            if (!this.muted && typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(ms);
        } catch (e) { /* 진동 미지원은 무시 */ }
    };

    LiarsDiceSound.prototype.playClick = function () {
        if (!this.ready()) return;
        this.tone(900, 0, 0.07, 'sine', 0.1);
        this.vibrate(8);
    };

    LiarsDiceSound.prototype.playShake = function () {
        if (!this.ready()) return;
        for (let i = 0; i < 6; i++) this.noiseBurst(i * 0.07, 0.06, 0.1);
        this.vibrate(20);
    };

    LiarsDiceSound.prototype.playBid = function () {
        if (!this.ready()) return;
        this.tone(330, 0, 0.12, 'triangle', 0.14);
        this.tone(495, 0.08, 0.14, 'triangle', 0.12);
    };

    LiarsDiceSound.prototype.playChallenge = function () {
        if (!this.ready()) return;
        this.tone(160, 0, 0.35, 'sawtooth', 0.16, 90);
        this.tone(240, 0.05, 0.3, 'square', 0.07, 120);
        this.vibrate([30, 40, 30]);
    };

    LiarsDiceSound.prototype.playReveal = function () {
        if (!this.ready()) return;
        for (let i = 0; i < 4; i++) this.noiseBurst(i * 0.05, 0.05, 0.08);
        this.tone(520, 0.2, 0.15, 'sine', 0.1);
    };

    LiarsDiceSound.prototype.playLoseDie = function () {
        if (!this.ready()) return;
        this.tone(300, 0, 0.35, 'sawtooth', 0.12, 110);
    };

    LiarsDiceSound.prototype.playGain = function () {
        if (!this.ready()) return;
        this.tone(523, 0, 0.12, 'triangle', 0.13);
        this.tone(659, 0.1, 0.12, 'triangle', 0.13);
        this.tone(784, 0.2, 0.2, 'triangle', 0.13);
    };

    LiarsDiceSound.prototype.playFanfare = function () {
        if (!this.ready()) return;
        [523, 659, 784, 1047].forEach((f, i) => this.tone(f, i * 0.13, 0.28, 'triangle', 0.14));
    };

    window.ldSound = new LiarsDiceSound();
})();
