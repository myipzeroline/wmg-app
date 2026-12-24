// PM2: the member site as two processes on one server (cluster mode: both answer on port 4200), running
// `next start` from this checkout. After `npm run build`:
//   pm2 delete wmg-app; pm2 start ecosystem.config.cjs; pm2 save
// WinMega keeps its own names and ports (wmg-app 4200, wmg-console 5300) so it can share a host with genz
// (genz-app 3200, genz-console 5200), vittc (vittc-app 3100, vittc-console 5100) and PussyMobi (pussymobi 3000,
// pussymobi-admin 5001): never delete or restart the other sites' processes from here.
// The web server in front sends the member site's domain to 127.0.0.1:4200, including /api/amb (AMB's
// callbacks: pass the client address on, X-Real-IP with TRUST_PROXY=1, if AMB_CALLBACK_IPS is used).
// More processes use more CPU cores; set `instances` to the core count left after the back office's two.
// Each process keeps its own few-second caches (src/server/memo.ts); money rate limits live in the database.
// Variables from .env.production.local in this folder are loaded by Next.js at start.
module.exports = {
  apps: [
    {
      name: "wmg-app",
      cwd: __dirname,
      script: "node_modules/next/dist/bin/next",
      args: "start -p 4200",
      instances: 2,
      exec_mode: "cluster",
      max_memory_restart: "1G",
      env: { NODE_ENV: "production" },
    },
  ],
};
