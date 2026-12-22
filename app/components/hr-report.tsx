import s from "./workspace.module.css";

const sections = ["summary", "skills", "experience", "strengths", "gaps"] as const;
export type Report = Record<(typeof sections)[number], { text: string; turn: number }[]>;
export type Turn = { question: string; answer: string };

export function InterviewReport({ id, report, language, turns }: {
  id: string; report: Report; language: string; turns: Turn[];
}) {
  const turnId = (turn: number) => `room-${id}-turn-${turn}`;
  return (
    <details className={s.disclosure}>
      <summary>Review report</summary>
      <p>Check each finding against the interview. Missing evidence does not imply low ability.</p>
      {sections.map((section) => (
        <section key={section}>
          <h4>{section[0].toUpperCase() + section.slice(1)}</h4>
          {!report[section].length && <p>No findings.</p>}
          {report[section].map(({ text, turn }, index) => (
            <p className={s.preserve} key={index}>
              {text}{" "}
              {turns[turn - 1] ? <a className={s.linkButton} href={`#${turnId(turn)}`}>Turn {turn}</a> : <small>Missing evidence</small>}
            </p>
          ))}
        </section>
      ))}
      <h4>Interview transcript</h4>
      {!turns.length && <p>No turns recorded.</p>}
      {turns.map(({ question, answer }, index) => (
        <div key={index} className={s.transcript} id={turnId(index + 1)} tabIndex={-1}>
          <small>Turn {index + 1}</small>
          <p lang={language} className={s.preserve}><strong>{question}</strong></p>
          <p lang={language} className={s.preserve}>{answer}</p>
        </div>
      ))}
    </details>
  );
}
