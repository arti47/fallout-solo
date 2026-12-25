/** Should the Skill Test / Oracle / Muse tools float over the page?
 *
 *  No. They used to, in the bottom corners, and four beginners who had never
 *  seen the app were caught by it: they covered the quest Blocker line on the
 *  very first game screen, the journal prompt and its writing box, the chosen
 *  solution and the Difficulty, map squares (including the one the game had
 *  just named as the quest Blocker's), Cancel and Roll, a tutorial tip's own
 *  Acknowledge button, both ending buttons, and — worst — "End Actions →
 *  Journal", where two players spent their lowest-confidence minutes of a
 *  whole game believing the app had frozen.
 *
 *  So they dock: a strip of three plain buttons in the tab bar, where they
 *  cover nothing. The Map proved it, and the beginners' own praise for the
 *  Map legend and the Epilogue was that nothing floated over them.
 *
 *  Kept as a hook, returning false, rather than deleted: ToolDock and the
 *  three widgets still ask, the floating layout is one word away if it is ever
 *  wanted back, and a future screen could answer differently. */
export function useRoomForFloatingButtons(): boolean {
  return false;
}
