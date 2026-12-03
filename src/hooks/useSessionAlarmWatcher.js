import { useEffect, useRef, useState } from 'react';
import { subscribeToAllActiveSessions, tsToDate } from '../firebase/firestore';
import { useToast } from '../context/ToastContext';
import {
  syncActiveSessionsKeepAlive,
  stopKeepAlive,
  triggerTimerAlert,
  unlockTimerAudio,
  subscribeTimerAudioState,
} from '../utils/timerAlarmAudio';

const THIRTY_SEC_MS = 30_500; // slight 0.5s buffer so 30s is never skipped by timer jitter

/**
 * Global Admin/Staff Session Timer Alarm Watcher.
 * Runs across all /admin/* routes inside AdminLayout:
 * - Plays loud 30-second warning alarm + vibration + lockscreen notification
 * - Keeps mobile browser audio channel alive via MediaSession when active sessions run
 * - Auto-unlocks audio on first tap/click anywhere in the admin portal
 */
export function useSessionAlarmWatcher() {
  const toast = useToast();
  const [runningCount, setRunningCount] = useState(0);
  const [criticalCount, setCriticalCount] = useState(0);

  const sessionsRef = useRef([]);
  const alerted30sRef = useRef(new Set());
  const alertedEndedRef = useRef(new Set());
  const toastRef = useRef(toast);
  toastRef.current = toast;

  useEffect(() => {
    const evaluateTimers = () => {
      const now = Date.now();
      const sessions = sessionsRef.current || [];

      let activeRunning = 0;
      let under30Sec = 0;

      for (const s of sessions) {
        if (!s || s.status === 'completed' || s.status === 'paused') continue;

        const endDate = tsToDate(s.sessionEndTime);
        if (!endDate) continue;

        const endMs = endDate.getTime();
        const remaining = endMs - now;
        const alertKey = `${s.id}_${endMs}`;

        if (remaining > 0) {
          activeRunning += 1;
        }

        // ── 30-Second Final Warning Alert ──
        if (remaining > 0 && remaining <= THIRTY_SEC_MS) {
          under30Sec += 1;
          if (!alerted30sRef.current.has(alertKey)) {
            alerted30sRef.current.add(alertKey);
            const secsLeft = Math.max(1, Math.ceil(remaining / 1000));
            const setupLabel = s.setupName || 'PlayStation';
            const userLabel = s.userName || 'Gamer';

            triggerTimerAlert({
              type: '30sec',
              setupName: setupLabel,
              userName: userLabel,
              secondsLeft: secsLeft,
            });

            toastRef.current?.warning(
              `⏰ 30s Left — ${setupLabel}`,
              `${userLabel}'s session has ${secsLeft} seconds remaining!`
            );
          }
        }

        // ── 0-Second Time Up Alert (within 15s expiry window) ──
        if (remaining <= 0 && remaining >= -15_000) {
          if (!alertedEndedRef.current.has(alertKey)) {
            alertedEndedRef.current.add(alertKey);
            const setupLabel = s.setupName || 'PlayStation';
            const userLabel = s.userName || 'Gamer';

            triggerTimerAlert({
              type: 'ended',
              setupName: setupLabel,
              userName: userLabel,
              secondsLeft: 0,
            });

            toastRef.current?.error(
              `⏱️ Time Up — ${setupLabel}`,
              `${userLabel}'s gaming session has ended!`
            );
          }
        }
      }

      setRunningCount(activeRunning);
      setCriticalCount(under30Sec);
      syncActiveSessionsKeepAlive(activeRunning);
    };

    const unsubSessions = subscribeToAllActiveSessions((data) => {
      sessionsRef.current = data || [];
      evaluateTimers();
    });

    const interval = setInterval(evaluateTimers, 1000);

    // Re-check immediately whenever phone screen turns back on or app returns from background
    const handleVisibility = () => {
      evaluateTimers();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    // Passive first-gesture unlock so any tap arms mobile background audio automatically
    let currentUnlocked = false;
    const unsubAudio = subscribeTimerAudioState((st) => {
      currentUnlocked = st.unlocked;
      if (st.unlocked && st.enabled) {
        syncActiveSessionsKeepAlive(sessionsRef.current.filter((s) => {
          if (!s || s.status === 'completed' || s.status === 'paused') return false;
          const endDate = tsToDate(s.sessionEndTime);
          return endDate && endDate.getTime() > Date.now();
        }).length);
      }
    });

    const handleFirstGesture = () => {
      if (!currentUnlocked) {
        unlockTimerAudio({ requestNotification: false, playConfirmBeep: false });
      }
    };
    window.addEventListener('pointerdown', handleFirstGesture, { passive: true });
    window.addEventListener('keydown', handleFirstGesture, { passive: true });

    return () => {
      clearInterval(interval);
      unsubSessions && unsubSessions();
      unsubAudio && unsubAudio();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
      stopKeepAlive();
    };
  }, []);

  return { runningCount, criticalCount };
}
