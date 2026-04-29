import fs from 'node:fs/promises';
import { TEMP_DB_PATH } from './playwright.config';

async function safeUnlink(filePath: string): Promise<void> {
  try {
    await fs.unlink(filePath);
  } catch (err: unknown) {
    if (
      err instanceof Error &&
      'code' in err &&
      (err as NodeJS.ErrnoException).code === 'ENOENT'
    ) {
      return;
    }
    console.error('[e2e teardown] unlink failed:', filePath, err);
    throw err;
  }
}

export default async function globalTeardown(): Promise<void> {
  await Promise.all([
    safeUnlink(TEMP_DB_PATH),
    safeUnlink(`${TEMP_DB_PATH}-wal`),
    safeUnlink(`${TEMP_DB_PATH}-shm`),
  ]);
}
