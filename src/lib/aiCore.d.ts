// @generated from E:\CODING\_shared\aiCore.d.ts — JANGAN edit di repo ini!
// Edit master di E:\CODING\_shared\ lalu jalankan: node E:\CODING\_shared\sync.mjs
export type AiErrorCode =
  | 'QUOTA_EXHAUSTED'
  | 'MODEL_BUSY'
  | 'TIMEOUT'
  | 'MODEL_GONE'
  | 'AUTH_INVALID'
  | 'NETWORK_OFFLINE'
  | 'OUT_OF_SCOPE'
  | 'UNREADABLE'
  | 'UNKNOWN';

export interface ModelChainEntry {
  model: string;
  thinkingLevel: 'minimal' | 'low' | 'medium' | 'high' | null;
}

export declare const GEMINI_MODEL_CHAINS: {
  fast: ModelChainEntry[];
  chat: ModelChainEntry[];
};

export declare function clearKeyCooldowns(): void;

export declare function classifyAiError(
  status: number | null | undefined,
  message?: string,
): {
  code: AiErrorCode;
  retryable: boolean;
  skipModel: boolean;
  cooldownKeyMs: number;
};

export declare function humanizeAiError(
  errOrCode: unknown,
  opts?: { context?: 'photo' | 'text' | 'lab' | 'receipt' | 'floorplan'; savedToInbox?: boolean },
): string;

export interface CallGeminiSmartOptions {
  keys?: string[];
  priorityKeys?: string[];
  contents: unknown[];
  systemInstruction?: string;
  chain?: Array<ModelChainEntry | string>;
  responseMimeType?: string | null;
  responseSchema?: unknown;
  tools?: unknown;
  generationConfig?: Record<string, unknown>;
  perAttemptTimeoutMs?: number;
  totalBudgetMs?: number;
  signal?: AbortSignal | null;
  fetchImpl?: typeof fetch;
}

export interface CallGeminiSmartResult {
  text: string;
  model: string;
  latencyMs: number;
  usage: {
    in: number;
    out: number;
    think: number;
    total: number;
  };
}

export declare function callGeminiSmart(options: CallGeminiSmartOptions): Promise<CallGeminiSmartResult>;
