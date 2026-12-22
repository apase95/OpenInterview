"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, ApiError, MAX_PDF_BYTES, readPdf } from "../components/api";
import s from "../components/workspace.module.css";
import nav from "../components/navbar.module.css";

type Details = { name: string; headline: string; cv: string };

export default function Profile({ email, close, saved }: {
  email: string;
  close: () => void;
  saved: (name: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const [profile, setProfile] = useState<Details>();
  const [cv, setCv] = useState("");
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
    api<Details>("/profile").then(data => {
      setProfile(data);
      setCv(data.cv);
    }).catch(() => setError("Could not load your profile. Close and retry."));
  }, []);

  function clearFile() {
    setFile(undefined);
    if (upload.current) upload.current.value = "";
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !profile) return;
    const form = new FormData(event.currentTarget);
    setError("");
    setMessage("");
    if (file && (!file.size || file.size > MAX_PDF_BYTES || !/\.pdf$/i.test(file.name))) {
      setError("Select a PDF no larger than 1 MB.");
      return;
    }
    setBusy(true);
    try {
      const updated = await api<Details>("/profile", {
        name: form.get("name"), headline: form.get("headline"),
        cv: file || cv === profile.cv ? null : cv,
        pdf: file ? await readPdf(file) : "", synthetic: form.has("synthetic"),
      });
      clearFile();
      setProfile(updated);
      setCv(updated.cv);
      saved(updated.name);
      setMessage("Profile saved.");
    } catch (e) {
      setError(e instanceof ApiError && e.status === 422 ? "Check your details and use a readable PDF of up to 5 pages." : "Unable to save. Please retry.");
    } finally { setBusy(false); }
  }

  return (
    <dialog ref={dialog} className={nav.profile} aria-labelledby="profile-heading" onClose={close}
      onCancel={event => { if (busy) event.preventDefault(); }}>
      <form className={s.formPanel} onSubmit={save} onChange={() => { setMessage(""); setError(""); }}>
        <div className={s.row}>
          <h2 id="profile-heading">My profile</h2>
          <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>Close</button>
        </div>
        <p className={nav.email}>{email}</p>
        {!profile && !error && <p role="status">Loading…</p>}
        {profile && <fieldset disabled={busy}>
          <label>Display name<input name="name" required maxLength={100} defaultValue={profile.name} /></label>
          <label>Professional headline<input name="headline" maxLength={120} placeholder="AI Engineer" defaultValue={profile.headline} /></label>
          <label>Practice CV · PDF up to 1 MB, 5 pages
            <input type="file" ref={upload} accept=".pdf,application/pdf" onChange={e => setFile(e.target.files?.[0])} />
          </label>
          {file ? <button type="button" className={s.linkButton} onClick={clearFile}>Cancel upload</button> :
            <label>CV text<textarea rows={5} maxLength={12000} value={cv} placeholder="Paste fictional skills and project experience" onChange={e => setCv(e.target.value)} /></label>}
          {!file && cv && <button className={s.linkButton} type="button" onClick={() => {setCv(""); setMessage("Save to remove your CV.");}}>Remove CV</button>}
          {(file || (cv.trim() && cv !== profile.cv)) && <label className={s.checkbox}>
            <input type="checkbox" name="synthetic" required />This CV is fictional and contains no personal data.
          </label>}
          <div className={s.formActions}>
            <span role="status">{message}</span>
            <button className={s.primaryButton}>{busy ? "Saving…" : "Save changes"}</button>
          </div>
        </fieldset>}
        {error && <p role="alert" className={s.notice}>{error}</p>}
      </form>
    </dialog>
  );
}
