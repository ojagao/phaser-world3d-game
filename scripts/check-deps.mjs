// 使い方: node scripts/check-deps.mjs
// src/**/*.ts の import 文を正規表現で読み、E-2 の依存規則と Phaser の import 規則を検査する。
//  1. 表に無い向きの import
//  2. 純粋な層 (sim, bots, shared と app の純粋ファイル) での phaser の import と Math.random / Date / performance の参照
//  3. 隣に *.test.ts があるファイル (とその依存先) での phaser の値 import
//  4. src/sim/testing.ts を本番コードから import
// 違反があれば終了コード 1。
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

const root = process.cwd();
const srcDir = join(root, 'src');

// ---------- ファイル収集 ----------
function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (name.endsWith('.ts') && !name.endsWith('.d.ts')) out.push(full);
  }
  return out;
}
const toRel = (abs) => relative(root, abs).split(sep).join('/');

// ---------- 層の分類 ----------
const APP_MATCH = new Set(['save', 'journey', 'daily']);
const APP_TYPES = new Set(['flowTypes', 'saveTypes']);
const APP_LOGIC = new Set(['simClock', 'session', 'inputLatch', 'skipVote', 'lanternFeed', 'feelRouter', 'hudModel', 'quality', 'storage']);
const APP_INTEGRATION = new Set(['boot', 'gameConfig', 'effects', 'debugApi', 'errorTrap']);
const SIM_ROOT = new Set(['types', 'heightfield', 'tideMath', 'players', 'testing']);

/** @returns {string} 層の id */
export function layerOf(rel) {
  if (rel === 'src/main.ts' || rel === 'src/vite-env.d.ts') return 'integration';
  const parts = rel.split('/');
  const [, top, second] = parts;
  const base = (parts[parts.length - 1] ?? '').replace(/\.ts$/, '').replace(/(\.(smoke|stats))?\.test$/, '');
  switch (top) {
    case 'shared': return 'shared';
    case 'config': return 'config';
    case 'contracts': return base === 'bots' ? 'contracts-bots' : 'contracts';
    case 'sim':
      if (parts.length === 3) return base === 'types' ? 'sim-types' : base === 'testing' ? 'sim-testing' : SIM_ROOT.has(base) ? `sim-root:${base}` : 'unknown';
      return second === 'terrain' ? 'sim-terrain' : second === 'core' ? 'sim-core' : second === 'match' ? 'sim-match' : 'unknown';
    case 'app':
      if (APP_TYPES.has(base)) return `app-types:${base}`;
      if (APP_MATCH.has(base)) return 'app-match';
      if (/^flow/.test(base)) return 'app-flow';
      if (APP_LOGIC.has(base)) return 'app-logic';
      if (APP_INTEGRATION.has(base)) return 'integration';
      return 'unknown';
    case 'bots': return 'bots';
    case 'input': return 'input';
    case 'audio': return 'audio';
    case 'textures': return 'textures';
    case 'render': return second === 'stage' ? 'render-stage' : 'render';
    case 'ui': return 'ui';
    case 'probe': return 'probe';
    case 'scenes': return 'integration';
    default: return 'unknown';
  }
}

const isSimRoot = (l) => l.startsWith('sim-root:') || l === 'sim-types';
const isAppTypes = (l) => l.startsWith('app-types:');

/**
 * 各層が import してよい層の判定。戻り値: false = 禁止、'type' = 型だけ可、true = 可。
 * (E-2 の表。testing は別途、本番コードからの import を禁止する)
 */
