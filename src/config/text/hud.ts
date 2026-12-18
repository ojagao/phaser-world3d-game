// HUD の帯、ヒント、吹き出し、KO ログ、スキップの案内 (A-9-1、A-11)。値の所有: app-logic (0-3)

export const HUD_TEXT = {
  banner: {
    tideWarning: '満ち潮!',
    suddenDeath: 'サドンデス',
    go: 'はじめ!',
    out: (label: string): string => `${label} 消灯!`,
  },
  tide: { next: (sec: number): string => `満ち潮まで ${sec}`, label: '潮' },
  skip: 'A+B 長押しでスキップ',
  /** 誰がどのキーかは帯の下の行 (人ごとのキー名) に任せ、題は操作名で固定する。引数は互換のため残す。 */
  skipWith: (_dash: string, _burst: string): string => 'ダッシュ+爆ぜ 長押しでスキップ',
  /** 3 人以上のヒント帯で、キー名の代わりに入れる語。 */
  hintEveryone: '各自のキー',
  tutorialWith: (dash: string, burst: string): readonly string[] => [
    '移動して、相手の「海側」にまわりこもう',
    `ダッシュ (${dash}) で体当たり! 海へ押し出そう`,
    `爆ぜ (${burst}) は押すと周りを吹き飛ばす`,
    '鐘が鳴ったら潮が満ちる。高い所へ!',
  ],
  bubbleWith: {
    water: (dash: string): string => `岸へ! ${dash} で水切り`,
    ghost: (dash: string): string => `${dash} で突風! 水際の相手を押そう`,
    super: (dash: string, burst: string): string => `灯気が満ちた! ${dash} + ${burst} の同時押しで奥義`,
  },
  /** チュートリアルのヒント帯 (初回のラウンド。順に出す)。 */
  tutorial: [
    '移動して、相手の「海側」にまわりこもう',
    'ダッシュで体当たり! 海へ押し出そう',
    '爆ぜは押すと周りを吹き飛ばす',
    '鐘が鳴ったら潮が満ちる。高い所へ!',
  ] as readonly string[],
  /** 状況ヒント (頭上の吹き出し。初回のみ)。 */
  bubble: {
    water: '岸へ! A で水切り',
    lowFlame: '火力が尽きると消える。かがり火で回復',
    ghost: 'A で突風! 水際の相手を押そう',
    ember: '火種を集めると灯気が溜まり、攻撃が強くなる',
    super: '灯気が満ちたら ダッシュ + 爆ぜ の同時押しで奥義',
  },
  /** 潮ゲージの下 (最初の満ち潮の前)。 */
  gatherPhase: '火種あつめ',
  koFeed: (by: string, victim: string): string => `${by} → ${victim}`,
  koSelf: (victim: string): string => `${victim} 自滅`,
} as const;
