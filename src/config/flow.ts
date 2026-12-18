// 画面と演出の持続時間 (E-7)。値の所有: flow (0-3)
export const FLOW_TIMING = {
  introSweep: 2.6,        // ラウンド開始のカメラの長さ
  countdown: 3,           // 3・2・1 (1秒ずつ)。その後「はじめ!」
  fastIntroTotal: 0.5,    // ?e2e=1 のとき、スイープをこの長さにしてカウントダウンを省く
  roundEnd: 2.5,          // 決着の演出
  roundEndLost: 1.2,      // ひとり旅で人間が負けたときの決着の演出 (すぐ結果へ)
  scoreboard: 4,
  pressGapSec: 0.4,       // 連打の持ち越しを防ぐ最小の間隔 (B4 が参照)
  lobbyCountdown: 3,
  fade: 0.25,             // ラウンド切り替えの黒フェード
  lanternStagger: 0.25,   // 流し灯籠を1個ずつ流す間隔
  journeyOutDelay: 1.5,   // ひとり旅で人間が消灯してから早送りまで
  scoreboardInputLock: 0.8, // スコア発表の入力受付待ち (秒)
  resultInputLock: 1.2,     // 結果画面の入力受付待ち (秒)
  skipHold: 0.8,          // スキップの長押し
  spectateSpeed: 3,       // 人間が全員消灯した後の sim の倍速
} as const;

/** 今日の島の固定ラウンド数 (app/daily.ts と ロビーの表示で共有)。 */
export const DAILY_ROUNDS = 3;
