# Split Sketch target artwork

The first pack contains **19 animals**. Use **Horse and Elephant** as the canonical visual references. See [the design and mandatory style in #60](https://github.com/DenisTimofijuk/PartyHub/issues/60). Favor similar side profiles within animal families so removing key parts leaves plausible alternatives.

## Mandatory style

- Use original outlines in one neutral dark grey (`#555555`), a consistent 4-unit stroke, and rounded caps and joins. The artwork is transparent; preview on a plain light canvas. Never use fills (even white masks), extra colors, shadows, gradients, textures, decorative backgrounds, 3D or realistic detailing.
- Keep a centered, recognizable pose, preferably in side profile. Simplify the outer contour for quick finger drawing. Include only essential interior marks, such as an eye or the elephant's ear.
- Design removable contours from the first sketch. Leave real gaps at joins instead of covering duplicate lines with fills. The remaining shapes must stay aligned and make sense when a part is removed. Never show the outline of an assigned part as a drawing guide.

## Author a target

Pair `<target-id>.svg` with `<target-id>.json`. Use the pilot's `viewBox="0 0 320 240"`. Each original SVG part is one top-level group with a stable semantic ID. Aim for 5–8 meaningful, separately drawable parts. SVG group order is back-to-front; the JSON `parts` array uses that same order. Keep target and component IDs stable as outlines evolve.

Metadata holds `id`, English `name`, Lithuanian `nameLt`, `category`, and the ordered parts. Both names are accepted automatically. Add lowercase English aliases to `acceptedAnswers` and optional Lithuanian aliases to `acceptedAnswersLt`; use only specific names and avoid overlap after case, accent and whitespace normalization. Each part holds its `id`, short `label` and `labelLt`, recognition `weight` (1–10), authoring notes in `instruction` and `instructionLt`, padded `bounds` as `[x, y, width, height]` and `anchors` as `[x, y]` join points in the same SVG coordinates. Players see only the names and labels, never the detailed drawing instructions. Anchors mark where a replacement meets a neighbor; they're not tracing points along its shape. Make the bounds large enough for a rough finger drawing without distorting its placement.

Weight the clues to identity, not the area. Keep features that give away the answer together if they would otherwise leak, like the elephant's head, trunk and ear. Preview removal of the highest-weight part and then the highest two. In the pilot references the head group goes first, then the torso. A hump, fleece or brush tail can matter more than a generic outline; compare the masked version to related animals. Body proportions and feet can still hint at the answer after one removal; weights are a starting point, not measured difficulty.

The server and preview discover pairs in this folder automatically. Keep full art and metadata here, on the server side. Do not import them into the product client, place them in a public static directory, or reveal the target via an identifying asset URL. The preview below deliberately shows the entire data set and must stay local to development.

## Preview locally

From the repository root with Node 24, run `npm ci` once, then:

```sh
npm exec -- vite --host 127.0.0.1 --port 5173 --strictPort
```

Open [the artwork preview](http://127.0.0.1:5173/src/games/split-sketch/preview/). Use **Hide top 1** and **Hide top 2**, toggle individual parts, and choose a **Drawing guide** to inspect its bounds and anchors. Stop Vite with Ctrl+C. This page is not part of the production build.
