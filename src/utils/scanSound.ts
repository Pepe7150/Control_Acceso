let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  if (!audioCtx || audioCtx.state === 'closed') {
    audioCtx = new AudioCtx();
  }
  return audioCtx;
}

/**
 * Desbloquea el contexto de audio dentro de un gesto del usuario (tap),
 * necesario en WebViews de Android para permitir sonidos posteriores.
 */
export function unlockScanAudio(): void {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  } catch {
    // Si el audio no está disponible, el escaneo continúa sin interrupciones.
  }
}

function playTone(
  frequency: number,
  startOffset: number,
  duration: number,
  volume = 0.25,
  type: OscillatorType = 'sine',
): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume();
  }
  const now = ctx.currentTime + startOffset;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(volume, now + 0.008);
  gain.gain.setValueAtTime(volume, now + Math.max(0.01, duration - 0.02));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  oscillator.connect(gain);
  gain.connect(ctx.destination);
  oscillator.start(now);
  oscillator.stop(now + duration + 0.01);
}

/** Pitido corto de lectura NFC. */
export function playScanBeep(): void {
  try {
    playTone(2200, 0, 0.09, 0.24);
  } catch {
    // Ignorar errores de audio
  }
}

/** Dos tonos ascendentes: Ingreso registrado. */
export function playEntryBeep(): void {
  try {
    playTone(880, 0, 0.08, 0.22);
    playTone(1320, 0.09, 0.12, 0.26);
  } catch {
    // Ignorar errores de audio
  }
}

/** Dos tonos descendentes: Egreso registrado. */
export function playExitBeep(): void {
  try {
    playTone(1175, 0, 0.08, 0.22);
    playTone(740, 0.09, 0.14, 0.24);
  } catch {
    // Ignorar errores de audio
  }
}

/** Tono grave de advertencia / error / tag desconocido. */
export function playWarningBeep(): void {
  try {
    playTone(420, 0, 0.16, 0.26, 'triangle');
  } catch {
    // Ignorar errores de audio
  }
}

/** Alerta sonora de tiempo superado (aviso o crítico). */
export function playTimerAlertBeep(critical: boolean): void {
  try {
    if (critical) {
      playTone(980, 0, 0.14, 0.3, 'square');
      playTone(980, 0.2, 0.14, 0.3, 'square');
      playTone(1240, 0.4, 0.22, 0.32, 'square');
    } else {
      playTone(780, 0, 0.15, 0.22, 'triangle');
      playTone(780, 0.22, 0.15, 0.22, 'triangle');
    }
  } catch {
    // Ignorar errores de audio
  }
}
