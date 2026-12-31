import type { NextConfig } from "next";
import { GAME_IMAGE_HOSTS } from "./src/lib/game-images";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // The database driver and image library run on the server only.
  serverExternalPackages: ["mysql2", "sharp"],
  images: {
    // Pictures staff upload in the back office live on the image CDN (see src/lib/media-ref.ts); game
    // pictures come from the providers' own servers (src/lib/game-images.ts), resized here to the tile.
    remotePatterns: [new URL("https://res.cloudinary.com/**"), ...GAME_IMAGE_HOSTS.map((hostname) => ({ protocol: "https" as const, hostname }))],
    // Each resized copy of the site's own pictures is kept a week instead of 4 hours, so the server
    // resizes them (CPU) far less often. Pictures that change get a new name or live on the CDN.
    minimumCacheTTL: 604_800,
  },
  // Pictures that ship with the site (bank and gateway logos, game covers, brand files, the slides' emoji, each theme's icons and
  // art): Next sends them with max-age=0, so every visit asked the server for each again. Browsers now keep them a day and
  // refresh them quietly for a week after. A picture that changes needs a new address (theme-art does this by itself).
  async headers() {
    const keep = [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }];
    return [
      ...["banks", "brand", "emoji", "games", "gateways", "theme-art"].map((dir) => ({ source: `/${dir}/:path*`, headers: keep })),
      // Old iPhones' colours (lib/legacy-colors): the page waits for it, so it is kept too; its address carries a version.
      { source: "/legacy-colors.js", headers: keep },
      // The service worker (phone notifications) is checked for a new version on every visit.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    ];
  },
  experimental: {
    // Transfer slips are photos: up to 8 MB before the server shrinks them.
    serverActions: { bodySizeLimit: "10mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
