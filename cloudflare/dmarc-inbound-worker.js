// Cloudflare Email Worker: hands emailed DMARC reports to MailGuard (POST /api/inbound/dmarc).
//
// Setup (Cloudflare dashboard, see docs in the repo's history / Week 4 steps):
//   1. Workers & Pages -> Create -> Worker, paste this file, Deploy.
//   2. Worker -> Settings -> Variables and Secrets:
//        INBOUND_URL   = https://mailguardpro.site/api/inbound/dmarc   (plain variable)
//        INBOUND_TOKEN = the same secret as Render's INBOUND_TOKEN      (type: Secret)
//   3. Email Routing -> Routing rules -> Catch-all -> Send to a Worker -> this worker.
// Explicit addresses (security@, dmarc@) keep their own rules; only unmatched addresses reach this.

const MAX_BYTES = 1024 * 1024; // the API's request limit; reports are small and usually compressed

export default {
  async email(message, env) {
    if (message.rawSize > MAX_BYTES) {
      message.setReject("Message too large for a DMARC aggregate report");
      return;
    }
    const raw = await new Response(message.raw).arrayBuffer();
    let res;
    try {
      res = await fetch(env.INBOUND_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.INBOUND_TOKEN}`,
          "X-Recipient": message.to,
          "Content-Type": "message/rfc822",
        },
        body: raw,
      });
    } catch {
      res = null;
    }
    // MailGuard answers 200 for everything it took or dropped. Anything else (down, misconfigured)
    // is thrown, so the failure shows in the Worker's logs and the email isn't accepted silently.
    if (!res || !res.ok) {
      throw new Error(`MailGuard inbound failed: ${res ? res.status : "network error"}`);
    }
  },
};
