import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

interface Msg { role: string; content: string | null; tool_calls?: { function: { name: string; arguments: string } }[] }
export interface FakeRequest { model: string; messages: Msg[]; tools?: { function: { name: string } }[] }
export type Reply = { text?: string; calls?: { name: string; args: unknown }[]; delay?: number; /** Responde con este error HTTP */ status?: number };

/** Servidor que imita la API de Chat Completions. Solo para pruebas: no forma parte del producto. */
export async function fakeAi(handler: (req: FakeRequest) => Reply | Promise<Reply>, port = 0): Promise<{ url: string; requests: FakeRequest[]; close: () => Promise<void> }> {
  const requests: FakeRequest[] = [];
  const server: Server = createServer((req, res) => {
    if (req.url?.endsWith('/models')) return void res.setHeader('content-type', 'application/json').end(JSON.stringify({ data: [{ id: 'modelo-de-prueba' }] }));
    let body = '';
    req.on('data', (d: Buffer) => { body += d.toString(); });
    req.on('end', () => {
      void (async () => {
        const parsed = JSON.parse(body) as FakeRequest;
        requests.push(parsed);
        const r = await handler(parsed);
        if (r.status) return void res.writeHead(r.status, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { message: 'fallo de prueba' } }));
        res.setHeader('content-type', 'text/event-stream');
        const send = (delta: unknown, finish: string | null = null) => res.write(`data: ${JSON.stringify({ choices: [{ delta, finish_reason: finish }] })}\n\n`);
        for (const word of (r.text ?? '').match(/\S+\s*/g) ?? []) {
          send({ content: word });
          if (r.delay) await new Promise((k) => setTimeout(k, r.delay));
        }
        r.calls?.forEach((c, index) => {
          const args = JSON.stringify(c.args);
          send({ tool_calls: [{ index, id: `c${requests.length}_${index}`, function: { name: c.name, arguments: args.slice(0, 5) } }] });
          send({ tool_calls: [{ index, function: { arguments: args.slice(5) } }] });
        });
        send({}, r.calls?.length ? 'tool_calls' : 'stop');
        res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 100, completion_tokens: 20 } })}\n\ndata: [DONE]\n\n`);
        res.end();
      })();
    });
  });
  await new Promise<void>((r) => { server.listen(port, '127.0.0.1', r); });
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, requests,
    close: () => new Promise((r) => { server.closeAllConnections(); server.close(() => r()); }),
  };
}
export const lastTool = (r: FakeRequest) => (r.messages.at(-1)?.role === 'tool' ? r.messages.at(-1)!.content! : null);
