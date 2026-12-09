# Mockup canvas

The PocketClerk mockups are a Figma-style canvas of screen frames ("PocketClerk: every screen", a Design artifact). Colin's rule (2026-12-09): it is always current, so it is regenerated in the same change as any UI change.

## How it stays true

Nothing is drawn by hand. `pnpm mockups` drives the real app (one whole shift, every admin page, every install state), serializes each rendered page to static markup with its computed styles written inline (`scripts/mockups/serialize.js`), and writes a canvas folder. Each frame is pixel-faithful and every element stays editable in the canvas.

```bash
pnpm db:up && pnpm db:migrate && pnpm seed && pnpm admin:add "Test Admin" admin@example.edu
pnpm dev                               # in another terminal
OUT=.mockups pnpm mockups              # writes .mockups/project/canvas.json + one .dc.html per frame
```

`SESSION_SECRET` and `DATABASE_URL` must be set (as for `pnpm test:e2e`). Set `CHROME_PATH` to use a specific Chromium. Publish the folder to the artifact with the Artifact tool (`publish_files`, patch mode, `remove` for deleted frames).

## Adding or changing a screen

1. Add a `snap(...)` call in `scripts/mockups/capture.ts` at the point in the flow where the screen shows. Group name = the row of frames it sits in.
2. Run `pnpm mockups`, publish, and check the new frame next to the live page.
3. Frames use fake seed data only (see CLAUDE.md, Privacy).

## Known limits

- Pseudo-elements are kept (`::before`, `::after`, counters); `:hover` and `:focus` states are not captured.
- Native checkbox ticks are not drawn. Open `<details>` content is shown only where the live page had it open.
- Images become gray picture slots; the app has none today (icons and the logo are inline SVG).
