// ?sandbox=ui の部品の見本帳 (REV9b)。設定画面 / 一覧 / 表の実例と、部品の一覧、HUD、動き。
import { GALLERY_LIST, GALLERY_SETTINGS, GALLERY_TABLE } from './galleryExamples';
import { GALLERY_HUD } from './galleryHud';
import { GALLERY_MOTION } from './galleryMotion';
import { GALLERY_PARTS } from './galleryParts';
import type { GalleryFrame } from './shared';

export const GALLERY_FRAMES: readonly GalleryFrame[] = [GALLERY_SETTINGS, GALLERY_LIST, GALLERY_TABLE, GALLERY_PARTS, GALLERY_HUD, GALLERY_MOTION];
