import type { CorridoraSession } from './types.ts';

declare global {
  namespace App {
    interface Locals {
      session: CorridoraSession | null;
      sessionError: string;
    }
  }
}

export {};
