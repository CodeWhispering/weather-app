/**
 * Cache com prazo de validade sobre o localStorage.
 *
 * Entradas vencidas não são apagadas na leitura: `get` as devolve com
 * `fresh: false`, para que o app mostre a última previsão conhecida
 * (com aviso) quando estiver sem internet.
 */
export function createCache({ storage = globalThis.localStorage, prefix = 'nimbo:cache:', now = () => Date.now() } = {}) {
  return {
    get(key, ttlMs) {
      try {
        const raw = storage?.getItem(prefix + key);
        if (!raw) return null;
        const entry = JSON.parse(raw);
        if (!entry || typeof entry.savedAt !== 'number' || !('value' in entry)) return null;
        return { value: entry.value, savedAt: entry.savedAt, fresh: now() - entry.savedAt < ttlMs };
      } catch {
        return null;
      }
    },

    set(key, value) {
      try {
        storage?.setItem(prefix + key, JSON.stringify({ value, savedAt: now() }));
        return true;
      } catch {
        return false;
      }
    },

    /** Remove entradas mais velhas que `maxAgeMs` para o cache não crescer sem limite. */
    prune(maxAgeMs) {
      let removed = 0;
      try {
        for (let i = storage.length - 1; i >= 0; i -= 1) {
          const key = storage.key(i);
          if (!key?.startsWith(prefix)) continue;
          let stale = true;
          try {
            stale = now() - JSON.parse(storage.getItem(key)).savedAt > maxAgeMs;
          } catch {
            /* entrada corrompida: remove */
          }
          if (stale) {
            storage.removeItem(key);
            removed += 1;
          }
        }
      } catch {
        /* storage indisponível */
      }
      return removed;
    },
  };
}
