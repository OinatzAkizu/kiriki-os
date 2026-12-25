interface Page<M> { messages: M[]; /** Hay mensajes más antiguos */ more: boolean }

/** Une la última página con lo ya cargado. Si no se tocan hay un hueco: se queda solo lo reciente y se vuelve a paginar desde ahí. */
export function mergeLatest<M extends { id: string }>(loaded: Page<M>, latest: Page<M>): Page<M> {
  const at = loaded.messages.findIndex((m) => m.id === latest.messages[0]?.id);
  return at < 0 ? latest : { messages: [...loaded.messages.slice(0, at), ...latest.messages], more: loaded.more };
}
