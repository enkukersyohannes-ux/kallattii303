import {useEffect, useRef, useState} from 'react';

interface UseAutoLockAndShakeOptions {
  isPrivateOpen: boolean;
  inactivityLimitSeconds?: number;
  shakeEnabled: boolean;
  onAutoLock: () => void;
  onQuickExit: () => void;
}

export function useAutoLockAndShake({
  isPrivateOpen,
  inactivityLimitSeconds = 90,
  shakeEnabled,
  onAutoLock,
  onQuickExit,
}: UseAutoLockAndShakeOptions): {secondsLeft: number} {
  const [secondsLeft, setSecondsLeft] = useState(inactivityLimitSeconds);
  const lastActivityRef = useRef<number>(Date.now());
  const shakeHitsRef = useRef<number[]>([]);

  // Inactivity countdown + background visibility auto-lock when Private Room is open
  useEffect(() => {
    if (!isPrivateOpen) {
      setSecondsLeft(inactivityLimitSeconds);
      return;
    }

    lastActivityRef.current = Date.now();
    setSecondsLeft(inactivityLimitSeconds);

    const markActive = () => {
      lastActivityRef.current = Date.now();
      setSecondsLeft(inactivityLimitSeconds);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        onAutoLock();
      }
    };

    const handlePageHide = () => {
      onAutoLock();
    };

    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'touchstart',
      'scroll',
    ];
    events.forEach((ev) => window.addEventListener(ev, markActive, {passive: true}));
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);

    const interval = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - lastActivityRef.current) / 1000);
      const remaining = Math.max(0, inactivityLimitSeconds - elapsed);
      setSecondsLeft(remaining);
      if (remaining <= 0) {
        onAutoLock();
      }
    }, 1000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, markActive));
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      window.clearInterval(interval);
    };
  }, [isPrivateOpen, inactivityLimitSeconds, onAutoLock]);

  // Shake-to-exit backup listener
  useEffect(() => {
    if (!shakeEnabled) return;

    const handleMotion = (event: DeviceMotionEvent) => {
      const acc = event.accelerationIncludingGravity || event.acceleration;
      if (!acc) return;
      const x = acc.x ?? 0;
      const y = acc.y ?? 0;
      const z = acc.z ?? 0;
      const magnitude = Math.sqrt(x * x + y * y + z * z);

      // Typical gravity ~9.8; strong intentional shake exceeds ~23 m/s^2
      if (magnitude > 23) {
        const now = Date.now();
        shakeHitsRef.current = shakeHitsRef.current.filter((t) => now - t < 700);
        shakeHitsRef.current.push(now);
        if (shakeHitsRef.current.length >= 2) {
          shakeHitsRef.current = [];
          onQuickExit();
        }
      }
    };

    window.addEventListener('devicemotion', handleMotion);
    return () => window.removeEventListener('devicemotion', handleMotion);
  }, [shakeEnabled, onQuickExit]);

  return {secondsLeft};
}
