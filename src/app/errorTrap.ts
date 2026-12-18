// window.onerror、unhandledrejection、console.error を記録する (E-11)。デバッグ用フックの getErrors が読む。
export interface ErrorTrap { getErrors(): string[] }

const MAX_RECORDS = 100;

function describe(value: unknown): string {
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  return typeof value === 'string' ? value : JSON.stringify(value) ?? String(value);
}

export function installErrorTrap(): ErrorTrap {
  const records: string[] = [];   // 記録の溜め場 (E-4 の例外5。外部 API の境界)
  const push = (kind: string, text: string): void => {
    if (records.length < MAX_RECORDS) records.push(`${kind}: ${text}`);
  };
  window.addEventListener('error', (e) => { push('onerror', e.message); });
  window.addEventListener('unhandledrejection', (e) => { push('unhandledrejection', describe(e.reason)); });
  const original = console.error.bind(console);
  console.error = (...args: unknown[]): void => {
    push('console.error', args.map(describe).join(' '));
    original(...args);
  };
  return { getErrors: () => [...records] };
}
