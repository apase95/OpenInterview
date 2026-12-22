"use client";

import { useEffect, useRef, useState } from "react";
import {
  api,
  ApiError,
  interviewDeadline,
  formatInterviewDetails,
  InterviewDetails,
} from "./api";
import { ErrorNotice, errorText } from "./candidate-common";
import { supportsVoice, voiceTurn } from "./interview-voice";
import s from "./workspace.module.css";

const cvLabels = { jd: "Use job description only", profile: "Use my profile CV", room: "Use the room CV" };
type CvSource = keyof typeof cvLabels;

type Interview = InterviewDetails & {
  cv_sources: CvSource[];
  cv_source: CvSource | null;
  title: string;
  deadline: string | null;
  server_time: string;
  expired: boolean;
  turns: { question: string; answer: string }[];
  question: string | null;
  complete: boolean;
  voice_remaining: number;
  ai_remaining: number;
};

const voiceStatus = {
  reserving: "Reserving one spoken answer…",
  speaking: "Reading the question. Your microphone will turn on next.",
  listening: "Listening for your answer…",
  review: "Review and edit your transcript before confirming it.",
  unavailable:
    "Voice is unavailable for this question. Type your answer instead.",
  text: "",
};

export function watchInterviewDeadline(
  deadline: number,
  update: (time: number) => void,
  expire: () => void,
) {
  let timer: number;
  function tick() {
    window.clearTimeout(timer);
    const time = Date.now();
    const left = deadline - time;
    update(time);
    if (left <= 0) expire();
    else timer = window.setTimeout(tick, left % 1000 || 1000);
  }
  tick();
  document.addEventListener("visibilitychange", tick);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", tick);
  };
}

export function InterviewConversation({
  id,
  end,
}: {
  id: string;
  end: () => void;
}) {
  const path = `/interviews/${encodeURIComponent(id)}`;
  const [interview, setInterview] = useState<Interview | null>(null);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [answer, setAnswer] = useState("");
  const [cvSource, setCvSource] = useState<CvSource>("jd");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [voice, setVoice] = useState<keyof typeof voiceStatus>("text");
  const controller = useRef<AbortController | null>(null);

  function receiveInterview(data: Interview) {
    setInterview(data);
    if (data.deadline && !data.complete) {
      const nextDeadline = interviewDeadline(data.deadline, data.server_time);
      setDeadline((previous) =>
        Math.min(previous ?? nextDeadline, nextDeadline),
      );
      setNow(Date.now());
    } else {
      setDeadline(null);
    }
  }

  function expireInterview() {
    setInterview((current) => current && { ...current, expired: true });
  }

  function cancelVoice() {
    controller.current?.abort();
    controller.current = null;
    setVoice("unavailable");
  }

  useEffect(() => {
    let active = true;
    api<Interview>(path)
      .then((data) => {
        if (active) receiveInterview(data);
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

  const expired = interview?.expired || (deadline !== null && now >= deadline);
  const seconds =
    deadline === null || expired ? 0 : Math.ceil((deadline - now) / 1000);
  useEffect(() => {
    if (deadline === null || expired) return;
    return watchInterviewDeadline(deadline, setNow, () =>
      controller.current?.abort(),
    );
  }, [deadline, expired]);

  // A background tab can resume with a click before the next timer callback.
  function outOfTime() {
    return expired || (deadline !== null && Date.now() >= deadline);
  }

  const index = interview?.turns.length ?? 0;
  const starting =
    index === 0 && interview?.question === null && deadline === null;
  const recording = ["reserving", "speaking", "listening"].includes(voice);
  const canSend =
    !expired &&
    !saving &&
    !recording &&
    (starting || (!!answer.trim() && answer.length <= 2000));

  async function submit() {
    if (!interview || interview.complete || !canSend || outOfTime()) return;
    setSaving(true);
    setError("");
    try {
      const data = await api<Interview>(path, {
        index,
        answer: starting ? "" : answer.trim(),
        ...(starting ? { cv_source: cvSource } : {}),
        consent: true,
        voice: voice === "review",
      });
      receiveInterview(data);
      setAnswer("");
      setVoice("text");
    } catch (e) {
      if (e instanceof ApiError && e.status === 410) return expireInterview();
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
      deadline === null ||
      outOfTime() ||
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
        deadline,
        (remaining, nextDeadline) => {
          setDeadline(nextDeadline);
          setInterview({ ...interview, voice_remaining: remaining });
          setVoice("speaking");
        },
        () => setVoice("listening"),
      );
      if (!turn.signal.aborted && !outOfTime()) {
        setAnswer(transcript);
        setVoice("review");
      }
    } catch (e) {
      if (turn.signal.aborted) return;
      if (e instanceof ApiError && e.status === 410) return expireInterview();
      setVoice("unavailable");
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
          {deadline === null ? (
            <span className={s.eyebrow}>AI INTERVIEW</span>
          ) : (
            <strong className={s.countdown} role="timer">
              Time left {String(Math.floor(seconds / 60)).padStart(2, "0")}:
              {String(seconds % 60).padStart(2, "0")}
            </strong>
          )}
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
        <ErrorNotice error={expired ? "" : error} />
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
              {formatInterviewDetails(interview)} · AI-generated questions left:{" "}
              {interview.ai_remaining} · Spoken answers left (Voice):{" "}
              {interview.voice_remaining}
            </p>
            {expired ? (
              <p className={s.notice} role="status">
                Time’s up. You can’t send more answers. Select End interview to
                leave.
              </p>
            ) : interview.complete ? (
              <p className={s.success} role="status">
                Interview complete. Your answers are saved. Select End interview
                to leave.
              </p>
            ) : (
              <section className={s.formPanel}>
                {starting && (
                  <strong>
                    Select Start interview to begin. The timer keeps running if
                    you refresh or close this tab.
                  </strong>
                )}
                <p>
                  Use synthetic answers only. Do not include personal or
                  confidential information. By continuing, you agree that
                  answers are stored for HR review and may be sent to Gemini if
                  enabled.
                </p>
                {starting && <label>Context for the first technical question
                  <select value={cvSource} onChange={e => setCvSource(e.target.value as CvSource)}>
                    {(interview.cv_sources ?? ["jd"]).map(source => <option key={source} value={source}>{cvLabels[source]}</option>)}
                  </select>
                </label>}
                {!starting && interview.cv_source && <p>Question context: {cvLabels[interview.cv_source]}</p>}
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
                            Voice uses one spoken answer, even if you cancel.
                            Your browser’s speech provider may process question
                            text and microphone audio. The browser reads the
                            question, then listens once. Review the transcript
                            before sending.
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
