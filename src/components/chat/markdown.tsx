import { Fragment, type ReactNode } from 'react';

/** Markdown mínimo que solo genera elementos de React: el texto del modelo nunca se inserta como HTML. */
function inline(s: string): ReactNode[] {
  return s.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\)|(?<![\w*])\*[^*\s][^*]*\*)/g).map((p, i) => {
    if (/^`.+`$/.test(p)) return <code key={i}>{p.slice(1, -1)}</code>;
    if (/^\*\*.+\*\*$/.test(p)) return <strong key={i}>{p.slice(2, -2)}</strong>;
    if (/^\*[^*]+\*$/.test(p)) return <em key={i}>{p.slice(1, -1)}</em>;
    const l = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(p);
    // Solo enlaces internos. Los externos se muestran como texto para que un documento no pueda colar una dirección disfrazada.
    if (l) return l[2]!.startsWith('/') && !l[2]!.startsWith('//') ? <a key={i} href={l[2]} className="underline">{l[1]}</a> : <Fragment key={i}>{l[1]} ({l[2]})</Fragment>;
    return <Fragment key={i}>{p}</Fragment>;
  });
}

/** Líneas seguidas que cumplen un patrón, desde una posición. */
const run = (lines: string[], from: number, re: RegExp) => { const end = lines.findIndex((l, n) => n >= from && !re.test(l)); return lines.slice(from, end < 0 ? undefined : end); };

export function Markdown({ text }: { text: string }) {
  const out: ReactNode[] = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length;) {
    const l = lines[i]!;
    if (!l.trim()) { i += 1; continue; }
    if (l.startsWith('```')) {
      i += 1;
      const code: string[] = [];
      while (i < lines.length && !lines[i]!.startsWith('```')) { code.push(lines[i]!); i += 1; }
      i += 1;
      out.push(<pre key={i}><code>{code.join('\n')}</code></pre>);
    } else if (/^#{1,6} /.test(l)) { out.push(<h3 key={i}>{inline(l.replace(/^#+ /, ''))}</h3>); i += 1; }
    else if (/^\s*[-*•] /.test(l)) { const got = run(lines, i, /^\s*[-*•] |^\s{2,}\S/); out.push(<ul key={i}>{got.map((x, n) => <li key={n}>{inline(x.replace(/^\s*[-*•] /, ''))}</li>)}</ul>); i += got.length; }
    else if (/^\s*\d+[.)] /.test(l)) { const got = run(lines, i, /^\s*\d+[.)] /); out.push(<ol key={i} start={Number(/\d+/.exec(l)![0])}>{got.map((x, n) => <li key={n}>{inline(x.replace(/^\s*\d+[.)] /, ''))}</li>)}</ol>); i += got.length; }
    else if (/^\s*\|.+\|/.test(l)) {
      const k = i;
      const got = run(lines, i, /^\s*\|/);
      i += got.length;
      const rows = got.filter((r) => !/^[\s|:-]+$/.test(r)).map((r) => r.trim().replace(/^\||\|$/g, '').split('|'));
      out.push(<div key={k} className="overflow-x-auto"><table className="num w-full text-xs"><thead><tr>{(rows[0] ?? []).map((c, n) => <th key={n} className="py-1.5 pr-4 text-left font-[510] text-text-2">{inline(c.trim())}</th>)}</tr></thead><tbody>{rows.slice(1).map((r, n) => <tr key={n} className="border-t border-line">{r.map((c, m) => <td key={m} className="py-1.5 pr-4">{inline(c.trim())}</td>)}</tr>)}</tbody></table></div>);
    } else if (/^\s*([-*_])\1{2,}\s*$/.test(l)) { out.push(<hr key={i} className="border-line" />); i += 1; }
    else { const k = i; const p: string[] = []; do { p.push(lines[i]!); i += 1; } while (i < lines.length && lines[i]!.trim() && !/^(\s*[-*•] |\s*\d+[.)] |#{1,6} |```|\s*\|)/.test(lines[i]!)); out.push(<p key={k}>{p.map((x, n) => <Fragment key={n}>{n > 0 && <br />}{inline(x)}</Fragment>)}</p>); }
  }
  return <div className="prose-k max-w-[72ch] text-base break-words">{out}</div>;
}
