import { test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./render-ui.mjs";

const { Header } = load("app/components/ui.tsx");
const { AccountNavigation } = load("app/auth-ui/AccountControl.tsx");

function signedIn(active, permissions, name = "Ada Lee", picture = null) {
  const grants = permissions.map((permission, i) => ({
    permission,
    campaign_id: permission === "hr" ? `campaign-${i}` : null,
  }));
  return renderToStaticMarkup(
    React.createElement(AccountNavigation, {
      active,
      account: {
        user: { id: "one", name, email: "user@example.test", grants, picture },
        csrf_token: "private-token",
      },
      onSignedOut() {},
    }),
  );
}

test("Header keeps compact home and login free of Candidate and Roles links", () => {
  for (const props of [
    { workspace: "", compact: true },
    { workspace: "Welcome to OpenInterview" },
  ]) {
    const html = renderToStaticMarkup(React.createElement(Header, props));
    assert.match(html, /href="\/login">Sign in/);
    assert.match(html, /aria-label="Toggle color theme"/);
    assert.doesNotMatch(html, /Light mode|Dark mode|href="\/(roles|hr|admin)"/);
    if (!props.compact) assert.match(html, /Welcome to OpenInterview/);
  }
  const home = signedIn(null, ["hr", "admin"]);
  assert.match(home, /href="\/hr">HR/);
  assert.match(home, /href="\/admin">Admin/);
  assert.doesNotMatch(home, /href="\/roles"|aria-current/);
});

test("workspace links mark only the active page and require separate grants", () => {
  const candidate = renderToStaticMarkup(React.createElement(Header));
  assert.match(candidate, /aria-current="page" href="\/roles">Candidate/);
  for (const [active, grants, expected] of [
    ["/roles", [], ["/roles"]],
    ["/hr", ["hr", "hr"], ["/roles", "/hr"]],
    ["/admin", ["admin"], ["/roles", "/admin"]],
    ["/hr", ["admin", "hr"], ["/roles", "/hr", "/admin"]],
  ]) {
    const html = signedIn(active, grants);
    const links = html.match(/<a [^>]*>/g);
    const href = (link) => link.match(/href="([^"]+)"/)[1];
    assert.deepEqual(links.map(href), expected);
    assert.deepEqual(
      links.filter((link) => link.includes('aria-current="page"')).map(href),
      [active],
    );
  }
});

test("account disclosure has an initial, identity, distinct permissions and sign out", () => {
  const html = signedIn("/admin", ["hr", "hr", "admin"]);
  assert.match(html, /aria-label="Account menu for Ada Lee"/);
  assert.match(html, /aria-expanded="false"[^>]*>A<\/button>/);
  assert.match(html, /aria-controls="([^"]+)".*<div id="\1"[^>]* hidden/);
  assert.match(html, />Ada Lee<.*>user@example.test</);
  assert.match(html, />Permissions: Candidate, HR, Admin</);
  assert.match(html, />Edit profile<\/button>/);
  const avatar = signedIn("/roles", [], "Ada", "https://lh3.googleusercontent.com/a/test");
  assert.match(avatar, /<img [^>]*src="https:\/\/lh3\.googleusercontent\.com\/a\/test"/);
  assert.match(html, />Sign out<\/button>/);
  assert.doesNotMatch(html, /Sign in|private-token|campaign-/);
  const fallback = signedIn("/roles", [], "  ");
  assert.match(
    fallback,
    /aria-label="Account menu for user@example.test"[^>]*>U<\/button>/,
  );
  assert.match(fallback, />Permissions: Candidate</);
});