function allowed(from, to, toRel_) {
  if (from === to) return true;
  if (from === 'integration') return true;
  if (to === 'config' && from !== 'contracts') return true;     // 設定はどの層からも読める
  if (from.startsWith('sim-root:')) return isSimRoot(to) || to === 'shared';
  if (isAppTypes(from)) return to === 'sim-types' || isAppTypes(to) || to.startsWith('contracts');
  switch (from) {
    case 'shared': return to === 'sim-types' ? 'type' : false;
    case 'config': return to === 'shared' || to === 'sim-types';
    case 'contracts': return to === 'sim-types' || isAppTypes(to) || to === 'contracts' || to === 'contracts-bots';
    case 'contracts-bots': return to === 'sim-types' || to === 'contracts';
    case 'sim-types': return false;
    case 'sim-testing': return isSimRoot(to) || to === 'shared';
    case 'sim-terrain': return isSimRoot(to) || to === 'shared';
    case 'sim-core': return isSimRoot(to) || to === 'shared';
    case 'sim-match': return isSimRoot(to) || to === 'shared' || to === 'app-match' || to === 'app-types:saveTypes' ? true : to === 'contracts-bots' ? 'type' : false;
    case 'app-match': return isSimRoot(to) || to === 'shared' || to === 'sim-match' || to === 'app-types:saveTypes' ? true : to === 'contracts-bots' ? 'type' : false;
    case 'app-flow':
      if (to === 'sim-types' || to === 'sim-match' || to === 'app-match' || isAppTypes(to) || to === 'shared') return true;
      return to === 'contracts' || to === 'contracts-bots' ? 'type' : false;
    case 'app-logic':
      if (isSimRoot(to) || to === 'sim-core' || to === 'shared' || isAppTypes(to)) return true;
      return to === 'contracts' || to === 'contracts-bots' ? 'type' : false;
    case 'bots':
      if (isSimRoot(to) || to === 'sim-core' || to === 'shared' || to === 'contracts-bots') return true;
      return to === 'sim-terrain' && /\/autoplay[^/]*$/.test(toRel_.from) ? true : false;
    case 'input':
    case 'audio':
      if (to === 'sim-types' || to === 'shared' || to === 'contracts' || to === 'contracts-bots') return true;
      return to === 'app-types:flowTypes' ? 'type' : false;
    case 'textures': return to === 'sim-types' || to === 'sim-root:heightfield' || to === 'sim-root:tideMath' || to === 'shared';
    case 'render': return to === 'sim-types' || to === 'sim-root:heightfield' || to === 'sim-root:tideMath' || to === 'sim-root:players' || to === 'shared' || to.startsWith('contracts');
    case 'render-stage': return allowed('render', to, toRel_) || to === 'textures';
    case 'ui': return to === 'sim-types' || to === 'sim-root:players' || to === 'shared' || to.startsWith('contracts') || isAppTypes(to);
    case 'probe': return isSimRoot(to) || to === 'shared' || to.startsWith('contracts');
    default: return true;   // 未分類は検査しない
  }
}

