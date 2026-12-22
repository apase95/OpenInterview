import { test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./render-ui.mjs";
const { RolesScreen, InterviewScreen } = load("app/components/candidate.tsx");
const { interviewDeadline, formatInterviewDetails } = load(
  "app/components/api.ts",
);
const { watchInterviewDeadline } = load(
  "app/components/interview-conversation.tsx",
);
test("Roles renders six professions and no code-entry or premature microphone action", () => {
  const html = renderToStaticMarkup(React.createElement(RolesScreen));
  assert.equal((html.match(/<article/g) || []).length, 6);
  assert.doesNotMatch(
    html,
    /room-code|Explore demo|Check microphone|No room assigned/,
  );
  assert.match(html, /Loading assigned rooms/);
  assert.equal((html.match(/aria-label="Main navigation"/g) || []).length, 1);
});
test("Interview has a stage, exactly three actions and no navigation", () => {
  const html = renderToStaticMarkup(
    React.createElement(InterviewScreen, { id: "session-one" }),
  );
  assert.equal((html.match(/<button/g) || []).length, 3);
  for (const text of ["Mute microphone", "Mute speaker", "End interview"])
    assert.ok(html.includes(text));
  assert.doesNotMatch(html, /<nav|<header|Finish demo/);
});
test("Home separates role browsing from room invitations without a Roles nav link", () => {
  const html = renderToStaticMarkup(
    React.createElement(load("app/page.tsx").default),
  );
  assert.match(
    html,
    /AI leads a short interview\. Recruiters review the evidence/,
  );
  assert.doesNotMatch(html, /#invitation/);
  assert.match(html, /href="\/roles">View roles/);
  assert.match(html, /<dialog.*Open your invitation/);
  assert.doesNotMatch(html, />Roles<\/a>/);
});
test("Interview details show the assigned duration and language per room", () => {
  assert.equal(
    formatInterviewDetails({ minutes: 5, language: "vi" }),
    "5 min per interview · Vietnamese",
  );
  assert.equal(
    formatInterviewDetails({ minutes: 12, language: "en" }),
    "12 min per interview · English",
  );
});

test("Interview reload keeps the same deadline despite browser clock skew", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  const deadline = "2026-09-10T10:05:00Z";
  const first = interviewDeadline(deadline, "2026-09-10T10:00:00Z");
  assert.equal(first - Date.now(), 300000);
  t.mock.timers.tick(265000);
  const reload = interviewDeadline(deadline, "2026-09-10T10:04:25Z");
  assert.equal(reload, first);
  assert.equal(reload - Date.now(), 35000);
});

test("Interview countdown catches up after suspension and cleans up on exit", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1000 });
  globalThis.window = globalThis;
  globalThis.document = new EventTarget();
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
  });
  const updates = [];
  const expire = t.mock.fn();
  const stop = watchInterviewDeadline(
    3500,
    (time) => updates.push(time),
    expire,
  );
  t.mock.timers.tick(500);
  assert.deepEqual(updates, [1000, 1500]);
  assert.equal(expire.mock.callCount(), 0);
  t.mock.timers.setTime(5000);
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(expire.mock.callCount(), 1);
  stop();
  document.dispatchEvent(new Event("visibilitychange"));
  t.mock.timers.tick(5000);
  assert.deepEqual(updates, [1000, 1500, 5000]);
});

test("Assigned interview sessions load in text mode without preview audio controls", () => {
  const html = renderToStaticMarkup(
    React.createElement(InterviewScreen, {
      id: "session-two",
      interview: true,
    }),
  );
  assert.match(html, /Loading interview/);
  assert.match(html, /End interview/);
  assert.doesNotMatch(html, /Mute microphone|Mute speaker|VOICE INTERVIEW/);
});
