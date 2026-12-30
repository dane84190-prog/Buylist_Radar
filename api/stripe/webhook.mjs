import crypto from "node:crypto";

const TOLERANCE_SECONDS = 300;

function verifyStripeSignature(rawBuf, sigHeader, secret) {
  if (!sigHeader) return { ok: false, reason: "Missing Stripe-Signature header" };

  let timestamp = null;
  const v1Signatures = [];

  for (const part of sigHeader.split(",")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key === "t") timestamp = val;
    if (key === "v1" && val) v1Signatures.push(val.toLowerCase());
  }

  if (!timestamp || !/^\d+$/.test(timestamp) || v1Signatures.length === 0) {
    return { ok: false, reason: "Malformed Stripe-Signature header" };
  }

  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - Number(timestamp)) > TOLERANCE_SECONDS) {
    return { ok: false, reason: "Timestamp outside tolerance window" };
  }

  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.`, "utf8")
    .update(rawBuf)
    .digest("hex");
  const expectedBuf = Buffer.from(expectedHex, "utf8");

  const valid = v1Signatures.some((sig) => {
    const sigBuf = Buffer.from(sig, "utf8");
    return (
      sigBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(sigBuf, expectedBuf)
    );
  });

  return valid ? { ok: true } : { ok: false, reason: "No matching v1 signature" };
}

export async function POST(request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    console.error("[stripe-webhook] STRIPE_WEBHOOK_SECRET is not set");
    return Response.json({ error: "Webhook secret not configured" }, { status: 500 });
  }

  const rawBuf = Buffer.from(await request.arrayBuffer());
  const sigHeader = request.headers.get("stripe-signature");
  const check = verifyStripeSignature(rawBuf, sigHeader, secret);

  if (!check.ok) {
    console.warn("[stripe-webhook] Rejected:", check.reason);
    return Response.json({ error: check.reason }, { status: 400 });
  }

  let event;
  try {
    event = JSON.parse(rawBuf.toString("utf8"));
  } catch {
    return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const obj = event.data?.object ?? {};

  switch (event.type) {
    case "checkout.session.completed":
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "invoice.paid":
    case "invoice.payment_failed":
      console.log("[stripe-webhook]", {
        id: event.id,
        type: event.type,
        customer: obj.customer ?? null,
        email: obj.customer_details?.email ?? obj.customer_email ?? null,
        subscription: obj.subscription ?? (event.type.includes("subscription") ? obj.id : null),
        status: obj.status ?? obj.payment_status ?? null,
      });
      // TODO: Save/update subscription status in a hosted DB (Supabase, Neon, Turso, etc.)
      break;
    default:
      console.log("[stripe-webhook] Unhandled:", { id: event.id, type: event.type });
  }

  return Response.json({ received: true, id: event.id, type: event.type });
}

export function GET() {
  return new Response("Method Not Allowed", {
    status: 405,
    headers: { Allow: "POST" },
  });
}