// ---------- ソースの前処理 ----------
/** コメントと文字列リテラルの中身を空白にする (行数は保つ)。 */
export function stripCommentsAndStrings(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (c === '/' && d === '/') {
      while (i < n && src[i] !== '\n') i++;
    } else if (c === '/' && d === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) { out += src[i] === '\n' ? '\n' : ' '; i++; }
      i += 2;
    } else if (c === '"' || c === "'" || c === '`') {
      const q = c;
      out += q;
      i++;
      while (i < n && src[i] !== q) {
        if (src[i] === '\\') { out += ' '; i++; }
        out += src[i] === '\n' ? '\n' : ' ';
        i++;
      }
      out += q;
      i++;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** import / export from / dynamic import を拾う。 @returns {{spec:string, typeOnly:boolean}[]} */
export function parseImports(src) {
  const found = [];
  const withStrings = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');
  const stmt = /(?:^|[\n;])\s*(import|export)\s+(type\s+)?([^;'"]*?)\s*from\s*['"]([^'"]+)['"]/g;
  for (let m = stmt.exec(withStrings); m; m = stmt.exec(withStrings)) found.push({ spec: m[4], typeOnly: Boolean(m[2]) });
  const side = /(?:^|[\n;])\s*import\s*['"]([^'"]+)['"]/g;
  for (let m = side.exec(withStrings); m; m = side.exec(withStrings)) found.push({ spec: m[1], typeOnly: false });
  const dyn = /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (let m = dyn.exec(withStrings); m; m = dyn.exec(withStrings)) found.push({ spec: m[1], typeOnly: false });
  return found;
}

function resolveImport(fromAbs, spec) {
  if (!spec.startsWith('.')) return null;
  const base = resolve(dirname(fromAbs), spec);
  for (const cand of [base, `${base}.ts`, join(base, 'index.ts')]) {
    if (existsSync(cand) && statSync(cand).isFile()) return cand;
  }
  return null;
}

// ---------- 検査 ----------
const PURE_APP = new Set(['app-flow', 'app-match', 'app-logic']);
const isPure = (layer) => layer === 'shared' || layer === 'bots' || layer.startsWith('sim-') || PURE_APP.has(layer);

export function checkAll() {
  const files = walk(srcDir);
  const violations = [];
  const info = new Map();
  for (const abs of files) {
    const rel = toRel(abs);
    const src = readFileSync(abs, 'utf8');
    const imports = parseImports(src).map((im) => ({ ...im, target: resolveImport(abs, im.spec) }));
    info.set(abs, { rel, src, imports, layer: layerOf(rel), isTest: rel.endsWith('.test.ts') });
  }

  for (const [abs, f] of info) {
    if (f.layer === 'unknown' && !f.isTest) violations.push(`${f.rel}: 層を分類できない (E-5 に無いファイル名)`);
    // 1. 層の向き (テストは検査しない。testing.ts の本番利用だけ見る)
    for (const im of f.imports) {
      if (!im.target) continue;
      const toRelPath = toRel(im.target);
      const toLayer = layerOf(toRelPath);
      const isSandbox = /(^|\/)sandbox\.ts$/.test(f.rel);
      const isProbeOrSandbox = f.layer === 'probe' || isSandbox;
      if (/(^|\/)sandbox\.ts$/.test(toRelPath) && !f.isTest && !isSandbox && f.layer !== 'probe' && f.layer !== 'integration') {
        violations.push(`${f.rel}: sandbox.ts を本番コードから import している`);
        continue;
      }
      if (toLayer === 'sim-testing' && !f.isTest && !isProbeOrSandbox && f.layer !== 'sim-testing') {
        violations.push(`${f.rel}: src/sim/testing.ts を本番コードから import している (テスト、sandbox、プローブだけ)`);
        continue;
      }
      if (f.isTest) continue;
      if (isSandbox && (toLayer === 'sim-testing' || toLayer === 'textures')) continue;   // sandbox の例外 (E-2)
      const ok = allowed(f.layer, toLayer === 'sim-testing' ? 'sim-root:testing' : toLayer, { from: f.rel, to: toRelPath });
      if (ok === false) violations.push(`${f.rel}: ${toRelPath} を import している (${f.layer} → ${toLayer} は依存規則 E-2 に無い向き)`);
      else if (ok === 'type' && !im.typeOnly) violations.push(`${f.rel}: ${toRelPath} は型だけ (import type) で参照する (${f.layer} → ${toLayer})`);
    }

    // 2. 純粋な層の禁止事項
    if (isPure(f.layer) && !f.isTest) {
      for (const im of f.imports) {
        if (im.spec === 'phaser') violations.push(`${f.rel}: 純粋な層 (${f.layer}) で phaser を import している`);
      }
      const code = stripCommentsAndStrings(f.src);
      if (/\bMath\.random\b/.test(code)) violations.push(`${f.rel}: 純粋な層 (${f.layer}) で Math.random を参照している`);
      if (/(?<![.\w$])Date\b/.test(code)) violations.push(`${f.rel}: 純粋な層 (${f.layer}) で Date を参照している`);
      if (/(?<![.\w$])performance\b/.test(code)) violations.push(`${f.rel}: 純粋な層 (${f.layer}) で performance を参照している`);
    }
  }

  // 3. 隣に *.test.ts があるファイル (と、テストから値で辿れる依存先) は phaser を値で import しない
  const phaserValue = (f) => f.imports.some((im) => im.spec === 'phaser' && !im.typeOnly);
  const reported = new Set();
  for (const [abs, f] of info) {
    if (!f.isTest) continue;
    const seen = new Set();
    const stack = [[abs, [f.rel]]];
    while (stack.length > 0) {
      const [cur, chain] = stack.pop();
      if (seen.has(cur)) continue;
      seen.add(cur);
      const cf = info.get(cur);
      if (!cf) continue;
      if (phaserValue(cf) && !reported.has(cf.rel)) {
        reported.add(cf.rel);
        violations.push(`${cf.rel}: テストから辿れるファイルが phaser を値で import している (${chain.join(' → ')})。import type にするか、別ファイルに分ける (E-2)`);
      }
      for (const im of cf.imports) {
        if (im.target && !im.typeOnly) stack.push([im.target, [...chain, toRel(im.target)]]);
      }
    }
  }
  return { violations, fileCount: files.length };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const { violations, fileCount } = checkAll();
  if (violations.length > 0) {
    console.error(violations.join('\n'));
    console.error(`\n依存規則の違反: ${violations.length} 件 (${fileCount} ファイルを検査)`);
    process.exit(1);
  }
  console.log(`依存規則 OK (${fileCount} ファイルを検査)`);
}
