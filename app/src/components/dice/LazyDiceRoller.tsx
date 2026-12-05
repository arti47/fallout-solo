import { lazy, Suspense } from 'react';

// The 3D dice (three.js + fiber + cannon + drei) are about 2 MB of the bundle,
// and they are only on screen while a roll animates. Loading them on demand
// keeps the first screen reachable on a slow connection; until then the rolling
// overlay just says so. The chunk is cached by the service worker after the
// first roll, so later rolls are instant and it works offline.
const DiceRoller = lazy(() => import('./DiceRoller'));

export default function LazyDiceRoller(props: { numDice: number; onComplete: (results: number[]) => void }) {
  return (
    <Suspense
      fallback={
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90">
          <div className="text-[#14FF00] font-mono uppercase text-sm animate-pulse">Rolling…</div>
        </div>
      }
    >
      <DiceRoller {...props} />
    </Suspense>
  );
}
