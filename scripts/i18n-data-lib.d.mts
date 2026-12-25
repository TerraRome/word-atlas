export function fingerprint(entry: Record<string, unknown>): string;

export interface BuildResult {
  total: number;
  translated: number;
  chunks: number;
  indexBytes: number;
}

export function buildI18nData(rootDir: string): BuildResult;

export interface CheckResult {
  ok: boolean;
  total: number;
  translated: number;
  untranslated: number;
  flagged: number;
  flaggedWords: { id: string; flag: string }[];
  errors: string[];
}

export function checkTranslations(rootDir: string, options?: { final?: boolean }): CheckResult;
