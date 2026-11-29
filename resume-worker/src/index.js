// Resume download counter.
// GET /resume -> 302 redirect to the PDF, and (in the background) record a
// "resume-download" event in GoatCounter. Counting happens on the server, so
// browser ad blockers can't stop it.

const PDF_URL = "https://gpparinas.github.io/mywebsite/Gabriel-Philip-Parinas-CV.pdf";
const GOATCOUNTER_API = "https://gpparinas.goatcounter.com/api/v0/count";

// User-Agents we don't count (they still get redirected).
const BOT_PATTERN = /bot|crawler|spider|preview|curl|wget|python/i;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // Only /resume exists. HEAD is allowed so `curl -I` and link checkers work.
    const isGetOrHead = request.method === "GET" || request.method === "HEAD";
    if (url.pathname !== "/resume" || !isGetOrHead) {
      return new Response("Not found", { status: 404 });
    }

    const userAgent = request.headers.get("User-Agent") || "";
    const shouldCount = request.method === "GET" && !BOT_PATTERN.test(userAgent);

    if (shouldCount) {
      // waitUntil lets this keep running after the redirect is sent, so the
      // visitor never waits for GoatCounter. Errors are caught and logged only.
      ctx.waitUntil(
        recordDownload(request, env, userAgent).catch((err) =>
          console.error("GoatCounter request failed:", err)
        )
      );
    }

    // Build the redirect by hand so we can add no-store: otherwise a browser
    // could cache the 302 and skip the Worker (and the count) on repeat visits.
    return new Response(null, {
      status: 302,
      headers: { Location: PDF_URL, "Cache-Control": "no-store" },
    });
  },
};

async function recordDownload(request, env, userAgent) {
  if (!env.GOATCOUNTER_TOKEN) {
    console.error("GOATCOUNTER_TOKEN secret is not set; download not counted.");
    return;
  }

  const body = {
    no_sessions: true,
    hits: [
      {
        path: "resume-download",
        title: "Resume downloaded",
        event: true,
        ref: request.headers.get("Referer") || "",
        user_agent: userAgent,
      },
    ],
  };

  const res = await fetch(GOATCOUNTER_API, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.GOATCOUNTER_TOKEN}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    // Logged for `wrangler tail`; the visitor already has their redirect.
    console.error(`GoatCounter returned ${res.status}: ${await res.text()}`);
  }
}
