type Entry = { count: number; resetAt: number };

export class SimpleRateLimiter {
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    /** Espacio de nombres opcional para aislar ejecuciones de prueba sin desactivar el límite. */
    private readonly namespace = '',
  ) {}

  check(key: string): { allowed: boolean; retryAfterSeconds: number } {
    const scopedKey = this.namespace ? `${this.namespace}:${key}` : key;
    const now = Date.now();
    const entry = this.entries.get(scopedKey);
    if (!entry || entry.resetAt <= now) {
      this.entries.set(scopedKey, { count: 1, resetAt: now + this.windowMs });
      return { allowed: true, retryAfterSeconds: 0 };
    }
    if (entry.count >= this.limit) {
      return { allowed: false, retryAfterSeconds: Math.ceil((entry.resetAt - now) / 1000) };
    }
    entry.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  }
}
