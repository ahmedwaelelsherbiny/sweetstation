// Connector-compatible bootstrap for the order-alert Edge Function.
// The full implementation is handler.ts; index.ts remains available for a
// normal self-contained Supabase CLI deployment. Keep HANDLER_REF pinned to a
// commit containing that exact handler when publishing a new implementation.
const HANDLER_REF = "8cd18e572e6b6a83ec3a34286993779e90fec6d9";
const SOURCE_URL = `https://api.github.com/repos/ahmedwaelelsherbiny/sweetstation/contents/supabase/functions/order-alert/handler.ts?ref=${HANDLER_REF}`;

type AlertHandler = (request: Request) => Response | Promise<Response>;
let handlerPromise: Promise<AlertHandler> | undefined;

function loadHandler() {
  if (!handlerPromise) {
    handlerPromise = (async () => {
      const response = await fetch(SOURCE_URL, {
        headers: { Accept: "application/vnd.github.raw" },
      });
      if (!response.ok) throw new Error("order alert source unavailable");
      const source = await response.text();
      const bytes = new TextEncoder().encode(source);
      let binary = "";
      for (let i = 0; i < bytes.length; i += 32768) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
      }
      // Some Supabase deployment transports cannot boot a static HTTPS import.
      // A data module keeps the pinned source immutable and works in the Edge
      // Runtime; the handler still loads its npm PDF dependencies on demand.
      const module = await import(`data:text/javascript;base64,${btoa(binary)}`);
      return module.handleRequest;
    })().catch((error) => {
      handlerPromise = undefined;
      throw error;
    });
  }
  return handlerPromise;
}

Deno.serve(async (request) => {
  try {
    return await (await loadHandler())(request);
  } catch (_) {
    return new Response("Alert delivery failed", { status: 502 });
  }
});
