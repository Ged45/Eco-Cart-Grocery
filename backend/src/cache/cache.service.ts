import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import Redis from 'ioredis';

@Injectable()
export class CacheService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CacheService.name);
  private client: Redis | null = null;
  private readonly defaultTtlSeconds: number;
  private readonly enabled: boolean;

  constructor() {
    this.defaultTtlSeconds = Number(process.env.CACHE_TTL_SECONDS ?? 60);
    this.enabled =
      Boolean(process.env.REDIS_URL) &&
      (process.env.REDIS_ENABLED ?? 'true') !== 'false';
  }

  async onModuleInit(): Promise<void> {
    if (!this.enabled || !process.env.REDIS_URL) {
      this.logger.log('Redis cache disabled (no REDIS_URL or REDIS_ENABLED=false)');
      return;
    }

    this.client = new Redis(process.env.REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      retryStrategy: () => null,
    });

    this.client.on('error', (err) => {
      this.logger.warn(`Redis connection warning: ${err.message}`);
    });

    try {
      await this.client.connect();
      this.logger.log('Connected to Redis cache');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(
        `Redis unavailable at startup; continuing without cache (${msg})`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      await this.client.quit().catch(() => undefined);
      this.client = null;
    }
  }

  async get<T>(key: string): Promise<T | null> {
    if (!this.client || this.client.status !== 'ready') return null;

    try {
      const raw = await this.client.get(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  async set<T>(
    key: string,
    value: T,
    ttlSeconds = this.defaultTtlSeconds,
  ): Promise<void> {
    if (!this.client || this.client.status !== 'ready') return;

    try {
      await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch {
      // Cache writes are best-effort and must not fail catalogue queries.
    }
  }

  async delByPrefix(prefix: string): Promise<void> {
    if (!this.client || this.client.status !== 'ready') return;

    try {
      let cursor = '0';
      do {
        const [nextCursor, keys] = await this.client.scan(
          cursor,
          'MATCH',
          `${prefix}*`,
          'COUNT',
          100,
        );
        cursor = nextCursor;
        if (keys.length > 0) {
          await this.client.del(...keys);
        }
      } while (cursor !== '0');
    } catch {
      // Best-effort invalidation.
    }
  }

  async ping(): Promise<'up' | 'down' | 'disabled'> {
    if (!this.enabled) return 'disabled';
    if (!this.client || this.client.status !== 'ready') return 'down';

    try {
      const res = await this.client.ping();
      return res === 'PONG' ? 'up' : 'down';
    } catch {
      return 'down';
    }
  }
}
