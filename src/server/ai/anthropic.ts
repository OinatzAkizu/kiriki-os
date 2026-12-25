import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { AiError, type AiProvider, type GenerateParams, type GenerateResult, type ModelMessage, type ProviderConfig } from './types';

const MAX_TOKENS = 16_000;

export class AnthropicProvider implements AiProvider {
  readonly origin: string;
  private readonly client: Anthropic;

  constructor(private readonly cfg: ProviderConfig) {
    if (!cfg.apiKey) throw new AiError('Falta la clave de API de Anthropic. Añádela en Configuración → Proveedores de IA.');
    this.origin = `anthropic:${cfg.model}`;
    // authToken: null evita que el SDK recoja credenciales del entorno del servidor.
    this.client = new Anthropic({ apiKey: cfg.apiKey, authToken: null, baseURL: cfg.baseUrl ?? 'https://api.anthropic.com' });
  }

  private toMessages(messages: ModelMessage[]): Anthropic.MessageParam[] {
    return messages.map((m): Anthropic.MessageParam => {
      if (m.role === 'user') return { role: 'user', content: m.content };
      if (m.role === 'tool') {
        return {
          role: 'user',
          content: m.results.map((r) => ({ type: 'tool_result' as const, tool_use_id: r.callId, content: r.content, is_error: r.isError ?? false })),
        };
      }
      // Los bloques de razonamiento se devuelven intactos, pero solo al modelo que los produjo.
      if (m.raw?.origin === this.origin) return { role: 'assistant', content: m.raw.content as Anthropic.ContentBlockParam[] };
      return {
        role: 'assistant',
        content: [
          ...(m.text ? [{ type: 'text' as const, text: m.text }] : []),
          ...m.toolCalls.map((c) => ({ type: 'tool_use' as const, id: c.id, name: c.name, input: c.input })),
        ],
      };
    });
  }

  async generate(p: GenerateParams): Promise<GenerateResult> {
    try {
      const stream = this.client.messages.stream({
        model: this.cfg.model,
        max_tokens: MAX_TOKENS,
        system: p.system,
        cache_control: { type: 'ephemeral' },
        messages: this.toMessages(p.messages),
        tools: p.tools.map((x) => ({ name: x.name, description: x.description, input_schema: x.schema as Anthropic.Tool.InputSchema })),
        ...(this.cfg.effort ? { output_config: { effort: this.cfg.effort as 'low' | 'medium' | 'high' } } : {}),
      }, { signal: p.signal });
      stream.on('text', (d) => p.onText(d));
      const msg = await stream.finalMessage();

      const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      if (msg.stop_reason === 'refusal') throw new AiError('El modelo ha rechazado responder a esta petición por sus normas de seguridad.');
      if (msg.stop_reason === 'max_tokens') throw new AiError('La respuesta ha superado la longitud máxima. Divide la petición en partes.');
      const toolCalls = msg.stop_reason === 'tool_use'
        ? msg.content.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, name: b.name, input: b.input }))
        : [];
      const u = msg.usage;
      return {
        text, toolCalls, raw: { origin: this.origin, content: msg.content },
        usage: { input: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), output: u.output_tokens },
      };
    } catch (e) {
      throw translate(e, p.signal);
    }
  }

  async listModels(): Promise<{ id: string; name: string }[]> {
    try {
      const out: { id: string; name: string }[] = [];
      for await (const m of this.client.models.list({ limit: 100 })) out.push({ id: m.id, name: m.display_name });
      return out;
    } catch (e) {
      throw translate(e);
    }
  }
}

function translate(e: unknown, signal?: AbortSignal): unknown {
  if (signal?.aborted || e instanceof AiError) return e;
  if (e instanceof Anthropic.AuthenticationError) return new AiError('Anthropic no acepta la clave de API. Revísala en Configuración.');
  if (e instanceof Anthropic.PermissionDeniedError) return new AiError('La clave de Anthropic no tiene permiso para usar este modelo.');
  if (e instanceof Anthropic.NotFoundError) return new AiError('Anthropic no reconoce este modelo. Elige otro en Configuración.');
  if (e instanceof Anthropic.RateLimitError) return new AiError('Has alcanzado el límite de uso de Anthropic. Espera un poco y reinténtalo.', true);
  if (e instanceof Anthropic.APIConnectionError) return new AiError('No se puede conectar con Anthropic. Comprueba la conexión del servidor.', true);
  if (e instanceof Anthropic.APIError) return new AiError(`Anthropic ha devuelto un error (${e.status ?? 'sin código'}): ${e.message.slice(0, 300)}`, (e.status ?? 0) >= 500);
  return e;
}
