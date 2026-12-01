import http from "node:http";
import dotenv from "dotenv";
import next from "next";

dotenv.config({ path: ".env.local" });
dotenv.config();

const isProd =
  process.argv.includes("--prod") || process.env.NODE_ENV === "production";
const hostname =
  process.env.HOST ?? (isProd ? "0.0.0.0" : process.env.HOSTNAME ?? "localhost");
const port = Number(process.env.PORT ?? 3000);

const app = next({ dev: !isProd, hostname, port });
const handle = app.getRequestHandler();

async function bootstrap() {
  await app.prepare();

  const [{ initSocketServer }, { handleInternalHttpRequest }] =
    await Promise.all([
      import("./src/server/realtime/socket-server"),
      import("./src/server/realtime/internal-http"),
    ]);

  const server = http.createServer((req, res) => {
    if (handleInternalHttpRequest(req, res)) return;
    void handle(req, res);
  });

  await initSocketServer(server);

  server.listen(port, hostname, () => {
    console.log(
      `> Colab Bro ready on http://${hostname}:${port} (${isProd ? "production" : "development"})`
    );
  });
}

bootstrap().catch((err) => {
  console.error("[Server Bootstrap Failed]", err);
  process.exit(1);
});
