// Cloudflare D1 + Workers REST Adapter (PostgREST-compatible drop-in client)
// Menggantikan Supabase agar 10 cabang tetap gratis (Rp 0/bln), tanpa limit egress 5 GB & tanpa pause 7 hari.

const DEFAULT_D1_API_URL = 'https://pak-agan-pos-api.serabibawel.workers.dev';
const d1ApiUrl = (process.env.NEXT_PUBLIC_D1_API_URL || DEFAULT_D1_API_URL).replace(/\/+$/, '');

export const activeBackendEngine = 'cloudflare-d1';
export const isSupabaseConfigured = Boolean(d1ApiUrl && !d1ApiUrl.includes('placeholder'));

interface QueryResult<T = any> {
  data: T | null;
  error: { code?: string; message: string } | null;
  count?: number | null;
}

class D1QueryBuilder<T = any> implements PromiseLike<QueryResult<T>> {
  private baseUrl: string;
  private table: string;
  private method: 'GET' | 'HEAD' | 'POST' | 'PATCH' | 'DELETE' = 'GET';
  private bodyPayload: unknown = null;
  private filters: Array<[string, string]> = [];
  private selectCols = '*';
  private wantSelectReturn = false;
  private wantCountExact = false;
  private headOnly = false;
  private orderParam: string | null = null;
  private limitNum: number | null = null;
  private offsetNum: number | null = null;
  private onConflictCols: string | null = null;
  private isUpsert = false;
  private singleMode: 'none' | 'single' | 'maybeSingle' = 'none';

  constructor(baseUrl: string, table: string) {
    this.baseUrl = baseUrl;
    this.table = table;
  }

  select(columns = '*', options?: { count?: 'exact' | 'planned' | 'estimated'; head?: boolean }): this {
    this.selectCols = columns;
    this.wantSelectReturn = true;
    if (options?.count === 'exact') this.wantCountExact = true;
    if (options?.head) {
      this.headOnly = true;
      if (this.method === 'GET') this.method = 'HEAD';
    }
    return this;
  }

  insert(rows: Record<string, any> | Array<Record<string, any>>): this {
    this.method = 'POST';
    this.bodyPayload = rows;
    return this;
  }

  upsert(
    rows: Record<string, any> | Array<Record<string, any>>,
    options?: { onConflict?: string }
  ): this {
    this.method = 'POST';
    this.isUpsert = true;
    this.onConflictCols = options?.onConflict || null;
    this.bodyPayload = rows;
    return this;
  }

  update(patch: Record<string, any>): this {
    this.method = 'PATCH';
    this.bodyPayload = patch;
    return this;
  }

  delete(): this {
    this.method = 'DELETE';
    return this;
  }

  eq(col: string, val: unknown): this {
    this.filters.push([col, `eq.${String(val)}`]);
    return this;
  }

  neq(col: string, val: unknown): this {
    this.filters.push([col, `neq.${String(val)}`]);
    return this;
  }

  gt(col: string, val: unknown): this {
    this.filters.push([col, `gt.${String(val)}`]);
    return this;
  }

  gte(col: string, val: unknown): this {
    this.filters.push([col, `gte.${String(val)}`]);
    return this;
  }

  lt(col: string, val: unknown): this {
    this.filters.push([col, `lt.${String(val)}`]);
    return this;
  }

  lte(col: string, val: unknown): this {
    this.filters.push([col, `lte.${String(val)}`]);
    return this;
  }

  is(col: string, val: null): this {
    if (val === null) this.filters.push([col, 'is.null']);
    return this;
  }

  in(col: string, vals: Array<string | number>): this {
    const encoded = (vals || []).map(v => String(v)).join(',');
    this.filters.push([col, `in.(${encoded})`]);
    return this;
  }

  order(col: string, opts?: { ascending?: boolean }): this {
    const dir = opts?.ascending === false ? 'desc' : 'asc';
    this.orderParam = this.orderParam ? `${this.orderParam},${col}.${dir}` : `${col}.${dir}`;
    return this;
  }

  limit(n: number): this {
    this.limitNum = n;
    return this;
  }

  range(from: number, to: number): this {
    this.offsetNum = Math.max(0, from);
    this.limitNum = Math.max(1, to - from + 1);
    return this;
  }

  single(): this {
    this.singleMode = 'single';
    return this;
  }

  maybeSingle(): this {
    this.singleMode = 'maybeSingle';
    return this;
  }

