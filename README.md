# Token Health

Select a Character token as GM and open Token Health. Choose **Hits** for boxes or **HP** for exact health. **Off** hides tracking and retains the saved values. AC is independent. Existing counters open in Hits mode.

## HP mode

The HP bar stays attached to the top of the token. Its edges match the token through zoom and resizing. The GM bar and buttons are 26% of a grid cell tall. The player bar is 16% tall with the same bottom edge. Both views scale with the map, including the GM text and hit targets. GM controls sit outside both ends, even on unselected tokens. The fill eases to its new width over 125 ms while the numeric readout updates in place. Regenerate the static health sprites with `node scripts/generate-health.mjs`.

Enter a maximum to start at full health (1–14,985). Use minus and plus directly in Move mode without selecting a token first. Click for one point, hold to repeat, or click the number and enter a value such as `-27`, `+12` or `45`. Enter or blur saves and Escape cancels. The menu also accepts these adjustments in Current. Players see only the proportion remaining, with green at full health, yellow above 75%, orange above 50%, red above 25% and dark red below that. Zero leaves the empty bar in place.

Switching to Hits rounds both counts up for display and increases HP per box only if needed to fit 15 boxes. Exact values survive a round trip. At 32/48 HP with 5 HP per box the GM sees 7/10 boxes. Spending one leaves 27/48. Changing HP per box manually revalues the boxes.

## Hits mode

Hit counters for character tokens in Owlbear Rodeo. The GM selects a token and uses **Current [remaining] / [maximum]** to edit its current and maximum hits. Either field can initialize a counter: entering a positive remaining count first copies it to the maximum, while entering the maximum first starts the counter full. Editing the maximum later preserves the remaining count, clamping it if necessary. Enter **0** or clear the maximum field to remove the counter. To start at zero remaining, enter **0** first and then enter a positive maximum.

The first menu row also has a right-aligned **AC** field. Enter 1–99 to show a white square with black AC text inside the token's upper-right corner, below the counter grid; enter 0 or clear the field to remove it. The badge is GM-only and can appear on tokens without hit counters. Its on-screen size and inset stay fixed through zoom and token resizing. The AC value is stored separately from the hit counter.

The GM sees boxes in fixed cells of a transparent grid just above the token. Counts of one to five use one row. Counts of 6–10 use centered rows of 3+3, 3+4, 4+4, 4+5, or 5+5. Counts of 11–15 use three centered rows, top to bottom: 3+4+4, 4+4+4, 4+4+5, 4+5+5, or 5+5+5. The bottom row stays against the token, and the third row extends the grid upward without shrinking the boxes. Spent boxes are transparent with visible outlines; remaining boxes have bright fills and dark outlines. Hits are spent from the top row, right to left, then the rows below. The C tool treats the entire grid rectangle as one click target, including empty cells and a depleted counter. At zero, all boxes remain empty and outlined; Shift-click the grid to restore a hit. The grid stays visible and clickable to the GM when its token is hidden from players.

Players see a single continuous bar at the same width and offset, with a visible height of 17 px, matching one GM box. Its fill shows the percentage of hits remaining, without counts or numbers. Both GM boxes and player bars are green above 80%, yellow above 50% through 80%, and red at 50% or below. For example, a five-counter token shows green at 5, yellow at 4–3, and red at 2–1. At zero, the player view shows the token's zero label (default `DEAD`). The display follows the token while it is dragged, stays the same on-screen size through zoom, and resizes with the token. A normal one-cell token uses a 100 px-wide display.

At Offset 0, the grid's bottom edge sits 5 px above the token. New counters show Offset 0, and existing counters keep their saved Offset values; the grid and player bar both render 5 px higher than before. The compact bottom menu row shows Offset [value], then HP / Box [value] and current/total, with a 14 px gap before HP / Box. Offset moves the grid up (negative) or down (positive) by a fixed screen-pixel distance. HP / Box accepts 1–999 and defaults to 5 for new counters. Existing counters keep their saved value; older counters without the field continue to use 1. It multiplies the remaining and maximum box counts for the displayed current and total HP. The number of boxes changed by a click stays one. These settings belong to each token and remain when its hit count changes.

The Token Health toolbar button and **C** shortcut appear for the GM only while the scene contains a Character using Hits. The GM presses **C** to activate the Token Health tool on the right toolbar. Click the grid to spend one hit, or Shift-click to restore one. Press **W** to return to Owlbear's Move tool. The count stays between zero and its configured maximum. Players cannot edit hits through the extension.

## Development

```sh
npm install
npm test
npm run test:ui
npm run dev
```

Load `http://localhost:11209/manifest.json` as a custom extension in Owlbear Rodeo. Run `npm run build` for a static `dist/` directory.

## Testing the extension

Use Node with TypeScript support and an installed Google Chrome. `npm test` checks arithmetic and layout. `npm run test:ui` builds the extension, opens the production frames in headless Chrome and simulates Owlbear messages. It checks clicks and typed edits against saved metadata, the menu, the attached GM label and both clients’ fill values. It exercises movement, a stale label after dragging, omitted change notifications and duplicate writes.

### Live Owlbear checks

Use disposable tokens and separate GM and player clients on the same build. The simulated host cannot establish how Owlbear actually draws or moves attachments.

- **Edit.** Set 86 / 100. Click the bar, type `-42` and press Enter. Confirm 44 / 100 in the bar and menu, a 44% player fill without numbers, and the same value after reopening. Repeat with click-away, Escape, quick clicks and hold. Check that a second token stays unchanged.
- **Move.** Start at 20 HP, enter 49, click minus twice, drag, click plus and drag again. Expect 47 through the first move and 48 through the second. Drag from each client while the other camera stays still. Observe both screens during movement, through a pause and after release. The track and fill should travel with the token, with no snap or second copy. Repeat immediately after editing.
- **Scale.** Zoom out and in, pan and resize separately. Check the whole transition. The bar matches token width. Heights follow grid size, 26% for GM and 16% for player. Check 0 / 100, 10 / 100 and 100 / 100 for clipping, flash, wraps and padding. Check the outside buttons in Move mode.
- **Switch.** Try HP, Hits and Off, hiding and showing a token and changing selection. Confirm the last Hits token controls the GM toolbar shortcut. Check zero, legacy counters, HP per box, conversion rounding, the AC badge and player visibility.
