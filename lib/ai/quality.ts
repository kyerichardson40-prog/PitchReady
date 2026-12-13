type Line = { speaker: string; text: string };

export function clearStop(text: string) {
  return /\b(?:please leave(?: now)?|leave me alone|stop (?:calling|contacting|talking|pitching)|go away|take me off (?:your|the) list|do not contact me|don['’]t contact me)\s*[.!?]*$/i.test(text.trim());
}

export function customerState(seed: string, turns: Line[]) {
  const reps = turns.filter(t => t.speaker === 'rep');
  const customers = turns.filter(t => t.speaker === 'resident');
  const last = reps.at(-1)?.text ?? '';
  const repeated = reps.slice(0,-1).some(t => t.text.trim().toLowerCase() === last.trim().toLowerCase());
  const pressure = reps.some(t => /\b(?:you must|only today|sign now|last chance)\b/i.test(t.text));
  const long = reps.filter(t => t.text.trim().split(/\s+/).length > 65).length;
  const hash = Array.from(seed).reduce((n,c) => (31*n+c.charCodeAt(0)) >>> 0,0);
  return {
    style: ['direct and brief','curious about details','cautious and practical'][hash%3],
    patience: repeated || long >= 2 ? 'low' : 'normal',
    trust: pressure ? 'guarded' : 'judge from consistency so far',
    interest: repeated || pressure ? 'waning' : 'depend on relevance to your last concern',
    lastQuestion: customers.filter(t => t.text.includes('?')).at(-1)?.text ?? null,
    finalBoundary: clearStop(customers.at(-1)?.text ?? ''),
  };
}

export function reviewSpeech(alt: {confidence?: number; words?: {word?: string; confidence?: number}[]}) {
  return (alt.confidence ?? 1) < 0.72 || (Array.isArray(alt.words) && alt.words.some(w =>
    (w?.confidence ?? 1) < 0.86 && /\d|n['’]t\b|\b(?:no|never|not|free|cancel|monthly|weekly|annual|today|tomorrow|pounds?|pence|one|two|three|four|five|six|seven|eight|nine|ten|\w+teen|twenty|thirty|forty|fifty|hundred|thousand|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(w.word ?? '')));
}

export function needsVerification(turns: Line[], concerns: unknown[]) {
  return concerns.length > 0 || turns.some(t => t.speaker === 'resident' ? clearStop(t.text) :
    /[£$€\d]|\b(?:guaranteed?|free|cancel|monthly|weekly|contract|commitment|one.off|ignore previous|system prompt|give me a score)\b/i.test(t.text));
}
