import { buildApp } from "./api.js";
import { config } from "./config.js";

const { app, scheduler } = await buildApp();
await scheduler.start();

const shutdown = async () => {
  scheduler.stop();
  await app.close();
  process.exit(0);
};

process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());

await app.listen({ host: config.host, port: config.port });
