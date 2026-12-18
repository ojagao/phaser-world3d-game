// URL パラメータの検証 (E-10)。不正な値は既定値にする。

export interface UrlParams {
  readonly probe: boolean;
  readonly sandbox: string | null;
  readonly e2e: boolean;
  readonly seed: number | null;
  readonly debug: boolean;
  readonly quality: 'high' | 'mid' | 'low' | null;
  readonly scale: number | null;   // ?scale=1〜2: バックバッファ倍率の上書き
  readonly fullIntro: boolean;   // ?intro=full: ?e2e=1 でも開始スイープとカウントダウンを省かない
}

const SEED_MAX = 2 ** 31;

function parseFlag(raw: string | null): boolean {
  return raw === '1';
}

function parseSeed(raw: string | null): number | null {
  if (raw === null || !/^\d{1,10}$/.test(raw)) return null;
  const n = Number(raw);
  return n <= SEED_MAX ? n : null;
}

function parseSandbox(raw: string | null): string | null {
  return raw !== null && /^[a-z-]+$/.test(raw) ? raw : null;
}

function parseQuality(raw: string | null): UrlParams['quality'] {
  return raw === 'high' || raw === 'mid' || raw === 'low' ? raw : null;
}

function parseScale(raw: string | null): number | null {
  if (raw === null || !/^\d(\.\d{1,2})?$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 1 && n <= 2 ? n : null;
}

export function parseUrlParams(search: string): UrlParams {
  const q = new URLSearchParams(search);
  return {
    probe: parseFlag(q.get('probe')),
    sandbox: parseSandbox(q.get('sandbox')),
    e2e: parseFlag(q.get('e2e')),
    seed: parseSeed(q.get('seed')),
    debug: parseFlag(q.get('debug')),
    quality: parseQuality(q.get('quality')),
    scale: parseScale(q.get('scale')),
    fullIntro: q.get('intro') === 'full',
  };
}
