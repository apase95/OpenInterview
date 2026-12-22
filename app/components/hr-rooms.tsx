"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, careers, MAX_PDF_BYTES, readPdf } from "./api";
import { Icon } from "./ui";
import s from "./workspace.module.css";
import h from "../hr/interviews.module.css";

const SAMPLE = "Fictional candidate: Two years building a support dashboard. Implemented ticket search, wrote automated tests and worked with designers to improve accessibility.";

export function RoomLink({ id, showUrl = false }: { id: string; showUrl?: boolean }) {
  const [feedback, setFeedback] = useState<"idle" | "copied" | "manual">("idle");
  const path = `/rooms/${encodeURIComponent(id)}`;
  useEffect(() => {
    if (feedback !== "copied") return;
    const timer = setTimeout(() => setFeedback("idle"), 2000);
    return () => clearTimeout(timer);
  }, [feedback]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(location.origin + path);
      setFeedback("copied");
    } catch {
      setFeedback("manual");
    }
  }

  return (
    <div className={h.link} aria-live="polite">
      <button type="button" className={showUrl ? s.primaryButton : s.linkButton} autoFocus={showUrl} onClick={copy}>
        {feedback === "copied" ? "Copied" : "Copy link"}
      </button>
      {feedback === "manual" && <small>Copy the link manually:</small>}
      {(showUrl || feedback === "manual") && <a href={path}>{location.origin + path}</a>}
    </div>
  );
}

function creationError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 404 || error.status === 409) return "Check that the candidate has a verified account and you have access to the campaign.";
    if (error.status === 400 || error.status === 422) return "Check the verified account email and interview details. Any PDF must have readable text and no more than 5 pages.";
    if (error.status === 413) return "Choose a PDF no larger than 1 MB.";
    if (error.status === 401 || error.status === 403) return error.message;
  }
  return "Could not confirm room creation. Refresh the room list before retrying.";
}

export function RoomDrawer({ campaigns }: { campaigns: string[] }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [roleTitle, setRoleTitle] = useState(careers[0][1]);
  const [customTitle, setCustomTitle] = useState<string | null>(null);
  const [source, setSource] = useState("none");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const text = (key: string) => String(data.get(key) ?? "").trim();
    const file = data.get("pdf");
    setError("");
    if (!text("title") || !text("jd") || (source === "text" && !text("cv"))) {
      setError("Enter a position, a job description and any selected CV text.");
      return;
    }
    if (file instanceof File && (!file.size || file.size > MAX_PDF_BYTES || !/\.pdf$/i.test(file.name))) {
      setError("Choose a non-empty PDF no larger than 1 MB.");
      return;
    }
    setBusy(true);
    try {
      const room = await api<{ id: string }>("/interviews", {
        campaign_id: campaigns.length === 1 ? campaigns[0] : text("campaign_id"),
        role_id: text("role_id"), title: text("title"), minutes: Number(text("minutes")),
        email: text("email"), jd: text("jd"), language: text("language"), synthetic: data.has("synthetic"),
        cv: source === "sample" ? SAMPLE : text("cv"),
        pdf: file instanceof File ? await readPdf(file) : "",
      });
      setCreated(room.id);
      router.refresh();
    } catch (error) {
      setError(creationError(error));
    } finally {
      setBusy(false);
    }
  }

  function close() {
    if (busy) return;
    dialog.current?.close();
    dialog.current?.querySelector("form")?.reset();
    setCreated("");
    setSource("none");
    setRoleTitle(careers[0][1]);
    setCustomTitle(null);
    setError("");
  }

  return (
    <>
      <button className={s.primaryButton} aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
        <Icon name="plus" size={18} /> Create room
      </button>
      <dialog ref={dialog} className={h.drawer} aria-labelledby="create-room-title"
        onCancel={event => { event.preventDefault(); close(); }}>
        <div className={h.heading}>
          <h2 id="create-room-title">{created ? "Room created" : "Create room"}</h2>
          <button type="button" className={s.linkButton} disabled={busy} onClick={close}>Close</button>
        </div>
        {created ? (
          <div role="status">
            <p>Share this link with the candidate.</p>
            <RoomLink id={created} showUrl />
          </div>
        ) : (
          <form className={s.formPanel} onSubmit={submit}>
            <fieldset disabled={busy}>
              <label>Verified candidate email<input type="email" name="email" required maxLength={320} placeholder="candidate@example.com" /></label>
              {campaigns.length > 1 && (
                <label>Campaign<select name="campaign_id" required>
                  {campaigns.map(id => <option key={id} value={id}>{id}</option>)}
                </select></label>
              )}
              <div className={s.formGrid}>
                <label>Role<select name="role_id" required onChange={event => setRoleTitle(event.target.selectedOptions[0].text)}>
                  {careers.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select></label>
                <label>Position title<input name="title" required maxLength={100} value={customTitle ?? roleTitle}
                  onChange={event => setCustomTitle(event.target.value)} /></label>
                <label>Interview language<select name="language" required>
                  <option value="en">English</option><option value="vi">Vietnamese</option>
                </select></label>
                <label>Duration (minutes)<input type="number" name="minutes" required min={1} max={30} defaultValue={5} /></label>
              </div>
              <label>Job description<textarea name="jd" required maxLength={6000} rows={4} placeholder="Describe the fictional position and its responsibilities" /></label>
              <label>Candidate CV (optional)<select value={source} onChange={event => setSource(event.target.value)}>
                <option value="none">No CV</option>
                <option value="sample">Synthetic sample</option>
                <option value="text">Paste text</option>
                <option value="pdf">Upload PDF</option>
              </select></label>
              {source === "sample" && <p className={s.attachment}>{SAMPLE}</p>}
              {source === "text" && <label>CV text<textarea name="cv" required maxLength={12000} rows={4} /></label>}
              {source === "pdf" && <label>CV PDF (max 1 MB, 5 pages)<input name="pdf" type="file" accept=".pdf,application/pdf" required /></label>}
              <label className={s.checkbox}>
                <input type="checkbox" name="synthetic" required />
                I confirm that the job description and any CV are fictional and contain no real personal data.
              </label>
              {error && <p role="alert" className={s.notice}>{error}</p>}
              <button className={s.primaryButton} type="submit">{busy ? "Creating…" : "Create room"}</button>
            </fieldset>
          </form>
        )}
      </dialog>
    </>
  );
}
