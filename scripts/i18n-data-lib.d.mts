export function fingerprint(entry: Record<string, unknown>): string;

export interface WordValidationResult {
  ok: boolean;
  errors: string[];
  flag: string | null;
}

export function validateWordTranslation(
  entry: Record<string, unknown>,
  tr: unknown,
  options?: { checkFingerprint?: boolean; prefix?: string },
): WordValidationResult;

export interface OriginalDataset {
  index: Record<string, unknown>;
  chunkCount: number;
  chunks: Record<string, unknown>[][];
  byId: Map<string, { entry: Record<string, unknown>; chunk: number }>;
}

export function loadOriginalDataset(rootDir: string): OriginalDataset;

export function loadTranslations(rootDir: string): Map<string, Record<string, unknown>>;

export function readIdsFile(filePath: string, rootDir: string): string[];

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
