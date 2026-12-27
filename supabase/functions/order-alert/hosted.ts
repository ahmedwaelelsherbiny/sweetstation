// Connector-compatible bootstrap for the order-alert Edge Function.
// The full implementation is handler.ts; index.ts remains available for a
// normal self-contained Supabase CLI deployment. Keep HANDLER_REF pinned to a
// commit containing that exact handler when publishing a new implementation.
const HANDLER_REF = "d81a25ba339aab862865236de08d9a9807ede7da";
const SOURCE_URL = `https://api.github.com/repos/ahmedwaelelsherbiny/sweetstation/contents/supabase/functions/order-alert/handler.ts?ref=${HANDLER_REF}`;

type AlertHandler = (request: Request, supplied?: unknown) => Response | Promise<Response>;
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
      // Runtime; the bootstrap supplies npm PDF dependencies to the handler.
      const module = await import(`data:text/javascript;base64,${btoa(binary)}`);
      return module.handleRequest;
    })().catch((error) => {
      handlerPromise = undefined;
      throw error;
    });
  }
  return handlerPromise;
}

function unwrapModule(module: any) {
  let value = module;
  while (value && typeof value !== "function" && value.default) {
    value = value.default;
  }
  return value;
}

async function loadPdfDependencies() {
  // These imports must remain in the main function source so Supabase includes
  // them in its npm dependency graph. The data: handler cannot resolve them.
  const [pdf, reshape, bidi] = await Promise.all([
    import("npm:pdfkit@0.17.2"),
    import("npm:arabic-reshaper@1.1.0"),
    import("npm:bidi-js@1.0.0/dist/bidi.mjs"),
  ]);
  return {
    PDFDocument: unwrapModule(pdf),
    reshaper: unwrapModule(reshape),
    bidiFactory: unwrapModule(bidi),
  };
}

Deno.serve(async (request) => {
  try {
    return await (await loadHandler())(request, {
      loadDependencies: loadPdfDependencies,
    });
  } catch (_) {
    return new Response("Alert delivery failed", { status: 502 });
  }
});
