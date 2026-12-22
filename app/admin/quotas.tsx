"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "../components/api";
import s from "../components/workspace.module.css";
import q from "./quotas.module.css";

export type RoomQuota = {
  id: string;
  title: string;
  candidate_email: string;
  minutes: number;
  ai_quota: number;
  voice_quota: number;
  ai_used: number;
  voice_used: number;
};

function QuotaForm({ room }: { room: RoomQuota }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      await api<{ id: string }>("/quotas", {
        id: room.id,
        ai_quota: Number(data.get("ai_quota")),
        voice_quota: Number(data.get("voice_quota")),
      });
      setSaved(true);
      router.refresh();
    } catch (error) {
      setError(error instanceof ApiError && [401, 403, 404].includes(error.status)
        ? error.message : "Could not save quotas. Check the room usage and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={`${s.formPanel} ${q.form}`} aria-label={`Quotas for ${room.title} (${room.id})`} onSubmit={save} onChange={() => { setSaved(false); setError(""); }}>
      <div className={q.row}>
        <div>
          <strong>{room.title}</strong> · {room.minutes} min<br />
          {room.candidate_email}<br /><small>{room.id}</small>
        </div>
        {(["ai", "voice"] as const).map((kind) => (
          <label key={kind}>{kind === "ai" ? "AI" : "Voice"} quota · {room[`${kind}_used`]} used
            <select key={room[`${kind}_quota`]} disabled={busy} name={`${kind}_quota`} defaultValue={room[`${kind}_quota`]}>
              {[0, 1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        ))}
        <button className={s.primaryButton} type="submit" disabled={busy}>{busy ? "Saving…" : "Save quotas"}</button>
      </div>
      {saved && <p role="status" className={s.success}>Quotas saved.</p>}
      {error && <p role="alert" className={s.notice}>{error}</p>}
    </form>
  );
}

export function RoomQuotas({ rooms }: { rooms: RoomQuota[] }) {
  return (
    <section>
      <div className={s.toolbar}>
        <div><h2>Room quotas</h2><p>Set the total AI questions and spoken answers per room, including any already used.</p></div>
      </div>
      {rooms.map((room) => <QuotaForm room={room} key={room.id} />)}
      {!rooms.length && <p>No active interview rooms.</p>}
    </section>
  );
}
