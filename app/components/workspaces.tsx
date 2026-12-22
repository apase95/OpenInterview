"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RoomForm, RoomLink } from "./hr-rooms";
import { InterviewReport, type Report, type Turn } from "./hr-report";
import { Header, PageTitle } from "./ui";
import s from "./workspace.module.css";
import h from "../hr/interviews.module.css";

export { AdminScreen } from "./admin-screen";

type InterviewRoom = {
  id: string;
  campaign_id: string;
  title: string;
  language: "en" | "vi";
  ai_quota: number;
  voice_quota: number;
  report: Report | null;
  turns: Turn[];
};

export function HRScreen({ campaigns, rooms }: { campaigns: string[]; rooms: InterviewRoom[] }) {
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  return (
    <div className={s.root}>
      <Header workspace="Recruiter workspace" />
      <main className={s.main}>
        <PageTitle eyebrow="RECRUITER WORKSPACE" title="Interview rooms" description="Create a room for a verified candidate, share the link and review their answers." />
        <div className={h.columns}>
          <section>
            <h2>Create room</h2>
            {campaigns.length ? <RoomForm campaigns={campaigns} /> : <p>You need a confirmed campaign grant to create a room.</p>}
          </section>
          <section>
            <div className={h.heading}>
              <h2>Rooms &amp; reports</h2>
              <button className={s.linkButton} disabled={refreshing} onClick={() => startTransition(() => router.refresh())}>
                {refreshing ? "Refreshing…" : "Refresh"}
              </button>
            </div>
            <div className={s.stack}>
              {!rooms.length && <p>No interview rooms in your campaigns yet.</p>}
              {rooms.map((room) => (
                <article key={room.id} className={s.panel}>
                  <span className={s.eyebrow}>{room.campaign_id} · {room.language === "vi" ? "Vietnamese" : "English"}</span>
                  <h3>{room.title}</h3>
                  <RoomLink id={room.id} />
                  <p>Quotas: AI {room.ai_quota} · Voice {room.voice_quota}</p>
                  {room.report ? <InterviewReport id={room.id} report={room.report} language={room.language} turns={room.turns} /> : <small>No report yet</small>}
                </article>
              ))}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
