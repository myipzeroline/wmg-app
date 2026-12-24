import { run } from "@/server/db";
import { gatewayByToken, type Gateway } from "@/server/payments/gateways";
import { providerOf } from "@/server/payments/providers";

/**
 * Callbacks from payment gateways (addresses shown on the back office's payment-gateway page). A
 * callback is stored only when its signature is right; nothing here touches a deposit: the back
 * office's scheduler asks the gateway itself before it credits anything. Answer fast with 2xx so the
 * gateway stops retrying; 503 makes it try again later.
 */

const MAX_BODY = 64 * 1024;
const KINDS = new Set(["payin", "payout"]);

const reply = (status: number) => Response.json({ ok: status < 300 }, { status, headers: { "cache-control": "no-store" } });

export async function POST(request: Request, { params }: { params: Promise<{ provider: string; kind: string; token: string }> }) {
  const { provider: providerId, kind, token } = await params;
  const provider = providerOf(providerId);
  if (!provider || !KINDS.has(kind)) return reply(404);

  let gw: Gateway | null;
  try {
    gw = await gatewayByToken(providerId, token);
  } catch (error) {
    console.error("[payments] callback lookup failed", error instanceof Error ? error.message : error);
    return reply(503);
  }
  if (!gw) return reply(404);
  // Keys that cannot be opened (another GAME_SECRET_KEY): nothing can be verified until that is fixed.
  if (!gw.creds) return reply(503);

  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return reply(413);
  const raw = await request.text();
  if (raw.length > MAX_BODY) return reply(413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply(400);
  }

  // Signed for this exact path (scheme, host and query are not part of it).
  const path = `/api/payments/${providerId}/${kind}/${token}`;
  const requestId = request.headers.get("x-request-id")?.slice(0, 100) ?? null;
  if (!provider.verifyCallback(gw.creds, path, request.headers, body, raw)) {
    console.warn(`[payments] gateway ${gw.id}: callback with a bad or stale signature (request ${requestId ?? "-"})`);
    return reply(401);
  }
  const cb = provider.readCallback(body, request.headers);
  if (!cb) return reply(400);
  if (cb.sandbox && gw.mode === "live") {
    // Test money never reaches a live gateway's deposits; acknowledged so it is not sent again.
    console.warn(`[payments] gateway ${gw.id}: ignored a sandbox callback on a live gateway`);
    return reply(200);
  }

  // The gateway says which kind it is; the address's kind is the fallback.
  const eventKind = cb.kind === "payin" || cb.kind === "payout" ? cb.kind : kind;
  try {
    // One row per transaction and status: a repeated delivery changes nothing.
    await run(
      `INSERT INTO payment_events (gateway_id, kind, txn_id, status, merchant_ref, body, request_id, received_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE id = id`,
      gw.id,
      eventKind,
      cb.txnId,
      cb.status,
      cb.ref,
      raw,
      requestId,
      Date.now(),
    );
  } catch (error) {
    console.error("[payments] could not store a callback", error instanceof Error ? error.message : error);
    return reply(503);
  }
  return reply(200);
}
