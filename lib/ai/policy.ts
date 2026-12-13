/** Shared by the adapter and cost reservation. Never raise one without the other. */
export const OUTPUT_TOKENS = { resident: 700, evaluate: 6000, verify: 900 } as const;
export const EVALUATION_CALL_MS = 45_000;
