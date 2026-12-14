import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const haptics = require("../haptics.js");
const notifications = require("../notification-config.js");

test("Android heart vibration uses the dedicated waveform plugin once", async () => {
  const calls = [];
  await haptics.performVibration([100, 60, 180], {
    platform: "android",
    deviceHaptics: { vibrate: async (options) => calls.push(options) },
    haptics: { vibrate: () => assert.fail("Capacitor default haptics must not replace the waveform") },
    browserVibrate: () => assert.fail("Android must not fall back to browser vibration"),
  });
  assert.deepEqual(calls, [{ pattern: [100, 60, 180] }]);
});

test("Android vibration reports a missing native plugin instead of a false success", async () => {
  await assert.rejects(
    haptics.performVibration([100], { platform: "android", browserVibrate: () => true }),
    /module Android de vibration est absent/,
  );
});

test("notification channels separate affection and never include encrypted message content", () => {
  assert.equal(notifications.channelForCategory("affection"), "luna_affection");
  assert.equal(notifications.channelForCategory("voice"), "luna_messages");
  assert.equal(notifications.channelForCategory("unexpected"), "luna_messages");
  assert.equal(notifications.channels().find(channel => channel.id === "luna_affection").vibration, true);
  assert.deepEqual(notifications.pushPayload("affection"), {
    notification: { title: "Luna & Andgel", body: "Un cœur ou un câlin t’attend" },
    data: { category: "affection" },
    android: { priority: "high", notification: { channelId: "luna_affection" } },
  });
  assert.equal(notifications.pushPayload("untrusted-message-content"), null);
});
