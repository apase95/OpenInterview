"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import Profile from "./Profile";
import ThemeToggle from "../components/theme-toggle";
import s from "../components/navbar.module.css";

type Account = {
  user: {
    email: string;
    id: string;
    name?: string | null;
    picture?: string | null;
    grants?: { permission: string; campaign_id: string | null }[];
  };
  csrf_token: string;
};

type ActiveWorkspace = "/roles" | "/hr" | "/admin" | null;

export default function AccountControl({ active }: { active: ActiveWorkspace }) {
  const [account, setAccount] = useState<Account | null>(null);
  useEffect(() => {
    let mounted = true;
    void fetch("/api/auth/me", {
      credentials: "same-origin",
      cache: "no-store",
    })
      .then(async (response) => (response.ok ? response.json() : null))
      .then((value) => {
        if (
          mounted &&
          typeof value?.user?.email === "string" &&
          typeof value?.csrf_token === "string"
        )
          setAccount(value);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);
  return (
    <AccountNavigation
      account={account}
      active={active}
      onSignedOut={() => setAccount(null)}
    />
  );
}

export function AccountNavigation({
  account,
  active,
  onSignedOut,
}: {
  account: Account | null;
  active: ActiveWorkspace;
  onSignedOut: () => void;
}) {
  const grants = account?.user.grants ?? [];
  const workspaces = [{ href: "/roles", label: "Candidate" }];
  if (grants.some((g) => g.permission === "hr"))
    workspaces.push({ href: "/hr", label: "HR" });
  if (grants.some((g) => g.permission === "admin"))
    workspaces.push({ href: "/admin", label: "Admin" });
  const links = active
    ? workspaces
    : workspaces.filter(({ href }) => href !== "/roles");
  return (
    <>
      {links.length > 0 && (
        <ul className={s.links}>
          {links.map(({ href, label }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={active === href ? "page" : undefined}
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className={s.actions}>
        <ThemeToggle />
        {account ? (
          <AccountMenu
            account={account}
            permissions={workspaces.map(({ label }) => label).join(", ")}
            onSignedOut={onSignedOut}
          />
        ) : (
          <a className={s.signIn} href="/login">
            Sign in
          </a>
        )}
      </div>
    </>
  );
}

function AccountMenu({
  account,
  permissions,
  onSignedOut,
}: {
  account: Account;
  permissions: string;
  onSignedOut: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const { email, picture } = account.user;
  const [name, setName] = useState(account.user.name);
  const [editing, setEditing] = useState(false);
  const [broken, setBroken] = useState(false);
  const displayName = (typeof name === "string" && name.trim()) || email;

  useEffect(() => {
    if (!open) return;
    function dismissOutside(event: Event) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  async function signout() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
        headers: { "X-CSRF-Token": account.csrf_token },
      });
      if (!response.ok) throw Error();
      onSignedOut();
      window.location.replace("/login");
    } catch {
      setError("Could not sign out. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={s.account} ref={container}>
      <button
        type="button"
        className={s.avatar}
        ref={trigger}
        aria-label={`Account menu for ${displayName}`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
      >
        {picture && !broken ? (
          <img src={picture} width={36} height={36} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
        ) : Array.from(displayName)[0]?.toUpperCase()}
      </button>
      <div id={panelId} className={s.panel} hidden={!open}>
        <strong>{displayName}</strong>
        {displayName !== email && <span>{email}</span>}
        {/*<span>Permissions: {permissions}</span>*/}
        <button className={s.signOut} type="button" onClick={() => { setOpen(false); setEditing(true); }}>Edit profile</button>
        <button
          type="button"
          className={s.signOut}
          disabled={busy}
          onClick={() => void signout()}
        >
          {busy ? "Signing out…" : "Sign out"}
        </button>
        {error && <span role="alert">{error}</span>}
      </div>
      {editing && <Profile email={email} saved={setName} close={() => { setEditing(false); trigger.current?.focus(); }} />}
    </div>
  );
}
