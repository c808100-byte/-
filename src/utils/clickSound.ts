const MUTE_STORAGE_KEY = 'daftar-aljumla-sound-muted-v1';

let audioCtx: AudioContext | null = null;
const muteListeners = new Set<(muted: boolean) => void>();

export function isClickSoundMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setClickSoundMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // ignore storage quota errors
  }
  muteListeners.forEach((cb) => cb(muted));
  if (!muted) {
    playKeyboardClickSound(true);
  }
}

export function subscribeClickSoundMute(
  cb: (muted: boolean) => void
): () => void {
  muteListeners.add(cb);
  return () => {
    muteListeners.delete(cb);
  };
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/**
 * Calm, warm, loud rounded key-tap sound without harsh static hiss.
 */
export function playKeyboardClickSound(force = false): void {
  if (!force && isClickSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-14, now);
    compressor.knee.setValueAtTime(12, now);
    compressor.ratio.setValueAtTime(5, now);
    compressor.attack.setValueAtTime(0.002, now);
    compressor.release.setValueAtTime(0.05, now);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(1.45, now);

    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    // 1. Calm, warm low-mid body tap (clean rounded sine drop)
    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = 'sine';
    bodyOsc.frequency.setValueAtTime(520, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(150, now + 0.032);

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.001, now);
    bodyGain.gain.linearRampToValueAtTime(1.0, now + 0.002);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.036);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(compressor);

    bodyOsc.start(now);
    bodyOsc.stop(now + 0.04);

    // 2. Gentle soft keycap harmonic for tactile clarity without harsh treble buzz
    const tapOsc = ctx.createOscillator();
    tapOsc.type = 'triangle';
    tapOsc.frequency.setValueAtTime(1020, now);
    tapOsc.frequency.exponentialRampToValueAtTime(380, now + 0.015);

    const tapFilter = ctx.createBiquadFilter();
    tapFilter.type = 'lowpass';
    tapFilter.frequency.setValueAtTime(1800, now);

    const tapGain = ctx.createGain();
    tapGain.gain.setValueAtTime(0.001, now);
    tapGain.gain.linearRampToValueAtTime(0.42, now + 0.0015);
    tapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.017);

    tapOsc.connect(tapFilter);
    tapFilter.connect(tapGain);
    tapGain.connect(compressor);

    tapOsc.start(now);
    tapOsc.stop(now + 0.02);
  } catch {
    // ignore Web Audio errors on restricted contexts
  }
}
