"use client";

import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";
import { ErrorNotice, errorText } from "./candidate-common";
import { supportsVoice, voiceTurn } from "./interview-voice";
import s from "./workspace.module.css";

type Interview = {
  title: string;
  language: "en" | "vi";
  turns: { question: string; answer: string }[];
  question: string | null;
  complete: boolean;
  voice_remaining: number;
  ai_remaining: number;
};

const voiceStatus = {
  reserving: "Reserving one Voice turn…",
  speaking: "Reading the question. Your microphone will turn on next.",
  listening: "Listening for your answer…",
  review: "Review and edit your transcript before confirming it.",
  unavailable:
    "Voice is unavailable for this question. Type your answer instead.",
  text: "",
};

export function InterviewConversation({
  id,
  end,
}: {
  id: string;
  end: () => void;
}) {
  const path = `/interviews/${encodeURIComponent(id)}`;
  const [interview, setInterview] = useState<Interview | null>(null);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [voice, setVoice] = useState<keyof typeof voiceStatus>("text");
  const controller = useRef<AbortController | null>(null);

  function cancelVoice() {
    controller.current?.abort();
    controller.current = null;
    setVoice("unavailable");
  }

  useEffect(() => {
    let active = true;
    api<Interview>(path)
      .then((data) => {
        if (active) setInterview(data);
      })
      .catch((e) => {
        if (active) setError(errorText(e));
      });
    const leave = () => {
      if (controller.current) cancelVoice();
    };
    window.addEventListener("pagehide", leave);
    return () => {
      active = false;
      window.removeEventListener("pagehide", leave);
      controller.current?.abort();
    };
  }, [path]);

  const index = interview?.turns.length ?? 0;
  const starting = index === 0 && interview?.question === null;
  const recording = ["reserving", "speaking", "listening"].includes(voice);
  const canSend =
    !saving &&
    !recording &&
    (starting || (!!answer.trim() && answer.length <= 2000));

  async function submit() {
    if (!interview || interview.complete || !canSend) return;
    setSaving(true);
    setError("");
    try {
      const data = await api<Interview>(path, {
        index,
        answer: starting ? "" : answer.trim(),
        consent: true,
        voice: voice === "review",
      });
      setInterview(data);
      setAnswer("");
      setVoice("text");
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 409
          ? "The interview has changed. Refresh to see the latest question."
          : errorText(e),
      );
    } finally {
      setSaving(false);
    }
  }

  async function startVoice() {
    if (
      !interview?.question ||
      controller.current ||
      saving ||
      answer ||
      interview.voice_remaining <= 0 ||
      voice !== "text"
    )
      return;
    const turn = new AbortController();
    controller.current = turn;
    setVoice("reserving");
    setError("");
    try {
      const transcript = await voiceTurn(
        path,
        index,
        interview.question,
        interview.language,
        turn.signal,
        (remaining) => {
          setInterview({ ...interview, voice_remaining: remaining });
          setVoice("speaking");
        },
        () => setVoice("listening"),
      );
      if (!turn.signal.aborted) {
        setAnswer(transcript);
        setVoice("review");
      }
    } catch {
      if (!turn.signal.aborted) setVoice("unavailable");
    } finally {
      if (controller.current === turn) controller.current = null;
    }
  }

  return (
    <div className={s.root}>
      <main
        className={s.main}
        style={{ maxWidth: 760, overflowWrap: "anywhere" }}
      >
        <div className={s.row}>
          <span className={s.eyebrow}>AI INTERVIEW</span>
          <button
            className={s.outlineButton}
            onClick={() => {
              cancelVoice();
              end();
            }}
          >
            End interview
          </button>
        </div>
        <ErrorNotice error={error} />
        {!interview &&
          (error ? (
            <button
              className={s.outlineButton}
              onClick={() => location.reload()}
            >
              Retry
            </button>
          ) : (
            <p role="status">Loading interview…</p>
          ))}
        {interview && (
          <>
            <h1 lang={interview.language}>{interview.title}</h1>
            <p>
              {interview.language === "vi" ? "Vietnamese" : "English"} · AI
              turns left: {interview.ai_remaining} · Voice turns left:{" "}
              {interview.voice_remaining}
            </p>
            {interview.complete ? (
              <p className={s.success} role="status">
                Interview complete. Your answers are saved. Select End interview
                to leave.
              </p>
            ) : (
              <section className={s.formPanel}>
                <p>
                  Use synthetic answers only. Do not include personal or
                  confidential information. By continuing, you agree that
                  answers are stored for HR review and may be sent to Gemini if
                  enabled.
                </p>
                {interview.question && (
                  <>
                    <h2 aria-live="polite" lang={interview.language}>
                      {interview.question}
                    </h2>
                    <p role="status">{voiceStatus[voice]}</p>
                    <label>
                      {voice === "review" ? "Your transcript" : "Your answer"} (
                      {answer.length}/2000)
                      <textarea
                        rows={6}
                        lang={interview.language}
                        value={answer}
                        maxLength={2000}
                        disabled={saving || recording}
                        onChange={(e) => setAnswer(e.target.value)}
                      />
                    </label>
                    {answer.length > 2000 && (
                      <p role="alert">
                        Shorten your transcript to 2000 characters.
                      </p>
                    )}
                    {voice === "text" &&
                      interview.voice_remaining > 0 &&
                      (supportsVoice() ? (
                        <div className={s.disclosure}>
                          <p>
                            Optional Voice uses one turn. Your browser’s speech
                            provider may process question text and microphone
                            audio. After reading the question aloud, the browser
                            listens once. You can edit the transcript before
                            sending it.
                          </p>
                          <button
                            className={s.outlineButton}
                            disabled={saving || !!answer}
                            onClick={startVoice}
                          >
                            I agree · Use Voice for this question
                          </button>
                        </div>
                      ) : (
                        <p>
                          Voice is not supported in this browser. Type your
                          answer instead.
                        </p>
                      ))}
                    {voice === "review" && (
                      <button
                        className={s.outlineButton}
                        disabled={saving}
                        onClick={() => {
                          setAnswer("");
                          setVoice("unavailable");
                        }}
                      >
                        Discard transcript and type instead
                      </button>
                    )}
                    {recording && (
                      <button className={s.outlineButton} onClick={cancelVoice}>
                        Cancel Voice
                      </button>
                    )}
                  </>
                )}
                <button
                  className={s.primaryButton}
                  disabled={!canSend}
                  onClick={submit}
                >
                  {saving
                    ? "Please wait…"
                    : starting
                      ? "I agree · Start interview"
                      : voice === "review"
                        ? "Confirm and send transcript"
                        : "Send answer"}
                </button>
              </section>
            )}
            {index > 0 && (
              <details className={s.disclosure}>
                <summary>Previous answers ({index})</summary>
                {interview.turns.map((turn, i) => (
                  <div
                    key={i}
                    className={s.transcript}
                    lang={interview.language}
                  >
                    <strong>{turn.question}</strong>
                    <p className={s.preserve}>{turn.answer}</p>
                  </div>
                ))}
              </details>
            )}
          </>
        )}
      </main>
    </div>
  );
}
