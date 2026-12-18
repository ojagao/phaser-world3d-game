// 起動 (E-10): URL パラメータを検証して、プローブ / sandbox / 本編のどれかを起動する。
// どのモジュールが欠けていてもビルドが通るよう、3つとも import.meta.glob で探す。
import { UI_TEXT } from './config/text';
import { parseUrlParams, type UrlParams } from './shared/urlParams';

type Starter = (params: UrlParams) => unknown;
type Loader = () => Promise<Record<string, unknown>>;

const probeModules = import.meta.glob('./probe/ProbeScene.ts') as Record<string, Loader>;
const sandboxModules = import.meta.glob('./**/sandbox.ts') as Record<string, Loader>;
const bootModules = import.meta.glob('./app/boot.ts') as Record<string, Loader>;

function showMessage(text: string): void {
  const host = document.getElementById('game') ?? document.body;
  const el = document.createElement('p');
  el.textContent = text;
  el.style.cssText = 'color:#f4ead8;font:20px sans-serif;text-align:center;margin-top:40vh';
  host.replaceChildren(el);
}

function pickStarter(mod: Record<string, unknown>, names: readonly string[]): Starter | null {
  for (const name of names) {
    const fn = mod[name];
    if (typeof fn === 'function') return fn as Starter;
  }
  return null;
}

async function run(loaders: readonly Loader[], names: readonly string[], params: UrlParams): Promise<boolean> {
  const loader = loaders[0];
  if (!loader) return false;
  const starter = pickStarter(await loader(), names);
  if (!starter) return false;
  await starter(params);
  return true;
}

async function main(): Promise<void> {
  const params = parseUrlParams(window.location.search);
  const probe = Object.values(probeModules);
  if (params.sandbox !== null) {
    const suffix = `/${params.sandbox}/sandbox.ts`;
    const found = Object.entries(sandboxModules).filter(([key]) => key.endsWith(suffix)).map(([, load]) => load);
    if (await run(found, ['start'], params)) return;
    showMessage(`sandbox「${params.sandbox}」は見つかりません`);
    return;
  }
  const boot = Object.values(bootModules);
  if (!params.probe && (await run(boot, ['startGame'], params))) return;
  // boot.ts がまだ無い間はプローブを起動する
  if (await run(probe, ['startProbe', 'start'], params)) return;
  showMessage(UI_TEXT.probeMissing);
}

main().catch((error: unknown) => {
  console.error('起動に失敗しました:', error);
  showMessage('起動に失敗しました。コンソールを確認してください。');
});
