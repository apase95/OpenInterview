import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./render-ui.mjs";

const { voiceTurn, supportsVoice } = load("app/components/interview-voice.ts");
const { watchInterviewDeadline } = load(
  "app/components/interview-conversation.tsx",
);

const reservation = {
  voice_remaining: 0,
  server_time: "2026-01-01T00:00:00Z",
  deadline: "2026-01-01T00:00:05Z",
};

function setup(t, reserve = () => Response.json(reservation)) {
  const calls = [];
  const controller = new AbortController();
  let prompt;
  let mic;
  globalThis.window = {
    webkitSpeechRecognition: class {
      start() {
        calls.push("start");
        mic = this;
      }
      abort() {
        calls.push("abort");
      }
    },
    SpeechSynthesisUtterance: class {
      constructor(text) {
        this.text = text;
      }
    },
    speechSynthesis: {
      speak(utterance) {
        calls.push("speak");
        prompt = utterance;
      },
      cancel() {
        calls.push("cancel");
      },
    },
  };
  t.after(() => {
    delete globalThis.window;
  });
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url === "/api/auth/me") return Response.json({ csrf_token: "test" });
    assert.equal(url, "/api/workspace/interviews/test/voice");
    assert.equal(options.method, "POST");
    assert.equal(options.headers["X-CSRF-Token"], "test");
    assert.deepEqual(JSON.parse(options.body), { index: 2, consent: true });
    calls.push("reserve");
    return reserve();
  });
  const run = (onReserved) =>
    voiceTurn(
      "/interviews/test",
      2,
      "Xin chào",
      "vi",
      controller.signal,
      Date.now() + 60000,
      (remaining, deadline) => {
        calls.push(remaining);
        onReserved?.(deadline);
      },
      () => calls.push("listening"),
    );
  return {
    calls,
    controller,
    run,
    get prompt() {
      return prompt;
    },
    get mic() {
      return mic;
    },
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

test("Voice reserves before speaking, listens once and returns a draft without posting it", async (t) => {
  const ctx = setup(t);
  const draft = ctx.run();
  await flush();
  assert.deepEqual(ctx.calls, ["reserve", 0, "speak"]);
  assert.equal(ctx.prompt.text, "Xin chào");
  assert.equal(ctx.prompt.lang, "vi-VN");
  ctx.prompt.onend();
  ctx.prompt.onend();
  assert.equal(ctx.mic.lang, "vi-VN");
  assert.equal(ctx.mic.continuous, false);
  ctx.mic.onresult({ results: [[{ transcript: " test " }]] });
  assert.equal(await draft, "test");
  assert.deepEqual(ctx.calls, [
    "reserve",
    0,
    "speak",
    "start",
    "listening",
    "abort",
  ]);
});

test("unsupported browsers spend nothing and rejected reservations start no audio", async (t) => {
  const ctx = setup(t, () => new Response(null, { status: 409 }));
  await assert.rejects(ctx.run());
  delete window.webkitSpeechRecognition;
  assert.equal(supportsVoice(), false);
  await assert.rejects(ctx.run());
  assert.deepEqual(ctx.calls, ["reserve"]);
});

test("leaving before reservation or playback finishes prevents late microphone access", async (t) => {
  const ctx = setup(t);
  const draft = ctx.run();
  ctx.controller.abort();
  await assert.rejects(draft);
  assert.deepEqual(ctx.calls, ["reserve"]);
});

test("cancelled playback cannot open the microphone on a late end event", async (t) => {
  const ctx = setup(t);
  const draft = ctx.run();
  await flush();
  ctx.controller.abort();
  ctx.prompt.onend();
  await assert.rejects(draft);
  assert.deepEqual(ctx.calls, ["reserve", 0, "speak", "cancel"]);
});

test("an expired reservation never starts playback", async (t) => {
  const ctx = setup(t, () =>
    Response.json({
      ...reservation,
      server_time: reservation.deadline,
    }),
  );
  await assert.rejects(ctx.run(), { status: 410 });
  assert.deepEqual(ctx.calls, ["reserve"]);
});

test("a late playback event cannot start the microphone after the server deadline", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  const ctx = setup(t);
  const draft = ctx.run();
  await flush();
  t.mock.timers.tick(5000);
  ctx.prompt.onend();
  await assert.rejects(draft, { status: 410 });
  assert.deepEqual(ctx.calls, ["reserve", 0, "speak", "cancel"]);
});

test("the countdown stops a live microphone without waiting for a speech event", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1000 });
  const ctx = setup(t);
  Object.assign(window, { setTimeout, clearTimeout });
  globalThis.document = new EventTarget();
  t.after(() => delete globalThis.document);
  let stop;
  const draft = ctx.run((deadline) => {
    stop = watchInterviewDeadline(
      deadline,
      () => {},
      () => ctx.controller.abort(),
    );
  });
  await flush();
  ctx.prompt.onend();
  t.mock.timers.tick(5000);
  await assert.rejects(draft);
  stop();
  assert.equal(ctx.calls.at(-1), "abort");
});

test("a late result aborts recognition and cannot become a draft", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  const ctx = setup(t);
  const draft = ctx.run();
  await flush();
  ctx.prompt.onend();
  t.mock.timers.tick(5000);
  ctx.mic.onresult({ results: [[{ transcript: "too late" }]] });
  await assert.rejects(draft, { status: 410 });
  assert.equal(ctx.calls.at(-1), "abort");
});

test("microphone errors stop recognition and return control without an answer", async (t) => {
  const ctx = setup(t);
  const draft = ctx.run();
  await flush();
  ctx.prompt.onend();
  ctx.mic.onerror();
  await assert.rejects(draft);
  assert.equal(ctx.calls.at(-1), "abort");
});
