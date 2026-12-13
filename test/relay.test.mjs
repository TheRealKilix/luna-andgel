import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import WebSocket from "ws";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const normalizeRelayUrl = require("../relay-url.js");

test("relay URL accepts the Tailscale origin and appends the WebSocket endpoint", () => {
  assert.equal(
    normalizeRelayUrl("https://ideapadgaming.tailbc57c4.ts.net:10444"),
    "https://ideapadgaming.tailbc57c4.ts.net:10444/api/ws",
  );
  assert.equal(
    normalizeRelayUrl("https://ideapadgaming.tailbc57c4.ts.net:10444/api/ws/"),
    "https://ideapadgaming.tailbc57c4.ts.net:10444/api/ws",
  );
  assert.throws(() => normalizeRelayUrl("http://ideapadgaming.tailbc57c4.ts.net:10444"), /HTTPS or WSS/);
});

test("Android messaging UI asks only for profile and removes the old shared code", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /id="pairingCode"/);
  assert.match(html, /L\.removeItem\('pairingCode'\)/);
  assert.match(html, /JSON\.stringify\(\{t:'hi',who:me,pub\}\)/);
});

async function unusedPort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", resolve).once("error", reject));
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

test("relay serves only health and accepts a profile-only Android handshake", async () => {
  const dataDirectory = await mkdtemp(join(tmpdir(), "luna-relay-test-"));
  const port = await unusedPort();
  const env = { ...process.env, HOST: "127.0.0.1", PORT: String(port), DATA_DIR: dataDirectory };
  delete env.PAIRING_CODE;
  const child = spawn(process.execPath, ["server.js"], { cwd: new URL("..", import.meta.url), env, stdio: "ignore" });
  const baseUrl = `http://127.0.0.1:${port}`;
  let luna;
  let andgel;

  try {
    let health;
    const deadline = Date.now() + 5000;
    while (!health && Date.now() < deadline) {
      if (child.exitCode !== null) throw new Error(`Relay exited with code ${child.exitCode}`);
      try {
        const response = await fetch(`${baseUrl}/health`);
        if (response.ok) health = await response.json();
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }

    assert.equal(health?.ok, true);
    assert.equal((await fetch(baseUrl)).status, 404);
    assert.equal((await fetch(`${baseUrl}/pwa.js`)).status, 404);

    luna = new WebSocket(`ws://127.0.0.1:${port}/api/ws`);
    const opened = once(luna, "open");
    await opened;
    const peerMessage = once(luna, "message");
    luna.send(JSON.stringify({ t: "hi", who: "luna", pub: "luna-public-key" }));
    const [raw] = await peerMessage;
    assert.deepEqual(JSON.parse(raw.toString()), { t: "peer", pub: null });

    andgel = new WebSocket(`ws://127.0.0.1:${port}/api/ws`);
    const andgelOpened = once(andgel, "open");
    await andgelOpened;
    const andgelPeer = once(andgel, "message");
    andgel.send(JSON.stringify({ t: "hi", who: "andgel", pub: "andgel-public-key" }));
    const [andgelPeerRaw] = await andgelPeer;
    assert.deepEqual(JSON.parse(andgelPeerRaw.toString()), { t: "peer", pub: "luna-public-key", online: true });

    const received = once(andgel, "message");
    luna.send(JSON.stringify({ t: "msg", clientId: "test-message", d: "ciphertext" }));
    const [messageRaw] = await received;
    const message = JSON.parse(messageRaw.toString());
    assert.equal(message.t, "msg");
    assert.equal(message.d, "ciphertext");
    andgel.send(JSON.stringify({ t: "ack", id: message.id }));

    health = await (await fetch(`${baseUrl}/health`)).json();
    assert.equal(health.connected.luna, true);
    assert.equal(health.connected.andgel, true);
    assert.equal(health.pending.andgel, 0);

    const invalid = new WebSocket(`ws://127.0.0.1:${port}/api/ws`);
    const invalidMessage = once(invalid, "message");
    await once(invalid, "open");
    invalid.send(JSON.stringify({ t: "hi", who: "unknown", pub: "profile-public-key" }));
    const [invalidRaw] = await invalidMessage;
    assert.deepEqual(JSON.parse(invalidRaw.toString()), { t: "bad" });
    invalid.terminate();
  } finally {
    luna?.terminate();
    andgel?.terminate();
    if (child.exitCode === null) {
      const exited = once(child, "exit");
      child.kill();
      await exited;
    }
    await rm(dataDirectory, { recursive: true, force: true });
  }
});
