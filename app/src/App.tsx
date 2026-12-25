import { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import CharacterCreation from './pages/CharacterCreation';
import StatsTab from './pages/StatsTab';
import InventoryTab from './pages/InventoryTab';
import DataTab from './pages/DataTab';
import MapTab from './pages/MapTab';
import JournalTab from './pages/JournalTab';
import CombatTab from './pages/CombatTab';
import CodexTab from './pages/CodexTab';
import RoundTab from './pages/RoundTab';
import { useGameState } from './store/gameState';
import GlobalModal from './components/GlobalModal';
import UpdateToast from './components/UpdateToast';

/** Do we have a Dweller yet? The one definition, used by both route guards. */
function hasDweller(vault: unknown, mainQuest: unknown) {
  return !!vault && !!mainQuest;
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { vault, mainQuest } = useGameState();

  if (!hasDweller(vault, mainQuest)) {
    return <Navigate to="/creation" replace />;
  }

  return <>{children}</>;
}

/** The mirror of ProtectedRoute. The Back gesture from the game lands on
 *  /creation, which greeted a player who already had a Dweller with
 *  "PLAY NOW — ROLL EVERYTHING FOR ME" — one tap from overwriting their save,
 *  and it read as though the character had been lost. Starting over is
 *  deliberate: Data → SAVE & SETTINGS → HARD RESET.
 *
 *  The question is only ever asked ONCE, on arrival. Watching the store
 *  instead would throw the player out of Stage 7 the instant they generated
 *  their Main Quest — mid-flow, before they had read it or pressed "Enter
 *  Wasteland" — because that is the moment a Dweller starts existing. */
function CreationRoute({ children }: { children: React.ReactNode }) {
  const [arrivedWithDweller] = useState(() => {
    const { vault, mainQuest } = useGameState.getState();
    return hasDweller(vault, mainQuest);
  });

  if (arrivedWithDweller) {
    return <Navigate to="/round" replace />;
  }

  return <>{children}</>;
}

function App() {
  return (
    <>
      <GlobalModal />
      <UpdateToast />
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Routes>
        {/* Opening on the character sheet made coming back the next day look
            exactly like a wiped character — Level 1, XP 0, HP 10/10 and no
            sign the save had survived. The Round screen is where the game is,
            and it says what to do next. */}
        <Route path="/" element={<Navigate to="/round" replace />} />
        
        <Route path="/creation" element={
          <CreationRoute>
            {/* h-screen, not min-h-screen: with a min-height the box grows to
                its content and never scrolls — the BODY scrolls instead — so
                the pinned Previous / Next Step row inside had no scrollport to
                stick to and sat below the fold. On a landscape phone that left
                Stage 4, which has no other controls, with nothing to tap. */}
            <div className="h-screen w-screen bg-black text-[#14FF00] p-6 relative flex justify-center items-start">
              <div className="crt-overlay" />
              <CharacterCreation />
            </div>
          </CreationRoute>
        } />
        
        <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
          <Route path="/stats" element={<StatsTab />} />
          <Route path="/inventory" element={<InventoryTab />} />
          <Route path="/data" element={<DataTab />} />
          <Route path="/map" element={<MapTab />} />
          <Route path="/journal" element={<JournalTab />} />
          <Route path="/combat" element={<CombatTab />} />
          <Route path="/codex" element={<CodexTab />} />
          <Route path="/round" element={<RoundTab />} />
        </Route>

        <Route path="*" element={<Navigate to="/round" replace />} />
      </Routes>
    </BrowserRouter>
    </>
  );
}

export default App;
