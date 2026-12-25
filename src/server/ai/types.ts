/** Contrato neutral entre el motor de agentes y cualquier proveedor de IA. */
export interface ToolSpec { name: string; description: string; schema: Record<string, unknown> }
export interface ToolCall { id: string; name: string; input: unknown }
export interface ToolResult { callId: string; name: string; content: string; isError?: boolean }

export type ModelMessage =
  | { role: 'user'; content: string }
  | {
    role: 'assistant'; text: string; toolCalls: ToolCall[];
    /** Respuesta original del proveedor. Solo se reenvía al mismo proveedor y modelo. */
    raw?: { origin: string; content: unknown };
  }
  | { role: 'tool'; results: ToolResult[] };

export interface GenerateParams {
  system: string;
  messages: ModelMessage[];
  tools: ToolSpec[];
  signal: AbortSignal;
  onText: (delta: string) => void;
}
export interface GenerateResult {
  text: string;
  toolCalls: ToolCall[];
  raw?: { origin: string; content: unknown };
  usage: { input: number; output: number };
}
export interface ProviderConfig { kind: string; model: string; apiKey: string | null; baseUrl: string | null; effort: string | null }

export interface AiProvider {
  readonly origin: string;
  generate(p: GenerateParams): Promise<GenerateResult>;
  listModels(): Promise<{ id: string; name: string }[]>;
}

/** Fallo del proveedor con un mensaje que el usuario puede entender y resolver. */
export class AiError extends Error {
  /** `retryable`: fallo pasajero (red, saturación). Repetir la misma llamada puede funcionar. */
  constructor(message: string, public readonly retryable = false) {
    super(message);
    this.name = 'AiError';
  }
}
