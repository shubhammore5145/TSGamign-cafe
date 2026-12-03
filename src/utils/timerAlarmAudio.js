// ═══════════════════════════════════════════════════════════════════════
// TS GAMING CAFÉ — TIMER 30s SOUND & BACKGROUND (SCREEN-OFF) ALERT ENGINE
// Synthesizes crisp PCM WAV audio blobs in memory (zero network latency)
// + MediaSession keep-alive so Android/iOS phones ring even when screen is off
// + Service Worker lockscreen notifications + hardware vibration
// ═══════════════════════════════════════════════════════════════════════

const SOUND_ENABLED_KEY = 'ts_timer_sound_enabled';

let audioCtx = null;
let keepAliveAudio = null;
let alarmAudio = null;

let silentWavUrl = null;
let warning30sWavUrl = null;
let endedWavUrl = null;

let audioUnlocked = false;
let keepAliveWanted = false;
let isSwappingForAlarm = false;
let restoreLoopTimeout = null;

const stateListeners = new Set();

function notifyListeners() {
  const snapshot = getTimerAudioState();
  stateListeners.forEach((cb) => {
    try {
      cb(snapshot);
    } catch {
      // ignore listener error
    }
  });
}

export function isSoundEnabled() {
  try {
    const val = localStorage.getItem(SOUND_ENABLED_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled) {
  try {
    localStorage.setItem(SOUND_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
  if (!enabled) {
    stopKeepAlive();
  }
  notifyListeners();
}

export function getTimerAudioState() {
  const notifPerm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
  return {
    enabled: isSoundEnabled(),
    unlocked: audioUnlocked,
    keepAliveActive: Boolean(keepAliveAudio && !keepAliveAudio.paused && keepAliveWanted),
    notificationPermission: notifPerm,
  };
}

export function subscribeTimerAudioState(callback) {
  stateListeners.add(callback);
  callback(getTimerAudioState());
  return () => stateListeners.delete(callback);
}

// ── PCM WAV Synthesis Helpers ───────────────────────────────────────────
function encodePcm16Wav(samples, sampleRate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeString = (offset, str) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function buildSilentKeepAliveWavUrl() {
  if (silentWavUrl) return silentWavUrl;
  const sampleRate = 8000;
  const durationSec = 2;
  const totalSamples = sampleRate * durationSec;
  const samples = new Float32Array(totalSamples);
  // Ultra-tiny sub-audible dither (-90dB) so mobile OS audio hardware stays awake
  for (let i = 0; i < totalSamples; i += 1) {
    samples[i] = i % 2 === 0 ? 0.00003 : -0.00003;
  }
  silentWavUrl = URL.createObjectURL(encodePcm16Wav(samples, sampleRate));
  return silentWavUrl;
}

function buildPatternWavUrl(segments, totalDurationSec, sampleRate = 22050) {
  const totalSamples = Math.floor(sampleRate * totalDurationSec);
  const samples = new Float32Array(totalSamples);

  for (const seg of segments) {
    const startIdx = Math.floor(seg.start * sampleRate);
    const endIdx = Math.min(totalSamples, Math.floor(seg.end * sampleRate));
    const segLen = endIdx - startIdx;
    const attackSamples = Math.min(Math.floor(0.015 * sampleRate), Math.floor(segLen * 0.2));
    const releaseSamples = Math.min(Math.floor(0.025 * sampleRate), Math.floor(segLen * 0.25));

    for (let i = startIdx; i < endIdx; i += 1) {
      const localIdx = i - startIdx;
      const t = i / sampleRate;

      let env = 1;
      if (localIdx < attackSamples) {
        env = localIdx / Math.max(1, attackSamples);
      } else if (segLen - localIdx < releaseSamples) {
        env = (segLen - localIdx) / Math.max(1, releaseSamples);
      }

      const f1 = seg.freq || 987.77;
      const f2 = seg.freq2 || f1 * 1.5;
      const wave = 0.68 * Math.sin(2 * Math.PI * f1 * t) + 0.32 * Math.sin(2 * Math.PI * f2 * t);
      samples[i] = Math.max(-0.98, Math.min(0.98, samples[i] + wave * env * (seg.gain || 0.92)));
    }
  }

  return URL.createObjectURL(encodePcm16Wav(samples, sampleRate));
}

function getWarning30sWavUrl() {
  if (warning30sWavUrl) return warning30sWavUrl;
  // Crisp, urgent 3-burst double alarm beep (~2.8s)
  warning30sWavUrl = buildPatternWavUrl(
    [
      { start: 0.02, end: 0.22, freq: 987.77, freq2: 1480.0, gain: 0.95 },
      { start: 0.28, end: 0.48, freq: 1174.66, freq2: 1760.0, gain: 0.95 },

      { start: 0.72, end: 0.92, freq: 987.77, freq2: 1480.0, gain: 0.95 },
      { start: 0.98, end: 1.18, freq: 1174.66, freq2: 1760.0, gain: 0.95 },

      { start: 1.42, end: 1.65, freq: 987.77, freq2: 1480.0, gain: 0.95 },
      { start: 1.72, end: 2.25, freq: 1318.51, freq2: 1975.5, gain: 0.95 },
    ],
    2.4
  );
  return warning30sWavUrl;
}

function getEndedWavUrl() {
  if (endedWavUrl) return endedWavUrl;
  // Distinct 4-chime session ended alert
  endedWavUrl = buildPatternWavUrl(
    [
      { start: 0.02, end: 0.25, freq: 1046.5, freq2: 1567.98, gain: 0.9 },
      { start: 0.3, end: 0.55, freq: 783.99, freq2: 1174.66, gain: 0.9 },
      { start: 0.65, end: 0.9, freq: 1046.5, freq2: 1567.98, gain: 0.9 },
      { start: 0.98, end: 1.5, freq: 1318.51, freq2: 1975.53, gain: 0.95 },
    ],
    1.7
  );
  return endedWavUrl;
}

// ── Audio Elements Setup ────────────────────────────────────────────────
function ensureAudioElements() {
  if (typeof Audio === 'undefined') return;

  if (!keepAliveAudio) {
    keepAliveAudio = new Audio(buildSilentKeepAliveWavUrl());
    keepAliveAudio.loop = true;
    keepAliveAudio.preload = 'auto';
    keepAliveAudio.setAttribute('playsinline', 'true');
  }

  if (!alarmAudio) {
    alarmAudio = new Audio(getWarning30sWavUrl());
    alarmAudio.preload = 'auto';
    alarmAudio.volume = 1.0;
    alarmAudio.setAttribute('playsinline', 'true');
  }
}

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playWebAudioFallback(type = '30sec') {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const notes =
      type === 'ended'
        ? [
            { t: 0.0, d: 0.2, f: 1046.5 },
            { t: 0.25, d: 0.2, f: 783.99 },
            { t: 0.5, d: 0.2, f: 1046.5 },
            { t: 0.78, d: 0.45, f: 1318.51 },
          ]
        : [
            { t: 0.0, d: 0.18, f: 987.77 },
            { t: 0.24, d: 0.18, f: 1174.66 },
            { t: 0.65, d: 0.18, f: 987.77 },
            { t: 0.89, d: 0.18, f: 1174.66 },
            { t: 1.3, d: 0.4, f: 1318.51 },
          ];

    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.f, now + n.t);
      gain.gain.setValueAtTime(0.001, now + n.t);
      gain.gain.linearRampToValueAtTime(0.45, now + n.t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.d + 0.02);
    }
  } catch {
    // ignore oscillator error
  }
}

// ── MediaSession API (Keeps Android/iOS tab alive with screen OFF) ──────
function updateMediaSession(activeCount) {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    if (activeCount > 0 && isSoundEnabled()) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `🎮 ${activeCount} Live Timer${activeCount > 1 ? 's' : ''} Running`,
        artist: 'TS Gaming Café · 30s Sound Alert Armed',
        album: 'Screen-Off Alarm Active',
        artwork: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      });
      navigator.mediaSession.playbackState = 'playing';
      try {
        navigator.mediaSession.setActionHandler('play', () => {
          ensureAudioElements();
          keepAliveAudio?.play().catch(() => {});
        });
        navigator.mediaSession.setActionHandler('pause', () => {
          // Keep timer notifications working even if media bar pause tapped
          keepAliveAudio?.pause();
        });
      } catch {
        // some browsers ignore unsupported action handlers
      }
    } else {
      navigator.mediaSession.playbackState = 'none';
    }
  } catch {
    // ignore MediaSession errors
  }
}

