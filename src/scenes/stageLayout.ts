// 画面 → 島の置き場所 (改訂10)。文字の列を置く画面では島を避けさせる。
import type { Screen } from '../app/flowTypes';
import type { StageLayout } from '../contracts/render';

export function layoutOfScreen(screen: Screen): StageLayout {
  switch (screen) {
    case 'title': case 'modeSelect': case 'settings': case 'howto': case 'journeyMap': return 'menu';
    case 'lobby': return 'lobby';
    case 'roundEnd': return 'verdict';
    case 'scoreboard': case 'result': return 'table';
    case 'roundIntro': case 'playing': return 'match';
  }
}
