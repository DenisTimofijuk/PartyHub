# Game Library cover artwork

The approved Game Library (#79) presents a collection of physical board-game boxes on fixed wooden shelves, with a large selected cover on the left and a golden selection outline on the shelf. This guide governs cover artwork, not the application layout.

## Visual identity

Create original, colorful contemporary board-game packaging: playful, bold, slightly exaggerated editorial/cartoon illustration, crisp silhouettes, rich saturated colors, warm highlights, subtle painted texture and controlled contrast. The games should feel like a coordinated collection, not identical templates.

- Use a 2:3 portrait format (1024 × 1536 px) for every game cover. Compose natively for the tall, straight-on, full-bleed canvas; no perspective, box side, background outside the cover, shelf, frame, selection glow or UI.
- Center a small, rounded PartyHub wordmark near the top: cream-white “Party,” golden-yellow “Hub,” with short gold rays on both sides. Below it, set the exact game title in large, compact lettering with one recognizable illustration beneath. Leave roughly 5% around the title and main motif; background and decorative details can bleed to the cover edges. Avoid tiny text, fake ratings, player counts and other metadata; the UI supplies those.
- Bold, legible title lettering and clear focal point even at thumbnail size. Use dark outlines or contrasting backing where helpful; do not make all artwork neon.
- Distinct palette and imagery for each game. Respect the game's actual mechanics; no misleading features, copied packaging, recognizable third-party logos, or unauthorized artwork. Use original illustrations, including original picture-card motifs for Codenames.
- Use approved covers as visual references for subsequent generations. Do not copy their game-specific imagery into unrelated covers.

## Initial collection

| Game | Art direction |
| --- | --- |
| Micro Racing | Red/orange and yellow accents, blue/purple contrast; miniature toy race cars on a winding track, checkered flag, dynamic perspective within the flat illustration. |
| Codenames: Pictures | Red and blue with cream cards; stylized spy silhouettes and original illustrated clue cards, a sense of deduction and mystery. |
| Split Sketch | Purple, turquoise and yellow; a humorous animal drawing assembled from mismatched hand-drawn fragments, pencils or markers. |
| Sound Sabotage | Plum, teal and copper/gold; retro loudspeaker, anonymous masked saboteur and sound-wave motifs. |
| Clue Lantern | Rich plum, glowing brass lantern with star cutouts, and cream and lavender wax-sealed clue envelopes. |
| Music Timeline | Plum, antique gold and teal; a vinyl-record clock and chronological music cards. |

## Reusable generation brief

> Create a single original 2:3 portrait front-cover artwork at 1024 × 1536 px (width × height) for the PartyHub game “[EXACT TITLE]”. Match the approved PartyHub board-game cover collection: saturated playful editorial/cartoon illustration, bold legible title, rich colors, warm highlights, crisp shapes, subtle texture, strong focal point. Small PartyHub branding at top; prominent game title in upper third; [GAME-SPECIFIC SUBJECT AND PALETTE] below. Flat full-bleed front-face texture, square corners, straight-on composition, no external background, no 3D product mockup or visible spine, no shelf, no glow, no UI, no extraneous text. Maintain 5% safe margins for important elements. Original artwork only. Render one cover, not a collage.

Provide the approved Game Library concept for mood and a committed cover for the wordmark, visual hierarchy, and illustration finish. Compose natively for portrait; never crop, stretch, or pad a square cover or extract one from a concept mockup.

## Export and review

- Master and delivery dimensions: 1024 × 1536 px (2:3 portrait), sRGB, opaque full-bleed artwork. If using a larger 2:3 master, resize with a high-quality filter, then export optimized WebP (start around quality 85). Inspect lettering, dark gradients and texture for compression artifacts before committing. Keep original generation masters outside the deployed assets unless needed.
- Cover files live in [`public/game-covers/`](../public/game-covers/) as `<registered-game-id>.webp`. The Game Library uses these files directly. Use stable game IDs and the same image in shelf and large preview; CSS supplies depth, selection outline and surroundings.
- Compare the covers side by side at full resolution and at 120 × 180 px per cover. Verify title spelling, contrast, composition, consistent branding and correct game imagery. No placeholders in production.
- Owner approves each cover before UI02. Update this guide only when a durable design decision changes; avoid a separate guide per game.

UI01 contains design assets and documentation only. No UI, game logic, routes or runtime dependencies are changed in this stage.
