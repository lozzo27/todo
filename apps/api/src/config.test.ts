import { describe, it, expect } from 'vitest';
import { ZodError } from 'zod';
import { loadConfig } from './config.js';

describe('loadConfig', () => {
  it('uses defaults when env is empty', () => {
    const cfg = loadConfig({});
    expect(cfg.PORT).toBe(3000);
    expect(cfg.HOST).toBe('127.0.0.1');
    expect(cfg.DB_PATH).toBe('./data.db');
  });

  it('honours PORT env override', () => {
    expect(loadConfig({ PORT: '4000' }).PORT).toBe(4000);
  });

  it('honours HOST env override', () => {
    expect(loadConfig({ HOST: '0.0.0.0' }).HOST).toBe('0.0.0.0');
  });

  it('honours DB_PATH env override', () => {
    expect(loadConfig({ DB_PATH: '/tmp/test.db' }).DB_PATH).toBe('/tmp/test.db');
  });

  it('rejects PORT="abc" (NaN)', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow(ZodError);
  });

  it('rejects PORT="0" (out of range)', () => {
    expect(() => loadConfig({ PORT: '0' })).toThrow(ZodError);
  });

  it('rejects PORT="70000" (out of range)', () => {
    expect(() => loadConfig({ PORT: '70000' })).toThrow(ZodError);
  });

  it('rejects PORT="3.14" (not integer)', () => {
    expect(() => loadConfig({ PORT: '3.14' })).toThrow(ZodError);
  });

  it('WEB_DIST_PATH absent → undefined', () => {
    expect(loadConfig({}).WEB_DIST_PATH).toBeUndefined();
  });

  it('WEB_DIST_PATH=/path/to/dist parsed as string', () => {
    expect(loadConfig({ WEB_DIST_PATH: '/path/to/dist' }).WEB_DIST_PATH).toBe(
      '/path/to/dist',
    );
  });

  it('WEB_DIST_PATH whitespace-only is dropped (normalizeEnv) → undefined', () => {
    expect(loadConfig({ WEB_DIST_PATH: '   ' }).WEB_DIST_PATH).toBeUndefined();
  });
});
