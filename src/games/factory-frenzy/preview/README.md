# Factory Frenzy R01: TV and phone prototypes

These are two standalone Vite pages. They use local fixtures, do not synchronize, and are not listed or shipped as a PartyHub game. Command names, the five-step plan and the board are test samples, not accepted rules.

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

- **TV:** From the sofa, match the six numbered robots on the board to the manifest. Identify their white front arrows, especially robot 04 (Pip) facing south in the crowded center. Match Pip’s “Next 2” badge to checkpoint 2. Identify the walls, belts, turntables and pits. Select **Show execution** and check whether the active robot and single public action are immediately apparent without disclosing any plan. **Reset** brings back planning.
- **Phone:** Add five commands, tap step 3 and replace it by tapping another command. Move it earlier and later, remove it and undo, then clear and undo. Confirm all five steps; the waiting view locks the plan. **Reset preview** starts with a blank plan. Try without zooming, dragging, or scrolling for the controls.
- Note your TV/browser size, viewing distance, phone/browser and what was hard to distinguish or tap in [#97](https://github.com/DenisTimofijuk/PartyHub/issues/97). The previews cannot prove gameplay timing or synchronization.
