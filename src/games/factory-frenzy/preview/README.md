# Factory Frenzy R01: TV and phone prototypes

These are two standalone Vite pages. They use local fixtures, do not synchronize, and are not listed or shipped as a PartyHub game. The sample movement deck contains 20 distinct card instances (including repeated command types); nine are randomly dealt without replacement and the first five execute, following the owner's accepted card-count decision. Exact command vocabulary, weights, persistent deck/discard rules, board, sample clock and public badges are still prototype fixtures, not finalized game rules. The TV examples are independent public snapshots, not a match replay, simulation or synchronized clock.

## Try them on your LAN

1. Check out the exact head of the draft PR. From the repository root, with Node.js 24:
   ```sh
   npm ci
   npm exec -- vite --host 0.0.0.0 --port 5173 --strictPort
   ```
2. On the host, use `hostname -I` to find the LAN address reachable by the TV and phones. Put the devices on the trusted LAN. If the pages do not open, check that TCP 5173 is permitted from those devices; do not forward the port to the internet.
3. On the TV, open `http://<LAN-IP>:5173/src/games/factory-frenzy/preview/tv.html`. Use a full-screen browser and normal zoom.
4. On the phone, open `http://<LAN-IP>:5173/src/games/factory-frenzy/preview/phone.html` in portrait.
5. Press Ctrl+C on the host when finished. No Docker build, room, account, or external runtime service is needed.

## Physical acceptance

- **TV:** From the sofa, match the six numbered robots on the board to the manifest. Identify their white front arrows, especially robot 04 (Pip) facing south in the crowded center. Match Pip’s “Next 2” badge to checkpoint 2. Identify the walls, belts, turntables and pits. Check the sample planning time and locked count. Select **Show execution**, then **Next example** to inspect four independent outcomes: Pip reaching checkpoint 2, Rivet on an eastward belt, Bolt blocked by Weld, and Crank at recovery. Check that the active/affected robots, current step, event and consequence are immediately apparent, occupied tile cues stay visible beside the robot, and roster states change from editing/locked to active/queued/done/affected/recovering. Worn, Shield on and Anchor badges illustrate potential public conditions/equipment only; they do not define rules. No other player's unrevealed commands are shown. **Reset** brings back planning.
- **Phone:** Nine cards are dealt as one hand, with the first five numbered and programmed. Four unnumbered cards remain unplayed. Drag any card to another position, including from the bottom row into the program. The full card follows your finger as other cards shift into new positions and the dashed placeholder shows where it will be inserted. Drop outside the hand or cancel a drag to keep the last committed order. You can also tap a source and then a destination. **Undo** reverses the last move; **Reset order** restores the current deal without drawing new cards or resetting the clock.
- **Check both submission paths:** Change the order and tap **Submit program**. Then select **Try again**, change the order, and let the 60-second prototype timer run out. The waiting view must show exactly the order last dropped or tapped; an in-progress drag does not count. **Try again** deals a fresh randomized local hand. The TV does not update, and the 60 seconds is not a final game rule.
- Note your TV/browser size, viewing distance, phone/browser and what was hard to distinguish or tap in [#97](https://github.com/DenisTimofijuk/PartyHub/issues/97). The previews cannot prove gameplay timing or synchronization.
