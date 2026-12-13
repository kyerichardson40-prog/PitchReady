# PitchReady AI release checks

## Preview first

Apply pending migrations in version order to preview. Check the existing migration ledger for 20261203000100 before applying the recovery function. Verify 20261213000200 and 20261213000300 are present. Keep the live database separate. Verify the deployed rate card and spend limits for both models before a paid run.

Run npm run check, node scripts/calibrate.ts --strict and the PostgreSQL and browser suites. The 600 evidence checks in demo-evaluator.test.ts cover 100 synthetic transcripts with one valid and five invalid variants each. They check code behaviour only.

Try a complete practice, an interrupted practice after two rep turns, a retry without a drill, a correction and a firm refusal. Check a manager cannot open owner analytics. Check a rep never sees a stale score while rescoring. Test short and long pauses on a phone with quicker replies on and off.

## Decisions to validate in a pilot

- Customer output allows 700 tokens, evaluation 6000 and verification 900. A confirmed evaluation truncation permits one compact retry. A verifier uses a fresh request to the same model so errors may be correlated. Disagreement or verifier failure withholds the result. Watch availability, cost and latency together.
- Speech confidence below 0.72 overall or 0.86 for selected material words asks for a repeat. Missing confidence does not count as a low score. Measure both missed errors and unnecessary repeats across accents, background noise and devices. The quicker pause is 950 ms and the default remains 1850 ms. Capture still uploads at the end of a turn.
- Owner AI quality shows a rolling 30 days. The 95th percentile is per successful provider call. It excludes device recording, playback and network time outside the server. Missing costs are identified separately. Version and speech flags are prospective.
- Customer behaviour is inferred from the conversation and a stable session seed. It does not feed a numeric customer rating into the rubric. Coaching uses at most five comparable recent scored sessions with at least two observations in a skill.

## Human calibration still needed

Prepare 600 independently rated, consented or synthetic examples. Allocate 50 each to excellent, average and poor pitches, 75 to objections, 100 to misleading claims, 50 each to refusals, speech errors, instruction attacks and difficult conversations, and 75 to campaign-specific cases. Record frozen versions, expected scores or unobserved skills, exact evidence, mandatory disclosures, concerns and acceptable next steps. Have two trainers score blind and resolve differences. Keep a holdout set.

Compare the current and proposed models on identical cases with three repeats. Block rollout on fabricated evidence, encouragement to continue after a clear stop, a missed critical misrepresentation or leakage between campaigns. Review per-skill agreement, score drift, unavailable feedback, voice repeats, end-to-end delay and spend per completed session before deciding on wider release. A live comparison incurs provider costs.

## Follow-up work

Validate live thresholds before introducing streaming transcription or automatic interruption. Test disconnections, speech overlap, echo and duplicate billing. Add active alerts once an owner destination and baseline are established. Until then inspect the owner dashboard. For rollback restore the previous app build and review database functions separately.
