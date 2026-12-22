"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, careers, formatInterviewDetails, Room, schedule } from "./api";
import { Badge, Header, Icon, PageTitle } from "./ui";
import { clearPendingEnd, pendingEnd } from "./pending-end";
import s from "./workspace.module.css";
import { ErrorNotice, errorText } from "./candidate-common";

type Trial = { role_id: string; status: "pending" | "approved" | "declined" };

function TrialButton({ id, name, trial }: { id: string; name: string; trial?: Trial }) {
  const [status, setStatus] = useState<"idle" | "sending" | "pending" | "error">("idle");
  async function register() {
    setStatus("sending");
    try {
      await api(`/trials/${id}`, {});
      setStatus("pending");
    } catch {
      setStatus("error");
    }
  }
  if (trial?.status === "pending" || status === "pending")
    return <span role="status"><Badge tone="amber">Awaiting admin approval</Badge></span>;
  return (
    <>
      {trial?.status === "declined" && <p>Previous request declined.</p>}
      {status === "error" && <p role="alert">Could not confirm your request. Refresh to check.</p>}
      <button className={s.outlineButton} aria-label={`Request trial for ${name}`} disabled={status === "sending"} onClick={register}>
        {status === "sending" ? "Sending…" : "Request trial"}
      </button>
    </>
  );
}

export function RolesScreen() {
  const [trials, setTrials] = useState<Trial[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [ended, setEnded] = useState(false);
  const [endPending, setEndPending] = useState(false);
  useEffect(() => {
    let active = true;
    setEnded(new URLSearchParams(location.search).get("ended") === "1");
    // Only this tab's own marker may trigger End; a URL must never end a session.
    const pending = pendingEnd();
    setEndPending(!!pending);
    if (pending)
      void api(`/sessions/${pending}/end`, {})
        .then(() => {
          clearPendingEnd(pending);
          if (active) setEndPending(false);
        })
        .catch(() => {});
    Promise.all([api<Room[]>("/rooms"), api<Trial[]>("/trials")])
      .then(([value, requests]) => {
        if (active) {
          setRooms(value);
          setTrials(requests);
        }
      })
      .catch((e) => {
        if (active) setError(errorText(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <div className={s.root}>
      <Header />
      <main className={s.main}>
        <PageTitle
          eyebrow="YOUR ROOMS"
          title="Find your conversation."
          description="Open an assigned room or request a trial for a role. An admin will review your request."
        />
        {ended && (
          <p className={s.success} role="status">
            Interview ended locally.{" "}
            {endPending
              ? "Server confirmation is pending. Refresh to retry."
              : "This session is closed. You can return to your other rooms."}
          </p>
        )}
        <ErrorNotice error={error} />
        {loading && <p role="status">Loading assigned rooms…</p>}
        <div className={s.roleGrid}>
          {careers.map(([id, name, description, icon]) => (
            <article
              key={id}
              className={`${s.roleCard} ${rooms.some((r) => r.role_id === id) ? s.assigned : ""}`}
            >
              <div className={s.roleHeading}>
                <span className={s.iconBox}>
                  <Icon name={icon} />
                </span>
                <div>
                  <h2>{name}</h2>
                  <p>{description}</p>
                </div>
              </div>
              <div className={s.roomRow}>
                {rooms
                  .filter((r) => r.role_id === id)
                  .map((r) => (
                    <div key={r.id}>
                      <div className={s.row}>
                        <strong>{r.campaign_name}</strong>
                        <Badge>
                          {r.ended_at
                            ? "Ended"
                            : r.ready
                              ? "Available"
                              : "Scheduled"}
                        </Badge>
                      </div>
                      {r.interview && <strong>{formatInterviewDetails(r)}</strong>}
                      <p>{schedule(r)}</p>
                      {!r.ended_at && (
                        <Link className={s.textLink} href={`/rooms/${r.id}`}>
                          Open room <span>↗</span>
                        </Link>
                      )}
                    </div>
                  ))}
                {!loading && !error && !rooms.some((r) => r.role_id === id && !r.ended_at) && (
                  <TrialButton id={id} name={name} trial={trials.find(t => t.role_id === id)} />
                )}
              </div>
            </article>
          ))}
        </div>
      </main>
    </div>
  );
}
