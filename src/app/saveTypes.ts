export interface Settings {
  readonly bgmVolume: number;        // 0〜1。既定 0.6
  readonly seVolume: number;         // 0〜1。既定 0.8
  readonly quality: 'auto' | 'high' | 'mid' | 'low';
  readonly shake: 'strong' | 'weak' | 'off';
  readonly rumble: boolean;
}
export interface SaveData {
  readonly version: 1;
  readonly settings: Settings;
  readonly tutorialDone: boolean;
  readonly journeyStars: readonly number[];      // 長さ6。各 0〜3
  readonly journeyBestNight: number;             // クリアした最大の夜 (0〜6)。旅の地図で選べるのは 1 〜 min(6, journeyBestNight + 1)
  readonly dailyBest: { readonly dateKey: string; readonly score: number } | null;
  readonly totals: { readonly matches: number; readonly kos: number };
}

