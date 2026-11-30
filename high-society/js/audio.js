window.hsSound = new HighSocietySound();

function HighSocietySound() {
  this.context = null;
  this.muted = false;
}

HighSocietySound.prototype.toggleMute = function() {
  this.muted = !this.muted;
  return this.muted;
};

HighSocietySound.prototype.initContext = function() {
  if (this.context === null) {
    this.context = new (window.AudioContext || window.webkitAudioContext)();
    this.context.suspend().then(() => {});
  }
};

HighSocietySound.prototype.resumeContext = function() {
  if (this.context.state === 'suspended') {
    this.context.resume();
  }
};

HighSocietySound.prototype.playClick = function() {
  if (this.muted) return;
  this.initContext();
  this.resumeContext();

  const oscillator = this.context.createOscillator();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(1000, this.context.currentTime);
  oscillator.connect(this.context.destination);
  oscillator.start(this.context.currentTime);
  oscillator.stop(this.context.currentTime + 0.1);

  if (typeof navigator !== 'undefined' && navigator.vibrate && !this.muted) {
    navigator.vibrate(8);
  }
};

HighSocietySound.prototype.playCardFlip = function() {
  if (this.muted) return;
  this.initContext();
  this.resumeContext();

  const oscillator = this.context.createOscillator();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(800, this.context.currentTime);
  oscillator.connect(this.context.destination);
  oscillator.start(this.context.currentTime);
  oscillator.stop(this.context.currentTime + 0.2);

  const gainNode = this.context.createGain();
  gainNode.gain.setValueAtTime(0.5, this.context.currentTime);
  gainNode.gain.exponentialRampToValueAtTime(0.01, this.context.currentTime + 0.2);
  oscillator.connect(gainNode);
  gainNode.connect(this.context.destination);

  if (typeof navigator !== 'undefined' && navigator.vibrate && !this.muted) {
    navigator.vibrate(15);
  }
};

HighSocietySound.prototype.playBillPlace = function(count = 1) {
  if (this.muted) return;
  this.initContext();
  this.resumeContext();

  const oscillator = this.context.createOscillator();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(400, this.context.currentTime);
  oscillator.connect(this.context.destination);
  oscillator.start(this.context.currentTime);
  oscillator.stop(this.context.currentTime + 0.2);

  const gainNode = this.context.createGain();
  gainNode.gain.setValueAtTime(0.5, this.context.currentTime);
  gainNode.gain.exponentialRampToValueAtTime(0.01, this.context.currentTime + 0.2);
  oscillator.connect(gainNode);
  gainNode.connect(this.context.destination);

  if (typeof navigator !== 'undefined' && navigator.vibrate && !this.muted) {
    navigator.vibrate(15 * count);
  }
};

HighSocietySound.prototype.playPass = function() {
  if (this.muted) return;
  this.initContext();
  this.resumeContext();

  const oscillator1 = this.context.createOscillator();
  oscillator1.type = 'sine';
  oscillator1.frequency.setValueAtTime(440, this.context.currentTime);
  oscillator1.connect(this.context.destination);
  oscillator1.start(this.context.currentTime);
  oscillator1.stop(this.context.currentTime + 0.2);

  const oscillator2 = this.context.createOscillator();
  oscillator2.type = 'sine';
  oscillator2.frequency.setValueAtTime(415, this.context.currentTime + 0.1);
  oscillator2.connect(this.context.destination);
  oscillator2.start(this.context.currentTime + 0.1);
  oscillator2.stop(this.context.currentTime + 0.3);

  if (typeof navigator !== 'undefined' && navigator.vibrate && !this.muted) {
    navigator.vibrate(12);
  }
};

HighSocietySound.prototype.playGavel = function() {
  if (this.muted) return;
  this.initContext();
  this.resumeContext();

  const oscillator1 = this.context.createOscillator();
  oscillator1.type = 'triangle';
  oscillator1.frequency.setValueAtTime(160, this.context.currentTime);
  oscillator1.connect(this.context.destination);
  oscillator1.start(this.context.currentTime);
  oscillator1.stop(this.context.currentTime + 0.1);

  const oscillator2 = this.context.createOscillator();
  oscillator2.type = 'sine';
  oscillator2.frequency.setValueAtTime(160, this.context.currentTime + 0.1);
  oscillator2.connect(this.context.destination);
  oscillator2.start(this.context.currentTime + 0.1);
  oscillator2.stop(this.context.currentTime + 0.2);

  const noiseBuffer = this.context.createBuffer(1, this.context.sampleRate * 0.1, this.context.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    data[i] = Math.random() * 2 - 1;
  }

  const noiseSource = this.context.createBufferSource();
  noiseSource.buffer = noiseBuffer;
  noiseSource.connect(this.context.destination);
  noiseSource.start(this.context.currentTime);

  if (typeof navigator !== 'undefined' && navigator.vibrate && !this.muted) {
    navigator.vibrate([30, 40, 60]);
  }
};

HighSocietySound.prototype.playDisgraceAlert = function() {
  if (this.muted) return;
  this.initContext();
  this.resumeContext();

  const oscillator = this.context.createOscillator();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(80, this.context.currentTime);
  oscillator.connect(this.context.destination);
  oscillator.start(this.context.currentTime);
  oscillator.stop(this.context.currentTime + 1);

  if (typeof navigator !== 'undefined' && navigator.vibrate && !this.muted) {
    navigator.vibrate([40, 30, 40]);
  }
};

HighSocietySound.prototype.playFanfare = function() {
  if (this.muted) return;
  this.initContext();
  this.resumeContext();

  const oscillator1 = this.context.createOscillator();
  oscillator1.type = 'sine';
  oscillator1.frequency.setValueAtTime(440, this.context.currentTime);
  oscillator1.connect(this.context.destination);
  oscillator1.start(this.context.currentTime);
  oscillator1.stop(this.context.currentTime + 0.5);

  const oscillator2 = this.context.createOscillator();
  oscillator2.type = 'sine';
  oscillator2.frequency.setValueAtTime(550, this.context.currentTime);
  oscillator2.connect(this.context.destination);
  oscillator2.start(this.context.currentTime);
  oscillator2.stop(this.context.currentTime + 0.5);

  if (typeof navigator !== 'undefined' && navigator.vibrate && !this.muted) {
    navigator.vibrate([40, 30, 90]);
  }
};