  private async execute(): Promise<QueryResult<T>> {
    try {
      const preferSameOrigin =
        typeof window !== 'undefined' &&
        (window.location.hostname.endsWith('.vercel.app') ||
          window.location.hostname.endsWith('.pages.dev') ||
          window.location.hostname.endsWith('.ivokgrup.com'));
      const activeBase = preferSameOrigin ? window.location.origin : this.baseUrl;

      const buildUrl = (base: string) => {
        const url = new URL(`${base}/rest/v1/${this.table}`);
        if (this.selectCols && (this.method === 'GET' || this.method === 'HEAD')) {
          url.searchParams.set('select', this.selectCols);
        }
        for (const [k, v] of this.filters) {
          url.searchParams.append(k, v);
        }
        if (this.orderParam) url.searchParams.set('order', this.orderParam);
        if (this.limitNum !== null) url.searchParams.set('limit', String(this.limitNum));
        if (this.offsetNum !== null) url.searchParams.set('offset', String(this.offsetNum));
        if (this.onConflictCols) url.searchParams.set('on_conflict', this.onConflictCols);
        return url.toString();
      };

      const preferParts: string[] = [];
      if (this.wantCountExact || this.headOnly) preferParts.push('count=exact');
      if (this.method !== 'GET' && this.method !== 'HEAD' && this.wantSelectReturn) {
        preferParts.push('return=representation');
      }
      if (this.isUpsert) preferParts.push('resolution=merge-duplicates');

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (preferParts.length > 0) headers['Prefer'] = preferParts.join(',');

      const init: RequestInit = {
        method: this.method,
        headers,
        body:
          this.method === 'POST' || this.method === 'PATCH'
            ? JSON.stringify(this.bodyPayload)
            : undefined,
      };

      let res: Response;
      try {
        res = await fetch(buildUrl(activeBase), init);
        if (preferSameOrigin && res.status === 404 && activeBase !== this.baseUrl) {
          res = await fetch(buildUrl(this.baseUrl), init);
        }
      } catch (primaryErr) {
        if (preferSameOrigin && activeBase !== this.baseUrl) {
          res = await fetch(buildUrl(this.baseUrl), init);
        } else {
          throw primaryErr;
        }
      }

      let count: number | null = null;
      const contentRange = res.headers.get('Content-Range');
      if (contentRange && contentRange.includes('/')) {
        const totalStr = contentRange.split('/')[1];
        const parsed = Number(totalStr);
        if (!isNaN(parsed)) count = parsed;
      }

      if (!res.ok) {
        let errJson: any = null;
        let errText = '';
        try {
          errText = await res.text();
          if (errText && errText.trim()) {
            errJson = JSON.parse(errText);
          }
        } catch {}
        return {
          data: null,
          count,
          error: {
            code: errJson?.code || String(res.status),
            message: errJson?.message || (errText.trim().slice(0, 120) || `HTTP ${res.status}`),
          },
        };
      }

      if (this.headOnly || res.status === 204) {
        return { data: null, error: null, count };
      }

      const rawText = await res.text();
      if (!rawText || !rawText.trim()) {
        return { data: null, error: null, count };
      }
      const json = JSON.parse(rawText);
      if (this.singleMode !== 'none') {
        const arr = Array.isArray(json) ? json : json ? [json] : [];
        if (this.singleMode === 'single' && arr.length === 0) {
          return { data: null, error: { code: 'PGRST116', message: 'Row not found' }, count };
        }
        return { data: (arr[0] ?? null) as T, error: null, count };
      }

      return { data: json as T, error: null, count };
    } catch (e: any) {
      return {
        data: null,
        error: { message: e?.message || 'Network error' },
      };
    }
  }

  then<TResult1 = QueryResult<T>, TResult2 = never>(
    onfulfilled?: ((value: QueryResult<T>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

function createD1CompatClient(baseUrl: string) {
  return {
    from<T = any>(table: string) {
      return new D1QueryBuilder<T>(baseUrl, table);
    },
    channel(_name: string) {
      const stub = {
        on(_event: string, _filter: Record<string, unknown>, _callback: () => void) {
          return stub;
        },
        subscribe() {
          return stub;
        },
      };
      return stub;
    },
    removeChannel(_ch: unknown) {
      return Promise.resolve('ok');
    },
  };
}

export const supabase = isSupabaseConfigured ? createD1CompatClient(d1ApiUrl) : null;
