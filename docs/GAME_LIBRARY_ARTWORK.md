# Game Library cover artwork

The approved Game Library (#79) presents a collection of physical board-game boxes on fixed wooden shelves, with a large selected cover on the left and a golden selection outline on the shelf. This guide governs cover artwork, not the application layout.

## Visual identity

Create original, colorful contemporary board-game packaging: playful, bold, slightly exaggerated editorial/cartoon illustration, crisp silhouettes, rich saturated colors, warm highlights, subtle painted texture and controlled contrast. The games should feel like a coordinated collection, not identical templates.

- Square, front-facing, full-bleed composition; no perspective, box side, background outside the cover, shelf, frame, selection glow or UI.
- Center a small, rounded PartyHub wordmark near the top: cream-white “Party,” golden-yellow “Hub,” with short gold rays on both sides. Below it, set the exact game title in large, compact lettering with one recognizable illustration beneath. Leave roughly 5% around the title and main motif; background and decorative details can bleed to the square edges. Avoid tiny text, fake ratings, player counts and other metadata; the UI supplies those.
- Bold, legible title lettering and clear focal point even at thumbnail size. Use dark outlines or contrasting backing where helpful; do not make all artwork neon.
- Distinct palette and imagery for each game. Respect the game's actual mechanics; no misleading features, copied packaging, recognizable third-party logos, or unauthorized artwork. Use original illustrations, including original picture-card motifs for Codenames.
- Use approved covers as visual references for subsequent generations. Do not copy their game-specific imagery into unrelated covers.

## Initial collection

| Game | Art direction |
| --- | --- |
| Micro Racing | Red/orange and yellow accents, blue/purple contrast; miniature toy race cars on a winding track, checkered flag, dynamic perspective within the flat illustration. |
| Codenames: Pictures | Red and blue with cream cards; stylized spy silhouettes and original illustrated clue cards, a sense of deduction and mystery. |
| Split Sketch | Purple, turquoise and yellow; a humorous animal drawing assembled from mismatched hand-drawn fragments, pencils or markers. |

## Reusable generation brief

> Create a single original square 1024 × 1024 front-cover artwork for the PartyHub game “[EXACT TITLE]”. Match the approved PartyHub board-game cover collection: saturated playful editorial/cartoon illustration, bold legible title, rich colors, warm highlights, crisp shapes, subtle texture, strong focal point. Small PartyHub branding at top; prominent game title in upper third; [GAME-SPECIFIC SUBJECT AND PALETTE] below. Flat full-bleed front-face texture, square corners, straight-on composition, no external background, no 3D product mockup or visible spine, no shelf, no glow, no UI, no extraneous text. Maintain 5% safe margins for important elements. Original artwork only. Render one cover, not a collage.

Provide the approved Game Library concept for mood and a committed cover for the wordmark, visual hierarchy, and illustration finish. Generate a new composition; never crop a concept mockup to make a cover.

## Export and review

- Master target: 1024 × 1024 px, sRGB, opaque full-bleed artwork. Resize a larger square master with a high-quality filter, then export optimized WebP (start around quality 85). Inspect lettering, dark gradients and texture for compression artifacts before committing. Keep original generation masters outside the deployed assets unless needed.
- Cover files live in [`public/game-covers/`](../public/game-covers/) as `<registered-game-id>.webp`. The assets are not wired into the UI in this stage. Use stable game IDs and the same image in shelf and large preview; CSS supplies depth, selection outline and surroundings.
- Inspect each cover at full size and about 160 px square, then side by side. Verify title spelling, contrast, composition, consistent branding and correct game imagery. No placeholders in production.
- Owner approves each cover before UI02. Update this guide only when a durable design decision changes; avoid a separate guide per game.

UI01 contains design assets and documentation only. No UI, game logic, routes or runtime dependencies are changed in this stage.
