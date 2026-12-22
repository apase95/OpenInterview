"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, careers } from "./api";
import { Badge, Header, Icon } from "./ui";
import { RoomQuotas, type RoomQuota } from "../admin/quotas";
import s from "./workspace.module.css";
import a from "../admin/admin.module.css";

type Grant = {
  id: string;
  account_id: string;
  permission: string;
  campaign_id: string | null;
  granted_by: string;
  created_at: string;
  confirmed_at: string | null;
  revoked_at: string | null;
  revoked_by: string | null;
};
type Trial = { id: string; role_id: string; email: string; jd: string };

export type AdminData = {
  trials?: Trial[];
  users: { id: string; name: string | null; email: string; role: string }[];
  grants: Grant[];
  checked_at: string;
  database: string;
  jobs: string;
};

const roleName = (id: string) => careers.find(([key]) => key === id)?.[1] ?? id;
const sampleCV = "Fictional candidate: Built a ticket dashboard, tested search filters and documented the team's release process.";

function ApprovalFields({ trial }: { trial: Trial }) {
  const [voice, setVoice] = useState(false);
  return (
    <>
      <h2 id="approval-title">Approve {roleName(trial.role_id)} trial</h2>
      <p id="approval-description">{trial.email} · Each attempt creates a separate room.</p>
      <div className={a.limits}>
        <label>Attempts<input type="number" name="attempts" defaultValue={1} min={1} max={5} required /></label>
        <label>Minutes per attempt<input type="number" name="minutes" defaultValue={5} min={1} max={30} required /></label>
        <label>Access (days)<input type="number" name="days" defaultValue={7} min={1} max={30} required /></label>
        <label>Interview language<select name="language" defaultValue="vi">
          <option value="vi">Vietnamese</option><option value="en">English</option>
        </select></label>
        <label>AI questions per attempt<input type="number" name="ai_quota" defaultValue={5} min={0} max={5} required /></label>
        <div>
          <label className={a.toggle}>
            <input type="checkbox" role="switch" checked={voice} onChange={(e) => setVoice(e.target.checked)} />Voice
          </label>
          {voice && <label>Spoken answers per attempt<input type="number" name="voice_quota" defaultValue={1} min={1} max={5} required /></label>}
        </div>
      </div>
      <label>Fictional job description<textarea name="jd" defaultValue={trial.jd} required maxLength={6000} rows={3} /></label>
      <label className={a.toggle}>
        <input type="checkbox" name="cv" value={sampleCV} />Include a fictional sample CV
      </label>
    </>
  );
}

