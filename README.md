# Kosh UI कोश

**Interfaces in motion.**

Kosh UI brings data visualizations, motion and interactive 3D components to React through one shadcn registry. The name is कोश (kosh), Hindi for "treasury" or "lexicon".

This repository holds all of Kosh UI under the MIT licence: the motion core, the stage core and thirty-three components. They install into your project as source files you own, through a [shadcn-compatible registry](https://ui.shadcn.com/docs/registry). It is listed in the [shadcn registry directory](https://ui.shadcn.com/docs/directory?q=kosh), so `npx shadcn@latest add @kosh/<name>` works with no registry setup. Live demos and docs for every component are at **https://koshui.dev**.

## What is here

| Item          | What it does                                                                                                      | Docs                                                                 |
| ------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `motion-core` | Tokens, `KoshProvider`, `useMotionLevel`, `useSpringValue`, `useEntrance`, `MotionSwitch` and the CSS motion rules | [/docs/motion](https://koshui.dev/docs/motion)            |
| `stage-core` | The WebGL 2 stage the four 3D scenes share. It loads a scene once it is visible and stops drawing when it is still | |
| Flow Number   | Only the digits that changed roll. They flash the signal colour when the number rose, a muted colour when it fell | [/components/flow-number](https://koshui.dev/components/flow-number) |
| Delta Chip    | A chip for a signed change. When the direction reverses, the arrow turns over and the background cross-fades      | [/components/delta-chip](https://koshui.dev/components/delta-chip)   |
| Fill Ring     | Progress toward a goal. The arc fills with an overshoot and bursts once at the goal                                | [/components/fill-ring](https://koshui.dev/components/fill-ring)     |
| Live Spark    | A sparkline for a value that keeps arriving. A new point slides in and the line moves along                        | [/components/live-spark](https://koshui.dev/components/live-spark)   |
| Rank List | A leaderboard. Rows slide to their new ranks, the numbers roll, and the row that climbed is marked | [/components/rank-list](https://koshui.dev/components/rank-list) |
| Gauge | A value inside a range. A needle springs to it and the ticks light up as it passes them | [/components/gauge](https://koshui.dev/components/gauge) |
| Split Bar | Parts of a whole in one bar. Every boundary moves on one spring, so the parts always fill it | [/components/split-bar](https://koshui.dev/components/split-bar) |
| Unit Chart | A count drawn one dot per unit. New units pop in, removed ones fade | [/components/unit-chart](https://koshui.dev/components/unit-chart) |
| Kinetic Headline | A headline whose words are data. Only the words that changed move | [/components/kinetic-headline](https://koshui.dev/components/kinetic-headline) |
| Glow Backdrop | Light that follows a value and pulses on update. WebGL only at full motion, only once visible | [/components/glow-backdrop](https://koshui.dev/components/glow-backdrop) |
| Shutter Reveal | Reveal the next image through a wave of sliding strips. | [Demo](https://koshui.dev/components/shutter-reveal) |
| Magnetic Dock | A launcher that lifts nearby icons as you move across it. | [Demo](https://koshui.dev/components/magnetic-dock) |
| Split Flap | Flip only the letters that change on a mechanical departure board. | [Demo](https://koshui.dev/components/split-flap) |
| Orbit Gallery | A perspective carousel with keyboard and swipe navigation | [Demo](https://koshui.dev/components/orbit-gallery) |
| Prism Tide | An interactive WebGL background with a CSS fallback | [Demo](https://koshui.dev/components/prism-tide) |
| Signal Globe | A 3D sphere connecting locations by latitude and longitude | [Demo](https://koshui.dev/components/signal-globe) |
| Kinetic Sculpture | A draggable WebGL sculpture with three finishes and a static fallback | [Demo](https://koshui.dev/components/kinetic-sculpture) |
| Holo Card | A foil pass with 3D tilt and a keyboard-accessible flip | [Demo](https://koshui.dev/components/holo-card) |
| Project Marquee | A drifting strip that never jumps on update, always pauses, and is a still row at reduced motion | [/components/project-marquee](https://koshui.dev/components/project-marquee) |
| Bullet Chart | Compare a value with its target on a shared scale | [/components/bullet-chart](https://koshui.dev/components/bullet-chart) |
| Range Band | Locate a reading relative to a preferred interval | [/components/range-band](https://koshui.dev/components/range-band) |
| Milestone Rail | Check individual milestones and read their completion count | [/components/milestone-rail](https://koshui.dev/components/milestone-rail) |
| Histogram | Select an interval to inspect its frequency | [/components/histogram](https://koshui.dev/components/histogram) |
| Dumbbell Plot | Compare paired readings on a shared scale | [/components/dumbbell-plot](https://koshui.dev/components/dumbbell-plot) |
| Waterfall Chart | Inspect signed changes to a running balance | [/components/waterfall-chart](https://koshui.dev/components/waterfall-chart) |
| Data Terrain | A table of numbers as a landscape. New data reshapes the ground from where it stands | [/components/data-terrain](https://koshui.dev/components/data-terrain) |
| Liquid Orb | A glass orb that fills to your value. Small steps ripple and big ones slosh | [/components/liquid-orb](https://koshui.dev/components/liquid-orb) |
| Award Medal | An achievement struck in metal and enamel, with an engraved back you can turn to | [/components/award-medal](https://koshui.dev/components/award-medal) |
| Foil Balloons | A number or short word in foil balloons. The characters that changed float away and new ones inflate | [/components/foil-balloons](https://koshui.dev/components/foil-balloons) |
| Streak Heatmap | A calendar of days. The newest logged day pops into place and the running count rolls up | [/components/streak-heatmap](https://koshui.dev/components/streak-heatmap) |
| Morph Bars | A bar chart that grows each bar from its old height to the new one, and re-sorts with a spring | [/components/morph-bars](https://koshui.dev/components/morph-bars) |
| Activity Feed | A list of events. New items slide in at the top, the rest make room, and old items leave quietly | [/components/activity-feed](https://koshui.dev/components/activity-feed) |
| Story Card | A sequence of cards, one insight per frame, with a pause control and keyboard paging | [/components/story-card](https://koshui.dev/components/story-card) |

Every component needs `motion-core`. Delta Chip, Fill Ring, Rank List, Gauge, Split Bar, Unit Chart, Liquid Orb, Streak Heatmap and Story Card also use Flow Number. Data Terrain, Liquid Orb, Award Medal and Foil Balloons also use `stage-core`. Installing a component brings what it needs.

Streak Heatmap, Morph Bars, Activity Feed and Story Card were sold as Kosh UI Pro until 26 December 2026. They are part of this repository now, under the same licence.

## Creative components

### Galleries, backgrounds and locations

Install one component by name or add all three together in a shadcn project.

```sh
npx shadcn@latest add @kosh/orbit-gallery @kosh/prism-tide @kosh/signal-globe
```

- Use **Shutter Reveal** to swap two landscape images by changing the source URL.
- Use **Magnetic Dock** for a small group of icon buttons. Supply a label, stable ID and an icon for each.
- Use **Split Flap** with fixed cells and end alignment to keep a counter steady as digits change.
- Use **Orbit Gallery** for a collection of prints or covers. Provide a stable ID, a title and a noninteractive React node for each slide.
- Use **Prism Tide** behind foreground content. The shader is optional and rests between pointer or palette changes.
- Use **Signal Globe** for offices or service regions. Supply decimal coordinates and a display name for each location. The globe requires no external map tiles.

### Hero sculpture and interactive pass

Install either component individually or add both together.

```sh
npx shadcn@latest add @kosh/kinetic-sculpture @kosh/holo-card
```

```tsx
import { KineticSculpture } from "@/kosh/kinetic-sculpture/kinetic-sculpture";
import { HoloCard } from "@/kosh/holo-card/holo-card";

export function Studio() {
  return (
    <div style={{ maxWidth: 480 }}>
      <KineticSculpture />
      <HoloCard
        data={{
          title: "Orbit",
          label: "Festival pass",
          serial: "ORB / 0042",
          subtitle: "All access",
          detail: "Doors open at 6 PM. Enter on the east side.",
        }}
      />
    </div>
  );
}
```

Both work without external models, fonts or image hosting. Kinetic Sculpture draws on demand using WebGL 2 and includes a static SVG for reduced motion and devices without WebGL. Holo Card uses CSS perspective and flips with a click, tap, Enter or Space. Set `motion="none"` for instant changes.

## 3D scenes that draw your data

Install one by name or add all four together.

```sh
npx shadcn@latest add @kosh/data-terrain @kosh/liquid-orb @kosh/award-medal @kosh/foil-balloons
```

```tsx
import { LiquidOrb } from "@/kosh/liquid-orb/liquid-orb";
import { FoilBalloons } from "@/kosh/foil-balloons/foil-balloons";

export function Today({ ml, followers }: { ml: number; followers: number }) {
  return (
    <>
      <LiquidOrb
        data={{ value: ml, max: 2000 }}
        label="Water today"
        suffix=" ml"
        liquid="cobalt"
      />
      <FoilBalloons data={followers} foil="gold" />
    </>
  );
}
```

- Use **Data Terrain** for the shape of a table, such as visits by day and hour. Turn on `showTable` to print every value too.
- Use **Liquid Orb** for one value against a maximum. Keep to one or two on a page, because each is its own WebGL context.
- Use **Award Medal** for an achievement. Set `earned` to true and the blank is struck in front of the person who earned it.
- Use **Foil Balloons** for a milestone. Seven characters or fewer look best.

They are plain WebGL 2 with no 3D library, and they stop drawing once they come to rest. Reduced motion, `none` and devices without WebGL 2 get a drawn version that follows the same data.

## Five rules

1. Motion has a meaning, or it is cut. Every animation encodes a change in the data, or in what the reader is looking at: pointing at a data point brings it forward. No hover effects for their own sake.
2. Animate from the old value, never from zero.
3. Entrances can be theatrical. Updates are quick and interruptible.
4. One insight, one frame.
5. The calm version is still beautiful.

## The motion switch

Every component takes `motion="auto | full | reduced | none"`. It can be set in three places: the component's prop, an app-wide `<KoshProvider motion>`, and the operating system's reduced-motion setting. **The calmest one wins**, so no prop can override a visitor's request for reduced motion.

| Level     | What you get                                                      |
| --------- | ----------------------------------------------------------------- |
| `full`    | Every pop, roll and spring                                        |
| `reduced` | Nothing moves. Opacity and colour changes only                    |
| `none`    | The final state at once. The animation engine is never downloaded |
| `auto`    | Follows the operating system                                      |

Every component shares one API shape: `data`, `motion`, `tone`, `onSettle`, `className`. The exceptions are Data Terrain, Liquid Orb, Award Medal and Foil Balloons, which take no `tone`.

## Install into a Next.js app

You need React 19.2 or newer. The core adds the npm package `motion`. With shadcn 4.24.1, `@kosh/fill-ring` installs with no registry entry and brings `motion-core` and Flow Number with it. With shadcn 4.23.0 and the registry entry shown below, the install was tested in a fresh `create-next-app` project: the files land under `src/kosh/` and the app typechecks. A production build of a fresh app was verified on 2026-12-26 with Next.js 16.5.3, React 19.3.1 and shadcn 4.24.1, with Flow Number, Holo Card, Kinetic Sculpture and the four 3D scenes on one page. The commands below are for PowerShell.

Skip this step in an existing app that already has a `components.json`:

```powershell
npx create-next-app@latest kosh-consumer --ts --tailwind --app --src-dir --use-pnpm --import-alias "@/*" --yes
```

```powershell
Set-Location kosh-consumer
```

```powershell
npx shadcn@latest init -d
```

Then add the components you want. Each one brings `motion-core`, and Flow Number and `stage-core` where it uses them:

```powershell
npx shadcn@latest add @kosh/flow-number
```

```powershell
npx shadcn@latest add @kosh/fill-ring
```

Every other component installs the same way, by the name in its docs URL (`@kosh/delta-chip`, `@kosh/live-spark` and so on).

Kosh UI is listed in the [shadcn registry directory](https://ui.shadcn.com/docs/directory?q=kosh), so the CLI knows the `@kosh` namespace without a registry entry. If your CLI does not know it, or you want to install by URL, merge this entry into the app's `components.json` first:

```json
{
  "registries": { "@kosh": "https://koshui.dev/r/{name}.json" }
}
```

Import the shared styles once, after Tailwind, in `src/app/globals.css`. Each component imports its own stylesheet. Import `motion-switch.css` only if you render `MotionSwitch`.

```css
@import "tailwindcss";
@import "../kosh/motion/tokens.css";
@import "../kosh/motion/motion.css";
@import "../kosh/motion/motion-switch.css";
```

Render `<MotionScript />` in `<head>`, which sets the motion level before first paint, and wrap the app in `<KoshProvider>`:

```tsx
// src/app/layout.tsx
import "./globals.css";
import type { ReactNode } from "react";
import { KoshProvider, MotionScript } from "@/kosh/motion";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <MotionScript />
      </head>
      <body>
        <KoshProvider motion="auto">{children}</KoshProvider>
      </body>
    </html>
  );
}
```

Your app owns font loading. Then pass the current value through `data` and let the component animate from the previous one:

```tsx
"use client";

import { useState } from "react";
import { FlowNumber } from "@/kosh/flow-number/flow-number";

export default function SessionCount() {
  const [sessions, setSessions] = useState(128);

  return (
    <div>
      <FlowNumber data={sessions} />
      <button type="button" onClick={() => setSessions((n) => n + 1)}>
        Log a session
      </button>
    </div>
  );
}
```

## Layout

```
registry.json                  registry manifest: motion-core, stage-core and the thirty-three components
src/kosh/motion/               motion core: tokens, provider, hooks, switch, CSS rules
src/kosh/stage/                stage core: the WebGL 2 stage and hook the four 3D scenes share
src/kosh/<name>/<name>.tsx|css one folder per component
```

`registry.json` points straight at the files in `src/kosh/`, so what you read here is what the registry ships. Building this repository produces the same JSON files the site serves.

## Work on it

You need Node.js 20.18.1 or newer (the shadcn CLI's minimum) and pnpm.

```powershell
pnpm install
```

```powershell
pnpm typecheck
```

```powershell
pnpm registry:build
```

`pnpm registry:build` runs `shadcn build` and writes one self-contained JSON file per item to `public/r/`. Serve that folder from your own host if you would rather not install from koshui.dev, and point an `@kosh` entry in your `components.json` at it. Your own entry takes precedence over the directory's.

## Licence

[MIT](LICENSE). It covers everything in this repository.
