// 保存データの検証と直列化 (E-9、E-11)。純粋関数。壊れた項目だけ既定値に戻し、JSON が壊れているときや版が違うときは DEFAULT_SAVE に戻す。
import type { SaveData, Settings } from './saveTypes';

const NIGHTS = 6;
const MAX_STARS = 3;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

export const DEFAULT_SAVE: SaveData = {
  version: 1,
  settings: { bgmVolume: 0.6, seVolume: 0.8, quality: 'auto', shake: 'strong', rumble: true },
  tutorialDone: false,
  journeyStars: [0, 0, 0, 0, 0, 0],
  journeyBestNight: 0,
  dailyBest: null,
  totals: { matches: 0, kos: 0 },
};

type Unknown = Record<string, unknown>;

const isRecord = (v: unknown): v is Unknown => typeof v === 'object' && v !== null && !Array.isArray(v);
const isIntIn = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
const isUnit = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 1;
const isOneOf = <T extends string>(v: unknown, options: readonly T[]): v is T => options.some((o) => o === v);

/** 設定は項目ごとに検証し、不正な項目だけ既定値にする。設定が連想配列でなければ全項目が既定値。 */
function readSettings(v: unknown): Settings {
  const d = DEFAULT_SAVE.settings;
  if (!isRecord(v)) return d;
  const { bgmVolume, seVolume, quality, shake, rumble } = v;
  return {
    bgmVolume: isUnit(bgmVolume) ? bgmVolume : d.bgmVolume,
    seVolume: isUnit(seVolume) ? seVolume : d.seVolume,
    quality: isOneOf(quality, ['auto', 'high', 'mid', 'low'] as const) ? quality : d.quality,
    shake: isOneOf(shake, ['strong', 'weak', 'off'] as const) ? shake : d.shake,
    rumble: typeof rumble === 'boolean' ? rumble : d.rumble,
  };
}

function readStars(v: unknown): readonly number[] | null {
  if (!Array.isArray(v) || v.length !== NIGHTS) return null;
  return v.every((s) => isIntIn(s, 0, MAX_STARS)) ? [...(v as number[])] : null;
}

function readDailyBest(v: unknown): SaveData['dailyBest'] | undefined {
  if (v === null) return null;
  if (!isRecord(v)) return undefined;
  const { dateKey, score } = v;
  if (typeof dateKey !== 'string' || !DATE_KEY.test(dateKey) || !isIntIn(score, 0, Number.MAX_SAFE_INTEGER)) return undefined;
  return { dateKey, score };
}

function readTotals(v: unknown): SaveData['totals'] | null {
  if (!isRecord(v)) return null;
  const { matches, kos } = v;
  if (!isIntIn(matches, 0, Number.MAX_SAFE_INTEGER) || !isIntIn(kos, 0, Number.MAX_SAFE_INTEGER)) return null;
  return { matches, kos };
}

/** 項目ごとに検証する。不正な項目だけ既定値に戻し、他の項目は残す。JSON でない・版が違うときだけ全体を既定値にする。 */
function validate(v: unknown): SaveData | null {
  if (!isRecord(v) || v['version'] !== 1) return null;
  const d = DEFAULT_SAVE;
  const best = v['journeyBestNight'];
  const tutorialDone = v['tutorialDone'];
  const dailyBest = readDailyBest(v['dailyBest']);
  return {
    version: 1,
    settings: readSettings(v['settings']),
    tutorialDone: typeof tutorialDone === 'boolean' ? tutorialDone : d.tutorialDone,
    journeyStars: readStars(v['journeyStars']) ?? d.journeyStars,
    journeyBestNight: isIntIn(best, 0, NIGHTS) ? best : d.journeyBestNight,
    dailyBest: dailyBest === undefined ? d.dailyBest : dailyBest,
    totals: readTotals(v['totals']) ?? d.totals,
  };
}

/** 壊れていたら (JSON、版、範囲、型のどれでも) DEFAULT_SAVE。 */
export function parseSave(raw: string | null): SaveData {
  if (raw === null) return DEFAULT_SAVE;
  try {
    return validate(JSON.parse(raw)) ?? DEFAULT_SAVE;
  } catch {
    return DEFAULT_SAVE;
  }
}

export function serializeSave(save: SaveData): string {
  return JSON.stringify(save);
}