function TrialRequests({ requests }: { requests: Trial[] }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const trial = selected ? requests.find((r) => r.id === selected) : requests[0];
  const [busy, startReview] = useTransition();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (selected) dialog.current?.showModal();
  }, [selected]);

  function review(request: Trial, data?: FormData) {
    setMessage("");
    setError("");
    startReview(async () => {
      try {
        if (data) {
          await api(`/admin/trials/${request.id}/approve`, {
            attempts: Number(data.get("attempts")), minutes: Number(data.get("minutes")),
            ai_quota: Number(data.get("ai_quota")), voice_quota: Number(data.get("voice_quota") ?? 0),
            days: Number(data.get("days")), language: data.get("language"),
            jd: String(data.get("jd")).trim(), cv: data.get("cv") ?? "",
          });
          dialog.current?.close();
        } else {
          await api(`/admin/trials/${request.id}/decline`, {});
        }
        setMessage(`${roleName(request.role_id)} trial ${data ? "approved" : "declined"} for ${request.email}.`);
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) dialog.current?.close();
        setError("Could not confirm this decision. Check the request list before retrying.");
      } finally {
        router.refresh();
      }
    });
  }

  return (
    <section>
      <h2>Trial requests</h2>
      {message && <p className={s.success} role="status">{message}</p>}
      {error && !(selected && trial) && <p className={s.notice} role="alert">{error}</p>}
      {!requests.length && <p>No pending trial requests.</p>}
      {requests.map((request) => (
        <article className={a.item} key={request.id}>
          <div><strong>{roleName(request.role_id)}</strong><br />{request.email}</div>
          <div className={s.row}>
            <button disabled={busy} className={s.outlineButton} aria-label={`Decline ${roleName(request.role_id)} trial for ${request.email}`}
              onClick={() => review(request)}>Decline</button>
            <button disabled={busy} className={s.primaryButton} aria-label={`Approve ${roleName(request.role_id)} trial for ${request.email}`}
              aria-haspopup="dialog" onClick={() => { setError(""); setSelected(request.id); }}>Approve</button>
          </div>
        </article>
      ))}
      {trial && <dialog ref={dialog} className={`${s.formPanel} ${a.dialog}`}
        aria-labelledby="approval-title" aria-describedby="approval-description"
        onCancel={(e) => { if (busy) e.preventDefault(); }} onClose={() => setSelected(null)}>
        <form onSubmit={(e) => { e.preventDefault(); review(trial, new FormData(e.currentTarget)); }}>
          <fieldset disabled={busy}>
            <ApprovalFields key={selected} trial={trial} />
            {error && <p className={s.notice} role="alert">{error}</p>}
            <div className={s.formActions}>
              <button type="button" className={s.outlineButton} onClick={() => dialog.current?.close()}>Cancel</button>
              <button className={s.primaryButton}>{busy ? "Approving…" : "Approve trial"}</button>
            </div>
          </fieldset>
        </form>
      </dialog>}
    </section>
  );
}

const campaignPattern = String.raw`(?!trial-)[a-z0-9][a-z0-9_\-]{0,63}`;
const validCampaign = new RegExp(`^${campaignPattern}$`);

