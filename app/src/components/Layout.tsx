import { Outlet, NavLink } from 'react-router-dom';
import { Activity, Backpack, Database, Map as MapIcon, Book, BookOpen, Compass } from 'lucide-react';
import SkillTestModal from './SkillTestModal';
import OracleWidget from './OracleWidget';
import MuseWidget from './MuseWidget';
import DeathModal from './DeathModal';
import TutorialOverlay from './TutorialOverlay';
import { useRoomForFloatingButtons } from '../hooks/useRoomForFloatingButtons';
import { ToolDockBar } from './ToolDock';
import { useGameState } from '../store/gameState';

export default function Layout() {
  const roomForButtons = useRoomForFloatingButtons();
  const {
    hp, maxHp, rads, ap, maxAp, luck, maxLuck, combatActive,
    supplies, caps, level, xp, round, day, stage, currentSector, inDanger,
    actionsThisRound, sectorData, injuries
  } = useGameState();

  // Whether this square is irradiated: a Safe Action here costs 1 Rad
  // (pg.111), which the bots check against the Rads in this same header.
  const irradiated = !!sectorData[currentSector]?.truths?.some(t => t.startsWith('Irradiated'));

  const navItems = [
    { name: 'Round', path: '/round', icon: Compass },
    { name: 'Stats', path: '/stats', icon: Activity },
    { name: 'Gear', path: '/inventory', icon: Backpack },
    { name: 'Data', path: '/data', icon: Database },
    { name: 'Map', path: '/map', icon: MapIcon },
    { name: 'Journal', path: '/journal', icon: Book },
    { name: 'Codex', path: '/codex', icon: BookOpen },
  ];

  return (
    <div className="h-screen w-full bg-[#051a05] text-[#14FF00] font-mono overflow-hidden select-none flex flex-col relative">
      <div className="crt-overlay" />
      {/* The tab bar is the last thing in the document, so reaching it by
          keyboard cost 34 Tab presses from the top of a screen. This is the
          usual way out: hidden until it is focused, first in the order. */}
      <a
        href="#tab-bar"
        className="sr-only focus:not-sr-only focus:absolute focus:z-[70] focus:top-2 focus:left-2 focus:bg-black focus:text-[#14FF00] focus:border-2 focus:border-[#14FF00] focus:px-3 focus:py-2 focus:uppercase"
      >
        Skip to the tabs
      </a>
      <DeathModal />
      
      {/* Header */}
      <header className="border-b-2 border-[#14FF00] p-4 flex justify-between items-center opacity-90">
        <h1 className="text-xl uppercase tracking-widest">Pip-Boy 3000 Mark IV</h1>
        <div
          className="flex gap-4 text-sm"
          data-bot="vitals"
          data-bot-hp={hp}
          data-bot-hpmax={Math.max(1, maxHp - rads)}
          data-bot-maxhp={maxHp}
          data-bot-rads={rads}
          data-bot-ap={ap}
          data-bot-apmax={maxAp}
          data-bot-lp={luck}
          data-bot-lpmax={maxLuck}
          data-bot-supplies={supplies}
          data-bot-caps={caps}
          data-bot-level={level}
          data-bot-xp={xp}
          data-bot-round={round}
          data-bot-day={day}
          data-bot-stage={stage}
          data-bot-sector={currentSector}
          data-bot-danger={String(inDanger)}
          data-bot-combat={String(combatActive)}
          data-bot-actions={actionsThisRound.join('|')}
          data-bot-irradiated={String(irradiated)}
          data-bot-injuries={injuries.length}
        >
          {/* Rads quietly shrink your maximum HP (Ch.4, p. 97), and a player
              watching it fall from 10 to 2 over five Rounds had nothing on
              this screen to explain it — Rads were named only on the Stats
              tab. Now the cause travels with the number. */}
          <span className="uppercase" title={rads > 0 ? `Maximum HP is ${maxHp} less ${rads} Rad${rads === 1 ? '' : 's'}` : undefined}>
            HP {hp}/{Math.max(1, maxHp - rads)}
            {rads > 0 && <span className="text-amber-400"> (−{rads} rads)</span>}
          </span>
          <span className="uppercase">AP {ap}/{maxAp}</span>
          <span className="uppercase" title="Luck Points — spend one to re-roll">LP {luck}/{maxLuck}</span>
        </div>
      </header>

      {/* Dynamic Content Area */}
      {/* The floating buttons hover over the bottom corners, so the content
          reserves room for them: without it they sat on top of the quest text
          on the Round screen, gear names in Inventory and the Vault-Tec record
          in the Journal. The tallest stack (Muse above Oracle) reaches about
          140px into this area. No extra room when they are hidden. */}
      <main className={`flex-1 overflow-y-auto px-4 pt-4 custom-scrollbar ${roomForButtons ? 'pb-40' : 'pb-4'}`}>
        <Outlet />
        {/* In the flow, after the screen's own content. As a floating panel it
            sat on top of whatever was near the bottom of the page and
            swallowed taps on it — HARD RESET on this very tab was unreachable
            until the tip had been acknowledged, with no hint why. */}
        <TutorialOverlay />
      </main>

      {/* Global Action Widgets. The floating Skill Test / Oracle / Muse buttons
          are hidden during combat — combat is a focused takeover with its own
          rollers, and these FABs (bottom-left and bottom-right) would otherwise
          sit on top of the combat action buttons. */}
      {!combatActive && <SkillTestModal />}
      {!combatActive && <OracleWidget />}
      {!combatActive && <MuseWidget />}

      {/* Bottom Navigation Bar */}
      <nav id="tab-bar" tabIndex={-1} className="border-t-2 border-[#14FF00] bg-black">
        {/* Where the three tools dock when they cannot float. It belongs
            inside the nav: like the tab bar it is chrome that is always there,
            not part of the screen's own content. */}
        {!combatActive && !roomForButtons && <ToolDockBar />}
        <ul className="flex items-stretch px-1 py-2">
          {navItems.map((item) => (
            <li key={item.name} className="flex-1 min-w-0 text-center">
              <NavLink
                to={item.path}
                className={({ isActive }) =>
                  `flex flex-col items-center px-0.5 py-1.5 rounded transition-colors ${
                    isActive ? 'bg-[#14FF00] text-black' : 'text-[#14FF00] hover:bg-[#051A05]'
                  }`
                }
              >
                <item.icon size={20} className="mb-1 shrink-0" />
                <span className="text-[11px] uppercase leading-none truncate max-w-full">{item.name}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