function startKeepAlive(activeCount) {
  if (!audioUnlocked || !isSoundEnabled() || activeCount <= 0) return;
  ensureAudioElements();
  keepAliveWanted = true;
  if (!keepAliveAudio || isSwappingForAlarm) {
    updateMediaSession(activeCount);
    return;
  }

  const silentUrl = buildSilentKeepAliveWavUrl();
  if (keepAliveAudio.src !== silentUrl) {
    keepAliveAudio.src = silentUrl;
  }
  keepAliveAudio.loop = true;
  keepAliveAudio.volume = 0.05;

  if (keepAliveAudio.paused) {
    keepAliveAudio
      .play()
      .then(() => {
        updateMediaSession(activeCount);
        notifyListeners();
      })
      .catch(() => {
        // Will succeed cleanly on next user gesture
      });
  } else {
    updateMediaSession(activeCount);
  }
}

export function stopKeepAlive() {
  keepAliveWanted = false;
  if (keepAliveAudio && !keepAliveAudio.paused && !isSwappingForAlarm) {
    try {
      keepAliveAudio.pause();
    } catch {
      // ignore
    }
  }
  updateMediaSession(0);
  notifyListeners();
}

let lastActiveCount = 0;

export function syncActiveSessionsKeepAlive(activeCount) {
  lastActiveCount = Math.max(0, Number(activeCount) || 0);
  if (lastActiveCount > 0 && isSoundEnabled() && audioUnlocked) {
    startKeepAlive(lastActiveCount);
  } else {
    stopKeepAlive();
  }
}

