import { test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./render-ui.mjs";

const { HRScreen, AdminScreen } = load("app/components/workspaces.tsx");
const room = {
  id: "room-1", title: "Web engineer", campaign_id: "camp-1", language: "vi",
  voice_quota: 2, ai_quota: 4, report: null, turns: [],
};

test("HR creates interviews only for granted campaigns with fictional material", () => {
  const html = renderToStaticMarkup(React.createElement(HRScreen, { campaigns: ["camp-1", "camp-2"], rooms: [room] }));
  assert.match(html, /<select name="campaign_id" required=""><option value="camp-1">camp-1<\/option><option value="camp-2">camp-2/);
  for (const name of ["role_id", "title", "email", "jd", "language", "synthetic"]) {
    assert.match(html, new RegExp(`<[^>]*required=""[^>]*name="${name}"|<[^>]*name="${name}"[^>]*required=""`));
  }
  for (const text of ["No CV", "Synthetic sample", "Paste text", "Upload PDF", "No report yet"]) assert.ok(html.includes(text));
  assert.match(html, /href="\/rooms\/room-1"/);
  assert.doesNotMatch(html, /Local draft|Review report/);
  const empty = renderToStaticMarkup(React.createElement(HRScreen, { campaigns: [], rooms: [] }));
  assert.match(empty, /confirmed campaign grant/);
  assert.doesNotMatch(empty, /<form/);
});

test("HR links report findings to one-based original turns, never to missing evidence", () => {
  const report = {
    summary: [{ text: "Example quote", turn: 2 }], skills: [], experience: [], strengths: [],
    gaps: [{ text: "Not stated", turn: 0 }],
  };
  const turns = [{ question: "Question one?", answer: "First answer" }, { question: "Question two?", answer: "Second answer" }];
  const html = renderToStaticMarkup(React.createElement(HRScreen, { campaigns: ["camp-1"], rooms: [{ ...room, report, turns }] }));
  for (const label of ["Summary", "Skills", "Experience", "Strengths", "Gaps", "Missing evidence"]) assert.ok(html.includes(label));
  assert.match(html, /Example quote .*href="#room-room-1-turn-2"/);
  assert.match(html, /id="room-room-1-turn-2".*Question two\?.*Second answer/);
  assert.doesNotMatch(html, /turn-0/);
});

test("Admin lists only active grants and never claims a sent invitation", () => {
  const grant = { id: "g1", account_id: "u1", permission: "hr", campaign_id: "camp-1", granted_by: "u0", created_at: "2026-11-01", confirmed_at: "2026-11-01", revoked_at: null };
  const data = {
    users: [{ id: "u1", name: "A", email: "a@example.com", role: "candidate" }],
    grants: [grant, { ...grant, id: "g2", campaign_id: "camp-2", revoked_at: "2026-11-02" }],
    checked_at: "2026-11-11T00:00:00Z", database: "reachable", jobs: "unknown",
  };
  const html = renderToStaticMarkup(React.createElement(AdminScreen, { data, rooms: [] }));
  assert.match(html, /hr: camp-1/);
  assert.doesNotMatch(html, /hr: camp-2/);
  assert.match(html, /Revoked/);
  assert.match(html, /Invite HR/);
  assert.doesNotMatch(html, /invitation (was )?sent/i);
});


test("Admin can set per-room AI and voice quotas from zero to five without seeing reports", () => {
  const data = { users: [], grants: [], checked_at: "now", database: "reachable", jobs: "unknown" };
  const rooms = [{ ...room, ai_used: 3, voice_used: 1, report: { summary: "private" } }];
  const html = renderToStaticMarkup(React.createElement(AdminScreen, { data, rooms }));
  assert.match(html, /Web engineer/);
  assert.match(html, /AI quota · 3 used/);
  assert.match(html, /Voice quota · 1 used/);
  for (const [kind, value] of [["ai", 4], ["voice", 2]]) {
    const options = html.match(new RegExp(`<select name="${kind}_quota">(.*?)</select>`))[1];
    assert.deepEqual([...options.matchAll(/<option value="(\d+)"/g)].map((m) => Number(m[1])), [0, 1, 2, 3, 4, 5]);
    assert.match(options, new RegExp(`value="${value}" selected`));
  }
  assert.match(html, /Save quotas/);
  assert.doesNotMatch(html, /private/);
});
