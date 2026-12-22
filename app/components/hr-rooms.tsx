"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, careers } from "./api";
import s from "./workspace.module.css";

const SAMPLE = "Fictional candidate: Two years building a support dashboard. Implemented ticket search, wrote automated tests and worked with designers to improve accessibility.";
const MAX_PDF_BYTES = 1024 * 1024;

export function RoomLink({ id }: { id: string }) {
  const path = `/rooms/${encodeURIComponent(id)}`;
  return <a className={s.linkButton} href={path}>{path}</a>;
}

function readPdf(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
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

export function RoomForm({ campaigns }: { campaigns: string[] }) {
  const router = useRouter();
  const [source, setSource] = useState("none");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const text = (key: string) => String(data.get(key) ?? "").trim();
    const file = data.get("pdf");
    setCreated("");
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
        campaign_id: text("campaign_id"), role_id: text("role_id"), title: text("title"),
        email: text("email"), jd: text("jd"), language: text("language"), synthetic: data.has("synthetic"),
        cv: source === "sample" ? SAMPLE : text("cv"),
        pdf: file instanceof File ? await readPdf(file) : "",
      });
      setCreated(room.id);
      form.reset();
      setSource("none");
      router.refresh();
    } catch (error) {
      setError(creationError(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={s.formPanel} onSubmit={submit}>
      <fieldset disabled={busy}>
        <div className={s.formGrid}>
          <label>Granted campaign<select name="campaign_id" required>
            {campaigns.map((id) => <option key={id} value={id}>{id}</option>)}
          </select></label>
          <label>Role<select name="role_id" required>
            {careers.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select></label>
        </div>
        <label>Position title<input name="title" required maxLength={100} placeholder="e.g. Frontend engineer" /></label>
        <label>Job description<textarea name="jd" required maxLength={6000} rows={4} placeholder="Describe the fictional position and its responsibilities" /></label>
        <label>Verified candidate email<input type="email" name="email" required maxLength={320} placeholder="candidate@example.com" /></label>
        <div className={s.formGrid}>
          <label>Interview language<select name="language" required>
            <option value="en">English</option><option value="vi">Vietnamese</option>
          </select></label>
          <label>Candidate CV (optional)<select value={source} onChange={(event) => setSource(event.target.value)}>
            <option value="none">No CV</option>
            <option value="sample">Synthetic sample</option>
            <option value="text">Paste text</option>
            <option value="pdf">Upload PDF</option>
          </select></label>
        </div>
        {source === "sample" && <p className={s.attachment}>{SAMPLE}</p>}
        {source === "text" && <label>CV text<textarea name="cv" required maxLength={12000} rows={4} /></label>}
        {source === "pdf" && <label>CV PDF (max 1 MB, 5 pages)<input name="pdf" type="file" accept=".pdf,application/pdf" required /></label>}
        <label className={s.checkbox}>
          <input type="checkbox" name="synthetic" required />
          I confirm that the job description and any CV are fictional and contain no real personal data.
        </label>
        <button className={s.primaryButton} type="submit">{busy ? "Creating…" : "Create room"}</button>
      </fieldset>
      {error && <p role="alert" className={s.notice}>{error}</p>}
      {created && <p role="status" className={s.success}>Room created. Share this link with the candidate: <RoomLink id={created} /></p>}
    </form>
  );
}