function Users({ users, grants }: Pick<AdminData, "users" | "grants">) {
  const router = useRouter();
  const [busy, startChange] = useTransition();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function changeAccess(account_id: string, campaign_id: string, grant: boolean) {
    setMessage("");
    setError("");
    startChange(async () => {
      try {
        await api("/admin/hr", { account_id, campaign_id, grant });
        setMessage(`HR access ${grant ? "granted" : "revoked"} for ${campaign_id}.`);
      } catch {
        setError("Could not confirm HR access. Check the account and campaign before retrying.");
      } finally {
        router.refresh();
      }
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    changeAccess(String(data.get("account_id")), String(data.get("campaign_id")), true);
  }

  return (
    <section>
      <h2>Campaign access</h2>
      {!users.length ? <p>No verified accounts.</p> : (
        <form className={s.formPanel} onSubmit={submit}>
          <fieldset className={a.grant} disabled={busy}>
            <label>Verified account<select name="account_id" defaultValue="" required>
              <option value="" disabled>Select an account</option>
              {users.map((user) => <option key={user.id} value={user.id}>{user.email}</option>)}
            </select></label>
            <label>Campaign ID<input name="campaign_id" required maxLength={64} pattern={campaignPattern} aria-describedby="campaign-rule" /></label>
            <button className={s.primaryButton}>Grant HR access</button>
          </fieldset>
          <small id="campaign-rule">Use 1–64 lowercase letters, numbers, hyphens or underscores. Start with a letter or number. The prefix “trial-” is reserved.</small>
        </form>
      )}
      {message && <p role="status" className={s.success}>{message}</p>}
      {error && <p role="alert" className={s.notice}>{error}</p>}
      {users.map((user) => {
        const active = grants.filter((g) => g.account_id === user.id && g.confirmed_at && !g.revoked_at);
        return (
          <article key={user.id} className={a.item}>
            <div><strong>{user.name || user.email}</strong> · {user.role}{user.name && <><br />{user.email}</>}</div>
            <div>
              {!active.length && <small>Assigned rooms only</small>}
              {active.map(({ id, permission, campaign_id }) => (
                <div key={id} className={s.row}>
                  <span>{permission === "hr" ? `HR: ${campaign_id}` : permission}</span>
                  {permission === "hr" && campaign_id && validCampaign.test(campaign_id) && (
                    <button className={s.linkButton} disabled={busy} aria-label={`Revoke HR access for ${user.email} on ${campaign_id}`}
                      onClick={() => changeAccess(user.id, campaign_id, false)}>Revoke</button>
                  )}
                </div>
              ))}
            </div>
          </article>
        );
      })}
      <p>Admin access does not include transcripts, reports or CVs.</p>
    </section>
  );
}

function System({ data }: { data: AdminData }) {
  const cards = [
    ["Application API", "reachable", "layers"],
    ["Database", data.database, "database"],
    ["Report jobs", data.jobs, "clock"],
  ];
  return (
    <section>
      <h2>Service health</h2>
      <p>Checked: {data.checked_at}</p>
      <div className={s.healthGrid}>
        {cards.map(([title, state, icon]) => (
          <article key={title} className={s.healthCard}>
            <div className={s.row}><span className={s.iconBox}><Icon name={icon} /></span><Badge tone={state === "reachable" ? "green" : ""}>{state}</Badge></div>
            <h3>{title}</h3>
          </article>
        ))}
      </div>
      <details className={`${s.panel} ${s.audit}`}>
        <summary>Grant audit <span>{data.grants.length} records</span></summary>
        {data.grants.map((g) => (
          <dl className={s.auditGrid} key={g.id}>
            <div><dt>Account</dt><dd>{g.account_id}</dd></div>
            <div><dt>Grant</dt><dd>{g.permission} · {g.campaign_id || "administration"}</dd></div>
            <div><dt>Granted by</dt><dd>{g.granted_by} · {g.created_at}</dd></div>
            <div><dt>Status</dt><dd>{g.revoked_at ? `Revoked by ${g.revoked_by ?? "unknown"} · ${g.revoked_at}` : g.confirmed_at ? "Confirmed" : "Pending"}</dd></div>
          </dl>
        ))}
        {!data.grants.length && <p>No grant records.</p>}
      </details>
    </section>
  );
}

export function AdminScreen({ data, rooms }: { data: AdminData; rooms: RoomQuota[] }) {
  const [current, setCurrent] = useState(0);
  const requests = data.trials ?? [];
  const tabs = [
    { label: "Requests", panel: <TrialRequests requests={requests} /> },
    { label: "Users", panel: <Users users={data.users} grants={data.grants} /> },
    { label: "Rooms", panel: <RoomQuotas rooms={rooms} /> },
    { label: "System", panel: <System data={data} /> },
  ];

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    let next;
    switch (event.key) {
      case "ArrowRight": next = (current + 1) % tabs.length; break;
      case "ArrowLeft": next = (current + tabs.length - 1) % tabs.length; break;
      case "Home": next = 0; break;
      case "End": next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    setCurrent(next);
    document.getElementById(`admin-tab-${next}`)?.focus();
  }

  return (
    <div className={s.root}>
      <Header workspace="Admin workspace" />
      <main className={`${s.main} ${a.main}`}>
        <h1>Administration</h1>
        <div className={`${s.tabs} ${a.tabs}`} role="tablist" aria-label="Administration" onKeyDown={navigate}>
          {tabs.map(({ label }, index) => (
            <button key={label} role="tab" id={`admin-tab-${index}`} aria-controls={`admin-panel-${index}`}
              aria-selected={current === index} tabIndex={current === index ? 0 : -1}
              className={current === index ? s.activeTab : undefined} onClick={() => setCurrent(index)}>
              {label}{index === 0 && ` (${requests.length})`}
            </button>
          ))}
        </div>
        {tabs.map(({ label, panel }, index) => (
          <div key={label} role="tabpanel" id={`admin-panel-${index}`} aria-labelledby={`admin-tab-${index}`} hidden={current !== index} tabIndex={0}>
            {panel}
          </div>
        ))}
      </main>
    </div>
  );
}
