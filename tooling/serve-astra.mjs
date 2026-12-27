import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { createJiti } from "jiti";
import { buildAstra } from "./build-astra.mjs";

const { interpret } = await createJiti(import.meta.url).import("../examples/astra/interpret.ts");
export async function serveAstra({ port = 4178, key = process.env.OPENAI_API_KEY, request, output = ".tmp-tourkit-astra" } = {}) {
  const html = await buildAstra(output, !!key);
  let busy = false;
  const server = createServer(async (req, res) => {
    const host = "127.0.0.1:" + server.address().port;
    const reply = (code, data) => {
      res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify(data));
    };
    if (req.headers.host !== host) return reply(403, {});
    if (req.method === "GET" && ["/", "/index.html"].includes(req.url)) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store",
        "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer" });
      return res.end(html);
    }
    if (req.method !== "POST" || req.url !== "/lesson" || !key) return reply(404, {});
    if (req.headers.origin !== "http://" + host || req.headers["content-type"] !== "application/json") return reply(403, {});
    if (busy) return reply(429, {error: "A lesson is already being generated. Try again shortly."});
    busy = true;
    try {
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 8_000_000) return reply(413, {error: "Recording too large. Try a shorter take."});
        chunks.push(chunk);
      }
      const rule = await interpret(JSON.parse(Buffer.concat(chunks).toString("utf8")), key, request);
      reply(200, { rule });
    } catch (error) {
      // Never echo request bodies, validation payloads or upstream diagnostics.
      const message = error.name === "Error" ? error.message : "Check the recording and try again. Use a short, clear explanation.";
      reply(422, {error: message});
    } finally { busy = false; }
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));
  return server;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const server = await serveAstra({ port: Number(process.env.PORT ?? 4178) });
  console.log(`Tourkit at http://127.0.0.1:${server.address().port}/ · ${process.env.OPENAI_API_KEY ? "Astra key configured" : "Sample + manual exchange"}`);
}
