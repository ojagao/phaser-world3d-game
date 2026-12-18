// REV9b の UI の部品 (カードで囲まない)。画面は widgets.ts (これを再 export している) の部品だけで組む。
// 構造は 格子 (grid) / 近接と余白 / 文字の 3 段 (label) / 細い横罫 (rule) / 1 種類の選択表現 (selectMark) で見せる。
// 使い方は各ファイルの先頭のコメントと、?sandbox=ui の見本帳 (src/ui/sandboxFrames/gallery*.ts) にある。
export { GRID, SLOT, cellAnchor, colX, rowY, spanW, type Cell } from './grid';
export { TIER, tierSize, tierStroke, type Tier } from './typeScale';
export { makeItem, makeLabel, makeNote, makeTitle, type LabelCell, type LabelOptions, type Title, type TitleOptions } from './label';
export { makeRule, type RuleOptions } from './rule';
export { makeSeal, type Seal, type SealOptions } from './seal';
export { SELECT, menuListLayout, tableRowYs, textLineHeight, type RowEmphasis } from './rowLayout';
export { makeSelectMark, slideX, type SelectMark } from './selectMark';
export { makeMenuList, type MenuItem, type MenuList, type MenuListOptions } from './menuList';
export { makeSettingsList, type SettingRow, type SettingRowSpec, type SettingsList, type SettingsListOptions } from './settingsList';
export { makeTable, type Table, type TableCell, type TableColumn, type TableOptions, type TableRow } from './table';
export { makeKeyCross, makeKeycap, makeKeycaps, type KeycapOptions, type Keycaps, type KeySpec } from './keycaps';
export { crossLayout, keyCodeLabel, padButtonLabel } from './keyLabels';
export { makeHintBar, type HintBar, type HintItem } from './hintBar';
export { makeChargeBar, makeFlameBar, makeVolumeBar, type Meter, type VolumeBar } from './meters';
export { chargeBarModel, chargeLevelOf, flameBarModel, sliderRatio, sliderValue, type ChargeBarModel, type ChargeLevel } from './meterMath';
export { BACKDROP, makeCornerShade, makeDimmer, makeMenuBackdrop, type BackdropOptions, type CornerShadeOptions } from './menuBackdrop';
export { enterItems, staggerByTime, staggerEndSec, type EnterOptions, type EnterRun, type Movable } from './transition';
export { MOTION, enterState, staggerDelays } from './motionMath';
export { makeVerticalText, type VerticalText, type VerticalTextOptions } from './verticalText';
export { layoutVertical, isRotatedGlyph, type VerticalGlyph, type VerticalLayout } from './verticalLayout';
export { makeLanternIcon, type LanternIcon, type LanternIconOptions } from './lanterns';
export { makeIcon, makeWave, type Wave, type WaveOptions } from './icons';
export { UI_TEX } from './textureKeys';
export { makeHotspot, makeNavPointer, sendMenuPress, type HotspotHandlers, type NavPointer, type NavPointerOptions, type Rect } from './pointer';
export { MAX_STEPS, pointerDevice, stepButtons, volumeButtons, volumeTarget } from './pointerMath';