// ── Unlock Audio on User Gesture (Required by Android/iOS Browsers) ─────
export async function unlockTimerAudio({ requestNotification = false, playConfirmBeep = false } = {}) {
  try {
    ensureAudioElements();
    getAudioContext();

    // Prime silent keep-alive element inside user gesture
    if (keepAliveAudio && !isSwappingForAlarm) {
      keepAliveAudio.src = buildSilentKeepAliveWavUrl();
      keepAliveAudio.loop = true;
      keepAliveAudio.volume = 0.05;
      try {
        await keepAliveAudio.play();
        if (!(lastActiveCount > 0 && isSoundEnabled())) {
          keepAliveAudio.pause();
          keepAliveAudio.currentTime = 0;
        }
      } catch {
        // ignore if play rejected
      }
    }

    // Prime alarm element inside user gesture
    if (alarmAudio) {
      alarmAudio.src = getWarning30sWavUrl();
      alarmAudio.volume = playConfirmBeep ? 0.7 : 0.01;
      try {
        await alarmAudio.play();
        if (!playConfirmBeep) {
          alarmAudio.pause();
          alarmAudio.currentTime = 0;
        }
        alarmAudio.volume = 1.0;
      } catch {
        alarmAudio.volume = 1.0;
      }
    }

    audioUnlocked = true;

    if (requestNotification && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {
        // ignore
      }
    }

    if (lastActiveCount > 0 && isSoundEnabled()) {
      startKeepAlive(lastActiveCount);
    }

    notifyListeners();
    return true;
  } catch {
    notifyListeners();
    return false;
  }
}

