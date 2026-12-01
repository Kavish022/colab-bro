import http from "node:http";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

const hostname = process.env.HOST ?? "0.0.0.0";
const port = Number(process.env.PORT ?? 3001);

async function bootstrapSocketServer() {
  const [
    { prisma },
    { handleInternalHttpRequest },
    { initSocketServer },
  ] = await Promise.all([
    import("./src/lib/prisma"),
    import("./src/server/realtime/internal-http"),
    import("./src/server/realtime/socket-server"),
  ]);

  const server = http.createServer((req, res) => {
    if (handleInternalHttpRequest(req, res)) return;

    const pathname = (req.url ?? "/").split("?")[0];
    if (pathname === "/" || pathname === "/api/health") {
      void prisma.$queryRaw`SELECT 1`
        .then(() => {
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json");
          res.end(
            JSON.stringify({
              ok: true,
              service: "colab-bro-socket",
              db: "connected",
            })
          );
        })
        .catch(() => {
          res.statusCode = 503;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ ok: false, db: "disconnected" }));
        });
      return;
    }

    res.statusCode = 404;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "Not found" }));
  });

  await initSocketServer(server);

  server.listen(port, hostname, () => {
    console.log(
      `> Colab Bro Socket Server listening on http://${hostname}:${port}`
    );
  });
}

bootstrapSocketServer().catch((err) => {
  console.error("[Socket Server Bootstrap Failed]", err);
  process.exit(1);
});
