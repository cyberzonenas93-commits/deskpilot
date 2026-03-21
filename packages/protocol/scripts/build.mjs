import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const protocolEntryPath = path.join(packageRoot, "src/index.js");
const protocolTypesPath = path.join(packageRoot, "src/index.d.ts");
const fixturesPath = path.join(packageRoot, "fixtures/envelopes.json");
const sharedTypesEntryPath = path.resolve(packageRoot, "../shared-types/src/index.js");

assert.ok(fs.existsSync(protocolEntryPath), "Missing src/index.js");
assert.ok(fs.existsSync(protocolTypesPath), "Missing src/index.d.ts");
assert.ok(fs.existsSync(fixturesPath), "Missing fixtures/envelopes.json");

const protocol = await import(pathToFileURL(protocolEntryPath).href);
const sharedTypes = await import(pathToFileURL(sharedTypesEntryPath).href);
const fixtures = JSON.parse(fs.readFileSync(fixturesPath, "utf8"));

assert.equal(protocol.protocolVersion, "1");
assert.ok(protocol.protocolMessageKinds.includes("prompt_request"));
assert.ok(protocol.commandTypes.includes("start_session"));
assert.ok(protocol.sessionSignalTypes.includes("offer"));
assert.ok(protocol.transportMessageTypes.includes("transport_signal"));
assert.ok(protocol.transportProtocols.includes("websocket"));
assert.ok(protocol.remoteControlActions.includes("pointer_move"));
assert.ok(sharedTypes.promptModes.includes(fixtures[1].payload.mode));
assert.ok(sharedTypes.resultKinds.includes(fixtures[2].payload.result.kind));

for (const fixture of fixtures) {
  const serialized = protocol.serializeEnvelope(fixture);
  const parsed = protocol.parseEnvelope(serialized);

  assert.equal(parsed.kind, fixture.kind);
  assert.equal(parsed.version, "1");
}

console.log("protocol build check passed.");
