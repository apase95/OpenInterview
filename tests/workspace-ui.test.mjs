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

const hrRoom = { ...room, candidate_email: "test@example.com", minutes: 12, status: "ready" };

test("HR lists candidate, position, duration, status and available actions", () => {
  const html = renderToStaticMarkup(React.createElement(HRScreen, { campaigns: ["camp-1"], rooms: [hrRoom] }));
  assert.match(html, /type="search" aria-label="Search by email or position"/);
  assert.match(html, /aria-pressed="true">All<span>1/);
  assert.match(html, /Ready<span>1/);
  assert.match(html, /test@example.com.*Web engineer.*Vietnamese · 12 min.*Ready.*Copy link/);
  assert.doesNotMatch(html, /camp-1|campaign_id|Scheduled|Quotas|View report|No report yet/);
  const rooms = ["ended", "expired", "in_progress", "scheduled"].map(status => ({ ...hrRoom, id: status, status }));
  const statuses = renderToStaticMarkup(React.createElement(HRScreen, { campaigns: ["camp-1"], rooms }));
  assert.match(statuses, /In progress<span>1/);
  assert.match(statuses, /Closed<span>2/);
  assert.match(statuses, /Scheduled<span>1/);
  assert.match(statuses, />Ended<.*>Expired</);
});

test("HR creates interviews only for granted campaigns with fictional material", () => {
  const html = renderToStaticMarkup(React.createElement(HRScreen, { campaigns: ["camp-1", "camp-2"], rooms: [hrRoom] }));
  assert.match(html, /aria-haspopup="dialog".*Create room.*<dialog [^>]*aria-labelledby="create-room-title"/);
  assert.match(html, /<select name="campaign_id" required=""><option value="camp-1">camp-1<\/option><option value="camp-2">camp-2/);
  for (const name of ["role_id", "title", "email", "jd", "language", "minutes", "synthetic"]) {
    assert.match(html, new RegExp(`<[^>]*required=""[^>]*name="${name}"|<[^>]*name="${name}"[^>]*required=""`));
  }
  for (const text of ["No CV", "Synthetic sample", "Paste text", "Upload PDF", "fictional and contain no real personal data"]) assert.ok(html.includes(text));
  assert.match(html, /<input [^>]*name="title" value="BA"/);
  assert.match(html, /<input type="number" [^>]*min="1" max="30" name="minutes" value="5"/);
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
  const completed = { ...hrRoom, status: "completed", report, turns };
  const dashboard = renderToStaticMarkup(React.createElement(HRScreen, { campaigns: ["camp-1"], rooms: [completed] }));
  assert.match(dashboard, /aria-expanded="false" aria-controls="report-room-1">View report/);
  assert.doesNotMatch(dashboard, /Example quote|First answer/);
  const { InterviewReport } = load("app/components/hr-report.tsx");
  const html = renderToStaticMarkup(React.createElement(InterviewReport, completed));
  for (const label of ["Summary", "Skills", "Experience", "Strengths", "Gaps", "Missing evidence"]) assert.ok(html.includes(label));
  assert.match(html, /Example quote .*href="#room-room-1-turn-2"/);
  assert.match(html, /id="room-room-1-turn-2".*Question two\?.*Second answer/);
  assert.doesNotMatch(html, /turn-0/);
});

const adminData = { users: [], grants: [], checked_at: "now", database: "reachable", jobs: "unknown" };

test("Admin opens on Requests with a configurable trial approval dialog", () => {
  const trials = [{ id: "t1", role_id: "backend", email: "a@example.com", jd: "Build data APIs." }];
  const html = renderToStaticMarkup(React.createElement(AdminScreen, { data: { ...adminData, trials }, rooms: [] }));
  const tabs = [...html.matchAll(/role="tab"[^>]*aria-selected="(true|false)"[^>]*>([^<]+)/g)];
  assert.deepEqual(tabs.map(([, selected, label]) => [selected, label]), [
    ["true", "Requests (1)"], ["false", "Users"], ["false", "Rooms"], ["false", "System"],
  ]);
  assert.equal(html.match(/role="tabpanel"[^>]*hidden/g).length, 3);
  assert.match(html, /Decline<.*aria-haspopup="dialog">Approve<.*<dialog [^>]*aria-labelledby="approval-title"/);
  assert.match(html, /Approve Backend trial.*a@example.com.*separate room/);
  for (const [name, min, max, value] of [["attempts", 1, 5, 1], ["minutes", 1, 30, 5], ["days", 1, 30, 7], ["ai_quota", 0, 5, 5]]) {
    assert.match(html, new RegExp(`<input type="number" min="${min}" max="${max}" required="" name="${name}" value="${value}"`));
  }
  assert.match(html, /<input type="checkbox" role="switch"\/>Voice/);
  assert.doesNotMatch(html, /name="voice_quota"/);
  assert.match(html, /name="language"><option value="vi" selected="">Vietnamese<\/option><option value="en">English/);
  assert.match(html, /<textarea name="jd" required=""[^>]*>Build data APIs\.<\/textarea>/);
  assert.match(html, /type="checkbox" name="cv" value="Fictional candidate:/);
  const empty = renderToStaticMarkup(React.createElement(AdminScreen, { data: adminData, rooms: [] }));
  assert.match(empty, /Requests \(0\).*No pending trial requests/);
  assert.doesNotMatch(empty, /<dialog/);
});

test("Admin grants HR by account and campaign and only revokes active HR grants", () => {
  const grant = { id: "g1", account_id: "u1", permission: "hr", campaign_id: "camp-1", granted_by: "u0", created_at: "2026-11-01", confirmed_at: "2026-11-01", revoked_at: null, revoked_by: null };
  const data = {
    ...adminData,
    users: [{ id: "u1", name: "A", email: "a@example.com", role: "candidate" }],
    grants: [grant, { ...grant, id: "g2", campaign_id: "camp-2", revoked_at: "2026-11-02", revoked_by: "u3" },
      { ...grant, id: "g3", campaign_id: "camp-3", confirmed_at: null }, { ...grant, id: "g4", permission: "admin", campaign_id: null }],
  };
  const html = renderToStaticMarkup(React.createElement(AdminScreen, { data, rooms: [] }));
  assert.match(html, /<select name="account_id" required="">.*<option value="u1">a@example.com/);
  const pattern = html.match(/pattern="([^"]+)"[^>]*name="campaign_id"/)[1];
  const campaign = new RegExp(`^(?:${pattern})$`, "v");
  for (const id of ["camp-1", "a_b", "1", "x".repeat(64)]) assert.match(id, campaign);
  for (const id of ["trial-reserved", "A", "_bad", "-bad", "two words", "x".repeat(65)]) assert.doesNotMatch(id, campaign);
  assert.match(html, /Grant HR access/);
  assert.match(html, /HR: camp-1.*Revoke HR access for a@example.com on camp-1/);
  assert.equal(html.match(/>Revoke</g).length, 1);
  assert.doesNotMatch(html, /HR: camp-[23]|Invite HR|draft|Grant admin|name="permission"/i);
  assert.match(html, /Grant audit.*Revoked by u3 · 2026-11-02/);
});

test("Admin can set per-room AI and voice quotas from zero to five without seeing reports", () => {
  const rooms = [{ ...room, candidate_email: "a@example.com", minutes: 7, ai_used: 3, voice_used: 1, report: { summary: "private" } }];
  const html = renderToStaticMarkup(React.createElement(AdminScreen, { data: adminData, rooms }));
  assert.match(html, /Web engineer.*7 min.*a@example.com/);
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
