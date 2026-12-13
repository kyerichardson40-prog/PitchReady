import type { CampaignPack, DrillKey, EvaluationResult, RubricVersion, Scenario, ScenarioKey } from '../../lib/domain/types.ts';
import type { TranscriptTurn } from '../../lib/domain/transcript.ts';

export interface ProviderUsage {
  reviewRequired?: boolean; recovered?: boolean;
  provider: 'anthropic' | 'deepgram' | 'mock';
  model: string | null;
  requestId: string | null;
  inputTokens?: number;
  outputTokens?: number;
  audioSeconds?: number;
  characters?: number;
  /** Never fabricate: 'unknown' when the provider did not report usage. */
  costStatus: 'reconciled' | 'unknown';
  actualCostMinor: number | null;
}

/** failed = provider answered with an error (safe to retry later); uncertain = may have been accepted (do not blindly retry). */
export class ProviderError extends Error {
  kind: 'failed' | 'uncertain'; code: string; usage: ProviderUsage | null;
  /** For a truncated reply: the text produced before the limit, so a caller can keep what is usable. */
  partial?: string;
  constructor(kind: 'failed' | 'uncertain', code: string, message: string, usage: ProviderUsage | null = null, partial?: string) {
    super(message); this.kind = kind; this.code = code; this.usage = usage;
    if (partial !== undefined) this.partial = partial;
  }
}

export interface ResidentContext {
  sessionId?: string;
  scenario: Pick<Scenario, 'key' | 'persona' | 'opener' | 'objection' | 'goal' | 'allowedEnding' | 'behaviour'>;
  drillKey: DrillKey | null;
  campaign: CampaignPack;
  transcript: TranscriptTurn[];
  /** How many replies the rep has left in this session (lets the customer pace towards an ending). */
  repliesLeft?: number;
  operationId: string;
}

export interface EvaluationContext {
  scenarioKey: ScenarioKey;
  drillKey: DrillKey | null;
  scenario: Record<string, unknown>;
  campaign: CampaignPack;
  rubric: Pick<RubricVersion, 'version' | 'promptVersion' | 'dimensions'>;
  transcript: TranscriptTurn[];
  transcriptRevision: number;
  operationId: string;
  compact?: boolean;
  repair?: { previousOutput: unknown; errors: string[] };
}

export interface SpeechToText {
  readonly model: string;
  transcribe(input: { audio: Uint8Array; mimeType: string; operationId: string }): Promise<{ text: string; durationSeconds?: number; usage: ProviderUsage }>;
}
export interface ResidentModel {
  readonly model: string;
  reply(input: ResidentContext): Promise<{ utterance: string; endConversation: boolean; reason: string | null; usage: ProviderUsage }>;
  /** Same as reply, but calls onText with the utterance written so far while the model is still writing. */
  replyStream?(input: ResidentContext, onText: (utteranceSoFar: string) => void): Promise<{ utterance: string; endConversation: boolean; reason: string | null; usage: ProviderUsage }>;
}
export interface TextToSpeech {
  readonly model: string;
  speak(input: { text: string; operationId: string }): Promise<{ audio: Uint8Array; mimeType: string; usage: ProviderUsage }>;
}
export interface Evaluator {
  verify?(input: EvaluationContext, candidate: unknown): Promise<{ accepted: boolean; usage: ProviderUsage }>;
  readonly model: string;
  readonly kind: 'mock' | 'anthropic';
  evaluate(input: EvaluationContext): Promise<{ result: unknown; usage: ProviderUsage }>;
}
export type { EvaluationResult };
