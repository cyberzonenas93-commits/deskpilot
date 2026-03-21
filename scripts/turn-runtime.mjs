import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templatePath = path.join(rootDir, "infra", "turn", "turnserver.conf.template");

export function resolveTurnRuntimeConfig(env = process.env) {
  return {
    port: readString(env, "DESKPILOT_TURN_PORT", "3478"),
    listenIp: readString(env, "DESKPILOT_TURN_LISTEN_IP", "127.0.0.1"),
    relayIp: readString(env, "DESKPILOT_TURN_RELAY_IP", readString(env, "DESKPILOT_TURN_LISTEN_IP", "127.0.0.1")),
    realm: readString(env, "DESKPILOT_TURN_REALM", "deskpilot.local"),
    username: readString(env, "DESKPILOT_TURN_USERNAME", "deskpilot"),
    credential: readString(env, "DESKPILOT_TURN_CREDENTIAL", "deskpilot-secret"),
    minPort: readString(env, "DESKPILOT_TURN_MIN_PORT", "49160"),
    maxPort: readString(env, "DESKPILOT_TURN_MAX_PORT", "49200"),
    externalIp: readString(env, "DESKPILOT_TURN_EXTERNAL_IP", ""),
    turnUrls: readString(
      env,
      "DESKPILOT_TURN_URLS",
      `turn:127.0.0.1:${readString(env, "DESKPILOT_TURN_PORT", "3478")}?transport=udp,turn:127.0.0.1:${readString(env, "DESKPILOT_TURN_PORT", "3478")}?transport=tcp`
    ),
    stunUrls: readString(env, "DESKPILOT_STUN_URLS", "stun:stun.l.google.com:19302")
  };
}

export function renderTurnConfig(config = resolveTurnRuntimeConfig()) {
  const template = fs.readFileSync(templatePath, "utf8");
  return template.replace(/\{\{([A-Z0-9_]+)\}\}/g, (_, key) => {
    switch (key) {
      case "TURN_PORT":
        return config.port;
      case "TURN_LISTEN_IP":
        return config.listenIp;
      case "TURN_RELAY_IP":
        return config.relayIp;
      case "TURN_REALM":
        return config.realm;
      case "TURN_USERNAME":
        return config.username;
      case "TURN_CREDENTIAL":
        return config.credential;
      case "TURN_MIN_PORT":
        return config.minPort;
      case "TURN_MAX_PORT":
        return config.maxPort;
      case "EXTERNAL_IP_LINE":
        return config.externalIp
          ? `external-ip=${config.externalIp}`
          : "# external-ip is optional when the TURN host has a public interface";
      default:
        return "";
    }
  });
}

export function findTurnserverBinary() {
  const candidates = [
    process.env.DESKPILOT_TURNSERVER_BIN,
    "/opt/homebrew/opt/coturn/bin/turnserver",
    "/usr/local/opt/coturn/bin/turnserver",
    "turnserver"
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (candidate === "turnserver") {
      return candidate;
    }

    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return null;
}

function readString(env, name, fallbackValue) {
  const value = env[name];
  return typeof value === "string" && value.trim()
    ? value.trim()
    : fallbackValue;
}
