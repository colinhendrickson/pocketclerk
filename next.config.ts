import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets the demo e2e server use a separate build folder; concurrent dev servers
  // sharing .next corrupt each other.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // Speed rule (docs/SPEED.md): a screen visited in the last minute reopens from
  // the browser's router cache, so a repeat tap on a tab or a Back needs no
  // server trip. Any server action that calls revalidatePath or sets a cookie
  // clears this cache, so a write is never hidden behind stale screens.
  experimental: {
    staleTimes: { dynamic: 60, static: 180 },
  },
};

export default nextConfig;
