'use client';
import { useState } from 'react';

const rounds = [
  {
    customer: 'I’m on my way out. What’s this about?',
    choices: [
      ['It’ll only take a minute. Let me explain the whole project.', 'I really can’t stop.', 'You chose the length for them. Ask whether they have time first.'],
      ['I’m Sam from the Neighbourhood Meal Project. Have you got ten seconds, or should I go?', 'Ten seconds, then. Is this about donations?', 'You named the project and gave them a genuine choice.'],
      ['When would be a better time to come back?', 'I’d rather you didn’t come back.', 'You noticed the time pressure. Introduce yourself before asking for another visit.'],
    ],
  },
  {
    customer: 'No thanks, I’m not interested.',
    choices: [
      ['Of course. Thanks for your time. Have a good day.', 'Thanks, you too.', 'You accepted the refusal and ended politely. That is a good outcome.'],
      ['Can I just ask why?', 'I’ve already said no.', 'They gave a clear answer. Thank them and leave without asking them to justify it.'],
    ],
  },
] as const;

export function QuickPractice() {
  const [step, setStep] = useState(0);
  const [answer, setAnswer] = useState<number | null>(null);
  const round = rounds[step]!;
  const choice = answer === null ? null : round.choices[answer];
  return (
    <details className="quick-practice">
      <summary>Try a doorstep conversation</summary>
      <p className="lp-fine">Two scripted examples · No account needed · Nothing saved</p>
      <div aria-live="polite">
        <p><strong>At the door · {step + 1} of 2</strong><br />“{round.customer}”</p>
        {choice ? (
          <>
            <p><strong>You</strong> “{choice[0]}”</p>
            <p><strong>Customer</strong> “{choice[1]}”</p>
            <p className="quick-tip"><strong>Coaching tip</strong><br />{choice[2]}</p>
            <button className="btn primary" onClick={() => { setStep((step + 1) % rounds.length); setAnswer(null); }}>
              {step === 0 ? 'Next doorstep' : 'Practise again'}
            </button>
          </>
        ) : (
          <div className="stack" role="group" aria-label="Choose your reply">
            {round.choices.map(([line], i) => <button className="quick-choice" key={line} onClick={() => setAnswer(i)}>{line}</button>)}
          </div>
        )}
      </div>
    </details>
  );
}
