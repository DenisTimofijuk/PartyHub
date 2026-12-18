# Game Library cover artwork

The approved Game Library (#79) presents a collection of physical board-game boxes on fixed wooden shelves, with a large selected cover on the left and a golden selection outline on the shelf. This guide governs cover artwork, not the application layout.

## Visual identity

Create original, colorful contemporary board-game packaging: playful, bold, slightly exaggerated editorial/cartoon illustration, crisp silhouettes, rich saturated colors, warm highlights, subtle painted texture and controlled contrast. The games should feel like a coordinated collection, not identical templates.

- Square, front-facing, full-bleed composition; no perspective, box side, background outside the cover, shelf, frame, selection glow or UI.
- Small PartyHub wordmark near the top, dominant exact game title in the upper third, one large recognizable illustration below. Keep title and key elements inside a 5% safe area. Avoid tiny text, fake ratings, player counts and other metadata; the UI supplies those.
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

Provide an approved cover reference when possible; vary palette and illustration while retaining the visual hierarchy.

## Export and review

- Master target: 1024 × 1024 px, sRGB, opaque full-bleed artwork. Export local optimized WebP; inspect compression artifacts before committing. Keep original generation masters outside the deployed assets unless needed.
- Intended assets: `public/game-covers/<registered-game-id>.webp` (confirm Vite public asset serving when implementing UI02). Use stable game IDs and the same image in shelf and large preview; CSS supplies depth, selection outline and surroundings.
- Inspect each cover at full size and about 160 px square, then side by side. Verify title spelling, contrast, composition, consistent branding and correct game imagery. No placeholders in production.
- Owner approves each cover before UI02. Update this guide only when a durable design decision changes; avoid a separate guide per game.

UI01 contains design assets and documentation only. No UI, game logic, routes or runtime dependencies are changed in this stage.
