export function createSound() {
  let audio;
  let master;
  let music;
  let muted = false;
  let timer;
  let next = 0;
  let beat = 0;
  let mode = 'intro';
  const notes = [55, 65.41, 73.42, 82.41, 98, 110, 130.81, 146.83];
  const pattern = [0, 4, 5, 4, 1, 5, 6, 5, 2, 6, 7, 6, 0, 3, 5, 3];

  function tone(from, to, duration, volume, shape = 'triangle', at = audio.currentTime, bus = master) {
    const pitch = audio.createOscillator();
    const gain = audio.createGain();
    pitch.type = shape;
    pitch.frequency.setValueAtTime(from, at);
    pitch.frequency.exponentialRampToValueAtTime(to, at + duration);
    gain.gain.setValueAtTime(.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + .008);
    gain.gain.exponentialRampToValueAtTime(.0001, at + duration);
    pitch.connect(gain).connect(bus);
    pitch.start(at);
    pitch.stop(at + duration + .005);
  }

  function schedule() {
    if (audio.state !== 'running' || document.hidden || muted) return;
    const active = mode === 'playing';
    const step = active ? .153 : .24;
    next = Math.max(next, audio.currentTime + .015);
    while (next < audio.currentTime + .17) {
      const note = notes[pattern[beat % pattern.length]];
      tone(note * 4, note * 4, step * 1.25, .035, 'triangle', next, music);
      if (beat % 4 === 0) {
        tone(note, note, .24, .08, 'sine', next, music);
        if (active) tone(138, 53, .1, .095, 'sine', next, music);
      }
      beat += 1;
      next += step;
    }
  }

  function unlock() {
    if (muted || document.hidden) return;
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!audio) {
        audio = new Audio();
        master = audio.createGain();
        master.connect(audio.destination);
        music = audio.createGain();
        music.connect(master);
        modeGain();
        timer = window.setInterval(schedule, 85);
        window.addEventListener('pagehide', () => { window.clearInterval(timer); timer = null; });
      }
      timer ??= window.setInterval(schedule, 85);
      void audio.resume().then(schedule).catch(() => {});
    } catch { /* Audio is optional for gameplay. */ }
  }

  function modeGain() {
    if (!audio) return;
    master.gain.setTargetAtTime(muted || document.hidden ? 0 : .56, audio.currentTime, .035);
    music.gain.setTargetAtTime(mode === 'paused' ? .4 : .82, audio.currentTime, .08);
  }
  document.addEventListener('visibilitychange', modeGain);
  window.addEventListener('pageshow', () => { if (audio) unlock(); });
  return {
    unlock,
    mode(nextMode) { mode = nextMode; modeGain(); },
    mute(value) { muted = value; modeGain(); if (!value) unlock(); },
    fx(name) {
      if (muted || !audio || audio.state !== 'running') return;
      const now = audio.currentTime;
      if (name === 'shot') tone(920, 370, .055, .036, 'square');
      else if (name === 'burst') tone(215, 55, .21, .15, 'sawtooth');
      else if (name === 'hurt') tone(190, 48, .36, .21, 'square');
      else if (name === 'hit') tone(480, 190, .1, .13);
      else if (name === 'wave') [392, 523, 659, 784].forEach((pitch, i) => tone(pitch, pitch, .2, .11, 'triangle', now + i * .1));
      else tone(380, 590, .13, .1);
    },
  };
}
