"use client";

import { useRef } from "react";

export function Invitation() {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button className="button secondary" onClick={() => dialog.current?.showModal()}>
        I have an invitation
      </button>
      <dialog ref={dialog} className="invitation" aria-labelledby="invite-title">
        <h2 id="invite-title">Open your invitation</h2>
        <form onSubmit={(event) => {
          event.preventDefault();
          const input = event.currentTarget.elements.namedItem("link") as HTMLInputElement;
          try {
            const url = new URL(input.value.trim(), location.origin);
            if (url.origin === location.origin && /^\/rooms\/[\w-]{3,80}$/.test(url.pathname)) {
              location.assign(url.pathname);
              return;
            }
          } catch { /* Show the same validation message for malformed links. */ }
          input.setCustomValidity("Enter a room link from this OpenInterview site.");
          input.reportValidity();
        }}>
          <label>Room link<input name="link" placeholder="/rooms/…" required autoFocus onChange={e => e.target.setCustomValidity("")} /></label>
          <div className="actions">
            <button type="button" className="button secondary" onClick={() => dialog.current?.close()}>Cancel</button>
            <button className="button primary">Open room</button>
          </div>
        </form>
        <a href="/roles">Find my assigned rooms</a>
      </dialog>
    </>
  );
}