// ── Show Lockscreen / Background Notification via Service Worker ──────────
async function showTimerNotification({ type, setupName, userName, secondsLeft }) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

  const isEnded = type === 'ended';
  const title = isEnded
    ? `⏱️ TIME UP — ${setupName || 'Station'}`
    : `⏰ 30 SECONDS LEFT — ${setupName || 'Station'}`;
  const body = isEnded
    ? `${userName || 'Gamer'}'s session on ${setupName || 'PlayStation'} has finished!`
    : `${userName || 'Gamer'} (${setupName || 'PlayStation'}) has only ${secondsLeft || 30}s remaining!`;

  const options = {
    body,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: `ts-timer-${type}-${setupName || 'station'}`,
    renotify: true,
    requireInteraction: true,
    silent: false,
    vibrate: [350, 140, 350, 140, 500],
    data: { url: '/admin/sessions' },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return;
      }
    }
  } catch {
    // fallback below
  }

  try {
    new Notification(title, options);
  } catch {
    // mobile browser blocks window.Notification directly without SW
  }
}

// ── Play Loud Alarm Sound (Works Even When Phone Screen is Off / Locked) ──
export function triggerTimerAlert({ type = '30sec', setupName = 'Station', userName = 'Gamer', secondsLeft = 30 } = {}) {
  // 1. Hardware vibration (works in foreground & via SW notification in background)
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(type === 'ended' ? [400, 150, 400, 150, 600] : [350, 120, 350, 120, 500]);
    }
  } catch {
    // ignore vibration unsupported
  }

  // 2. Lockscreen / System Notification
  showTimerNotification({ type, setupName, userName, secondsLeft });

  if (!isSoundEnabled()) return;

  ensureAudioElements();
  const targetWavUrl = type === 'ended' ? getEndedWavUrl() : getWarning30sWavUrl();

  // 3. CRITICAL SCREEN-OFF MOBILE FIX:
  // If keepAliveAudio is currently holding an active OS media playback channel,
  // temporarily swap its src to the loud alarm WAV & play it on the SAME active
  // media element, then seamlessly resume the silent keep-alive loop afterwards!
  if (keepAliveAudio && !keepAliveAudio.paused && !isSwappingForAlarm) {
    isSwappingForAlarm = true;
    if (restoreLoopTimeout) clearTimeout(restoreLoopTimeout);

    const restoreSilentLoop = () => {
      if (!isSwappingForAlarm) return;
      isSwappingForAlarm = false;
      if (restoreLoopTimeout) {
        clearTimeout(restoreLoopTimeout);
        restoreLoopTimeout = null;
      }
      if (keepAliveAudio) {
        keepAliveAudio.onended = null;
        if (keepAliveWanted && isSoundEnabled() && lastActiveCount > 0) {
          keepAliveAudio.src = buildSilentKeepAliveWavUrl();
          keepAliveAudio.loop = true;
          keepAliveAudio.volume = 0.05;
          keepAliveAudio.play().catch(() => {});
        } else {
          keepAliveAudio.pause();
        }
      }
    };

    try {
      keepAliveAudio.loop = false;
      keepAliveAudio.volume = 1.0;
      keepAliveAudio.src = targetWavUrl;
      keepAliveAudio.onended = restoreSilentLoop;
      keepAliveAudio.play().catch(() => {
        restoreSilentLoop();
        playWebAudioFallback(type);
      });
      restoreLoopTimeout = setTimeout(restoreSilentLoop, 3600);
      return;
    } catch {
      restoreSilentLoop();
    }
  }

  // 4. Direct unlocked <audio> playback + WebAudio fallback
  let playedHtmlAudio = false;
  if (alarmAudio) {
    try {
      alarmAudio.src = targetWavUrl;
      alarmAudio.currentTime = 0;
      alarmAudio.volume = 1.0;
      const p = alarmAudio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => playWebAudioFallback(type));
      }
      playedHtmlAudio = true;
    } catch {
      playedHtmlAudio = false;
    }
  }

  if (!playedHtmlAudio) {
    playWebAudioFallback(type);
  }
}

export async function testTimerSound() {
  await unlockTimerAudio({ requestNotification: true, playConfirmBeep: false });
  triggerTimerAlert({
    type: '30sec',
    setupName: 'Station #01 (Test)',
    userName: '30s Alarm Test',
    secondsLeft: 30,
  });
}
