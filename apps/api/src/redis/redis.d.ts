declare module "redis" {
  export type RedisClientType = {
    isOpen: boolean;
    connect(): Promise<void>;
    ping(): Promise<string>;
    quit(): Promise<void>;
    set(key: string, value: string, options?: { EX?: number }): Promise<unknown>;
    setEx(key: string, seconds: number, value: string): Promise<unknown>;
    get(key: string): Promise<string | null>;
    del(key: string): Promise<unknown>;
    zAdd(key: string, values: Array<{ score: number; value: string }>): Promise<unknown>;
    zRem(key: string, member: string): Promise<unknown>;
    zRange(key: string, start: number, end: number): Promise<string[]>;
    zRangeByScore(key: string, min: number, max: number): Promise<string[]>;
    sendCommand<T = unknown>(args: string[]): Promise<T>;
    on(event: "error", listener: (error: Error) => void): void;
  };

  export function createClient(options?: {
    socket?: {
      host?: string;
      port?: number;
    };
    password?: string;
  }): RedisClientType;
}
