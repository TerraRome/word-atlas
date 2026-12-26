export interface I18nCheckResult {
  ok: boolean;
  findings: string[];
  fileCount: number;
  keyCount: number;
}

export function checkI18n(rootDir?: string): I18nCheckResult;
