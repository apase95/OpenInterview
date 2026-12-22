"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RoomDrawer, RoomLink } from "./hr-rooms";
import { InterviewReport, type Report, type Turn } from "./hr-report";
import { Badge, Header } from "./ui";
import s from "./workspace.module.css";
import h from "../hr/interviews.module.css";

export { AdminScreen } from "./admin-screen";

const statusLabels = {
  ready: "Ready", in_progress: "In progress", completed: "Completed",
  ended: "Ended", expired: "Expired", scheduled: "Scheduled",
};
const filterLabels = { ...statusLabels, all: "All", closed: "Closed" };
const filters = ["all", "ready", "in_progress", "completed", "closed", "scheduled"] as const;
type Filter = (typeof filters)[number];

type InterviewRoom = {
  id: string;
  campaign_id: string;
  candidate_email: string;
  title: string;
  language: "en" | "vi";
  minutes: number;
  status: keyof typeof statusLabels;
  report: Report | null;
  turns: Turn[];
};

function matchesStatus(room: InterviewRoom, filter: Filter) {
  if (filter === "closed") return room.status === "ended" || room.status === "expired";
  return filter === "all" || room.status === filter;
}

function RoomRow({ room, showCampaign }: { room: InterviewRoom; showCampaign: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const { id, status, report } = room;
  const shareable = status === "ready" || status === "scheduled" || status === "in_progress";
  return (
    <>
      <tr>
        <td><span className={s.tableName}>{room.candidate_email}</span></td>
        <td>
          <span className={s.tableName}>{room.title}</span>
          <small>{room.language === "vi" ? "Vietnamese" : "English"} · {room.minutes} min{showCampaign && ` · ${room.campaign_id}`}</small>
        </td>
        <td><Badge tone={status === "completed" ? "green" : status === "in_progress" ? "amber" : ""}>{statusLabels[status]}</Badge></td>
        <td>
          {shareable && <RoomLink id={id} />}
          {report && (
            <button className={s.linkButton} aria-expanded={expanded} aria-controls={`report-${id}`} onClick={() => setExpanded(!expanded)}>
              {expanded ? "Hide report" : "View report"}
            </button>
          )}
          {!shareable && !report && "—"}
        </td>
      </tr>
      {report && (
        <tr id={`report-${id}`} hidden={!expanded}>
          <td className={h.report} colSpan={4}>
            {expanded && <InterviewReport id={id} report={report} language={room.language} turns={room.turns} />}
          </td>
        </tr>
      )}
    </>
  );
}

export function HRScreen({ campaigns, rooms }: { campaigns: string[]; rooms: InterviewRoom[] }) {
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const search = query.trim().toLowerCase();
  const matches = rooms.filter(room =>
    room.candidate_email.toLowerCase().includes(search) || room.title.toLowerCase().includes(search)
  );
  const tabs = filters.filter(tab => tab !== "scheduled" || rooms.some(room => room.status === "scheduled"));
  const active = tabs.includes(filter) ? filter : "all";
  const visible = matches.filter(room => matchesStatus(room, active));

  return (
    <div className={s.root}>
      <Header workspace="Recruiter workspace" />
      <main className={s.main}>
        <div className={h.heading}>
          <h1>Interview rooms</h1>
          {campaigns.length > 0 && <RoomDrawer campaigns={campaigns} />}
        </div>
        {!campaigns.length && <p>You need a confirmed campaign grant to create a room.</p>}
        <div className={h.toolbar}>
          <div className={`${s.tabs} ${h.filters}`} role="group" aria-label="Filter by status">
            {tabs.map(tab => (
              <button key={tab} className={tab === active ? s.activeTab : undefined} aria-pressed={tab === active} onClick={() => setFilter(tab)}>
                {filterLabels[tab]}<span>{matches.filter(room => matchesStatus(room, tab)).length}</span>
              </button>
            ))}
          </div>
          <input className={h.search} type="search" aria-label="Search by email or position" placeholder="Search by email or position" value={query} onChange={event => setQuery(event.target.value)} />
          <button className={s.linkButton} disabled={refreshing} onClick={() => startTransition(() => router.refresh())}>
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
        </div>
        {visible.length ? (
          <div className={s.tableWrap}>
            <table className={`${s.table} ${h.rooms}`} aria-label="Interview rooms">
              <thead><tr><th>Candidate</th><th>Position</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {visible.map(room => <RoomRow key={room.id} room={room} showCampaign={campaigns.length > 1} />)}
              </tbody>
            </table>
          </div>
        ) : (
          <div className={s.panel} role="status">
            {!rooms.length ? "No interview rooms yet." : "No rooms match this search and status."}
          </div>
        )}
      </main>
    </div>
  );
}
