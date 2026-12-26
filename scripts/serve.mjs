import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";

const projectRoot = path.resolve(import.meta.dirname, "..");
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 4173);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error("[serve][FAIL] PORT 必须是 1～65535 之间的整数");
  process.exit(1);
}

const mimeTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".md", "text/markdown; charset=utf-8"],
  [".svg", "image/svg+xml"]
]);

const server = http.createServer(async (request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" }).end("Method Not Allowed");
    return;
  }

  try {
    const requestUrl = new URL(request.url, `http://${host}:${port}`);
    const pathname = decodeURIComponent(requestUrl.pathname);
    const relativePath = pathname === "/" ? "app.html" : pathname.replace(/^\/+/, "");
    const absolutePath = path.resolve(projectRoot, relativePath);
    if (!absolutePath.startsWith(`${projectRoot}${path.sep}`)) {
      response.writeHead(403).end("Forbidden");
      return;
    }

    const body = await fs.readFile(absolutePath);
    response.writeHead(200, {
      "Content-Type": mimeTypes.get(path.extname(absolutePath)) ?? "application/octet-stream",
      "Cache-Control": "no-store"
    });
    response.end(request.method === "HEAD" ? undefined : body);
  } catch {
    response.writeHead(404).end("Not Found");
  }
});

server.once("error", (error) => {
  console.error(`[serve][FAIL] ${error.message}`);
  process.exit(1);
});

server.listen(port, host, () => {
  console.log(`[serve] 已启动：http://${host}:${port}/app.html`);
  console.log("[serve] 停止：回到当前终端按 Ctrl+C");
});

function stop() {
  server.close(() => {
    console.log("[serve] 已停止，端口已释放");
    process.exit(0);
  });
}

process.once("SIGINT", stop);
process.once("SIGTERM", stop);
