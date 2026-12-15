/** Minimal in-memory KVNamespace for tests. */
export function memoryKV(): KVNamespace & { data: Map<string, string> } {
  const data = new Map<string, string>();
  const kv = {
    data,
    async get(key: string, type?: string) {
      const v = data.get(key);
      if (v === undefined) return null;
      return type === 'json' ? JSON.parse(v) : v;
    },
    async put(key: string, value: string) {
      data.set(key, value);
    },
    async delete(key: string) {
      data.delete(key);
    },
    async list({ prefix = '' }: { prefix?: string; cursor?: string } = {}) {
      const keys = [...data.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name }));
      return { keys, list_complete: true, cacheStatus: null };
    },
  };
  return kv as unknown as KVNamespace & { data: Map<string, string> };
}
