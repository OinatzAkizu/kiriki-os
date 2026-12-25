import 'server-only';
import { AiError, type AiProvider, type GenerateParams, type GenerateResult, type ModelMessage, type ProviderConfig } from './types';

interface Chunk {
  choices?: {
    delta?: { content?: string | null; tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[] };
    finish_reason?: string | null;
  }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
}

/** Cualquier servicio con la API de Chat Completions: OpenAI, OpenRouter, Ollama, LM Studio, vLLM… */
export class OpenAiCompatibleProvider implements AiProvider {
  readonly origin: string;
  private readonly base: string;

  constructor(private readonly cfg: ProviderConfig) {
    if (!cfg.baseUrl) throw new AiError('Falta la dirección del servicio de IA.');
    this.base = cfg.baseUrl.replace(/\/+$/, '');
    this.origin = `openai:${this.base}:${cfg.model}`;
  }

  private async call(path: string, init: RequestInit): Promise<Response> {
    let res: Response;
    try {
      res = await fetch(`${this.base}${path}`, {
        ...init,
        redirect: 'error',
        headers: { 'content-type': 'application/json', ...(this.cfg.apiKey ? { authorization: `Bearer ${this.cfg.apiKey}` } : {}) },
      });
    } catch (e) {
      if (init.signal?.aborted) throw e;
      throw new AiError(`No se puede conectar con ${new URL(this.base).host}. Comprueba que el servicio está en marcha y que la dirección es correcta.`, true);
    }
    if (res.ok) return res;
    const body = (await res.text().catch(() => '')).slice(0, 300);
    if (res.status === 401 || res.status === 403) throw new AiError('El servicio de IA no acepta la clave. Revísala en Configuración.');
    if (res.status === 404) throw new AiError('El servicio de IA no encuentra ese modelo o esa dirección. Revisa ambos en Configuración.');
    if (res.status === 429) throw new AiError('Has alcanzado el límite de uso del servicio de IA. Espera un poco y reinténtalo.', true);
    throw new AiError(`El servicio de IA ha devuelto un error (${res.status}): ${body}`, res.status >= 500);
  }

  private toMessages(system: string, messages: ModelMessage[]): unknown[] {
    return [
      { role: 'system', content: system },
      ...messages.flatMap((m): unknown[] => {
        if (m.role === 'user') return [m];
        if (m.role === 'tool') return m.results.map((r) => ({ role: 'tool', tool_call_id: r.callId, content: r.isError ? `ERROR: ${r.content}` : r.content }));
        return [{
          role: 'assistant', content: m.text || null,
          ...(m.toolCalls.length ? {
            tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.input ?? {}) } })),
          } : {}),
        }];
      }),
    ];
  }

  async generate(p: GenerateParams): Promise<GenerateResult> {
    const res = await this.call('/chat/completions', {
      method: 'POST',
      signal: p.signal,
      body: JSON.stringify({
        model: this.cfg.model,
        stream: true,
        stream_options: { include_usage: true },
        messages: this.toMessages(p.system, p.messages),
        ...(p.tools.length ? { tools: p.tools.map((x) => ({ type: 'function', function: { name: x.name, description: x.description, parameters: x.schema } })) } : {}),
        ...(this.cfg.effort ? { reasoning_effort: this.cfg.effort } : {}),
      }),
    });

    let text = '';
    let finish: string | null = null;
    const calls: { id: string; name: string; args: string }[] = [];
    const usage = { input: 0, output: 0 };
    for await (const data of events(res)) {
      if (data === '[DONE]') break;
      let chunk: Chunk;
      try {
        chunk = JSON.parse(data) as Chunk;
      } catch {
        throw new AiError('El servicio de IA ha enviado una respuesta que no se puede leer.');
      }
      if (chunk.usage) {
        usage.input = chunk.usage.prompt_tokens ?? 0;
        usage.output = chunk.usage.completion_tokens ?? 0;
      }
      const choice = chunk.choices?.[0];
      if (!choice) continue;
      finish = choice.finish_reason ?? finish;
      if (choice.delta?.content) {
        text += choice.delta.content;
        p.onText(choice.delta.content);
      }
      for (const c of choice.delta?.tool_calls ?? []) {
        const slot = (calls[c.index] ??= { id: '', name: '', args: '' });
        if (c.id) slot.id = c.id;
        if (c.function?.name) slot.name += c.function.name;
        if (c.function?.arguments) slot.args += c.function.arguments;
      }
    }
    if (finish === 'length') throw new AiError('La respuesta ha superado la longitud máxima. Divide la petición en partes.');
    if (finish === 'content_filter') throw new AiError('El servicio de IA ha bloqueado esta petición con su filtro de contenido.');
    if (finish === null && !text && !calls.length) throw new AiError('El servicio de IA ha cerrado la conexión sin responder.', true);
    return {
      text, usage,
      toolCalls: calls.filter(Boolean).map((c, i) => ({ id: c.id || `call_${i}_${Date.now()}`, name: c.name, input: parseArgs(c.args) })),
    };
  }

  async listModels(): Promise<{ id: string; name: string }[]> {
    const res = await this.call('/models', { method: 'GET', signal: AbortSignal.timeout(15_000) });
    const body = (await res.json().catch(() => null)) as { data?: { id: string }[] } | null;
    if (!Array.isArray(body?.data)) throw new AiError('El servicio no ofrece una lista de modelos. Escribe el nombre del modelo a mano.');
    return body.data.map((m) => ({ id: m.id, name: m.id })).sort((a, b) => a.id.localeCompare(b.id));
  }
}

/** Si el modelo produce JSON inválido se entrega tal cual: la validación del motor se lo devolverá como error. */
function parseArgs(raw: string): unknown {
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return { INVALID_JSON: raw.slice(0, 500) };
  }
}

async function* events(res: Response): AsyncGenerator<string> {
  if (!res.body) return;
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(part, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const l of lines) if (l.startsWith('data:')) yield l.slice(5).trim();
  }
  if (buffer.startsWith('data:')) yield buffer.slice(5).trim();
}
