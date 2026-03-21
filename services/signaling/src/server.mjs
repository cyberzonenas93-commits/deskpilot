import { createSignalingService } from "./index.js";

const signalingService = createSignalingService();
const port = Number(process.env.PORT || "8787");
const host = process.env.HOST || "127.0.0.1";

const started = await signalingService.start({ port, host });

console.log(`DeskPilot signaling shell listening on http://${started.host}:${started.port}`);
