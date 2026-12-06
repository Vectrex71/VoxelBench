/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { LandingPage, StudioLaunchOptions } from './components/LandingPage';
import { MobileGate, isPhoneOnlyDevice } from './components/MobileGate';
import { sounds } from './utils/audio';
import { sendWakeBeacon } from './utils/telemetry';

export interface StudioLaunchRequest {
  nonce: number;
  options?: StudioLaunchOptions;
}

// Lazy-load the entire 3D studio & WebGL2 engine so initial Landing Page visits stay fast and lightweight
const VoxelStudio = React.lazy(() => import('./VoxelStudio'));

const StudioLoadingFallback: React.FC = () => (
  <div className="w-screen h-screen bg-[#111317] text-zinc-100 flex flex-col items-center justify-center gap-4 select-none">
    <div className="w-9 h-9 rounded-full border-2 border-[#4da3ff]/25 border-t-[#4da3ff] animate-spin" />
    <div className="flex flex-col items-center gap-1">
      <span className="font-mono text-xs tracking-[0.18em] uppercase text-zinc-200">
        VOXELBENCH
      </span>
      <span className="text-xs text-zinc-500">Loading 3D Studio Engine…</span>
    </div>
  </div>
);

export default function App() {
  const [showLanding, setShowLanding] = useState<boolean>(true);
  const [showMobileGate, setShowMobileGate] = useState<boolean>(false);
  const [hasEnteredStudio, setHasEnteredStudio] = useState<boolean>(false);
  const [launchRequest, setLaunchRequest] = useState<StudioLaunchRequest | null>(null);

  useEffect(() => {
    sendWakeBeacon();
  }, []);

  // Gentle background prefetch of the studio bundle on desktop once the landing page is idle
  useEffect(() => {
    if (hasEnteredStudio || isPhoneOnlyDevice()) return;
    let cancelled = false;
    const prefetch = () => {
      if (!cancelled) {
        void import('./VoxelStudio');
      }
    };
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    const cic = (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
    if (typeof ric === 'function') {
      const id = ric(prefetch, { timeout: 3500 });
      return () => {
        cancelled = true;
        cic?.(id);
      };
    }
    const timer = window.setTimeout(prefetch, 2500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [hasEnteredStudio]);

  // If a user on MobileGate rotates/docks a tablet with keyboard/mouse, allow entering automatically
  useEffect(() => {
    if (!showMobileGate) return;
    const onResize = () => {
      if (!isPhoneOnlyDevice()) {
        setShowMobileGate(false);
        setShowLanding(true);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [showMobileGate]);

  const handleLaunchStudio = useCallback((options?: StudioLaunchOptions) => {
    if (isPhoneOnlyDevice()) {
      setShowLanding(false);
      setShowMobileGate(true);
      sounds.playClick();
      return;
    }
    setHasEnteredStudio(true);
    setShowMobileGate(false);
    setShowLanding(false);
    setLaunchRequest((prev) => ({ nonce: (prev?.nonce ?? 0) + 1, options }));
    sounds.playClick();
  }, []);

  const handleReturnToLanding = useCallback(() => {
    setShowMobileGate(false);
    setShowLanding(true);
    sounds.playClick();
  }, []);

  return (
    <>
      {showMobileGate && <MobileGate onReturnToLanding={handleReturnToLanding} />}
      {!showMobileGate && showLanding && (
        <LandingPage hasActiveSession={hasEnteredStudio} onLaunchStudio={handleLaunchStudio} />
      )}
      {hasEnteredStudio && (
        <Suspense fallback={!showLanding && !showMobileGate ? <StudioLoadingFallback /> : null}>
          <VoxelStudio
            visible={!showLanding && !showMobileGate}
            launchRequest={launchRequest}
            onReturnToLanding={handleReturnToLanding}
          />
        </Suspense>
      )}
    </>
  );
}
