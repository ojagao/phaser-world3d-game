// 使い方: node scripts/typecheck-scope.mjs <パス…>
// `tsc --noEmit --pretty false` を実行し、指定したパスで始まるファイルのエラーだけを表示する。
// 1件でもあれば終了コード 1 (並列の波で、他モジュールの書きかけのエラーに巻き込まれないため)。
import { spawnSync } from 'node:child_process';
import { resolve, relative, sep } from 'node:path';

const root = process.cwd();
const scopes = process.argv.slice(2).map((p) => {
  const rel = relative(root, resolve(root, p)).split(sep).join('/');
  return rel === '' ? '.' : rel;
});

if (scopes.length === 0) {
  console.error('使い方: node scripts/typecheck-scope.mjs <ディレクトリやファイル…>');
  process.exit(2);
}

const tsc = spawnSync('npx', ['--no-install', 'tsc', '--noEmit', '--pretty', 'false'], { cwd: root, encoding: 'utf8', shell: false });
if (tsc.error) {
  console.error(`tsc を起動できませんでした: ${tsc.error.message}`);
  process.exit(2);
}

const FILE_LINE = /^([^\s(][^(]*)\((\d+),(\d+)\):/;
const inScope = (file) => scopes.some((s) => s === '.' || file.startsWith(s));

const lines = `${tsc.stdout ?? ''}${tsc.stderr ?? ''}`.split('\n');
const out = [];
let keep = false;
for (const line of lines) {
  const m = FILE_LINE.exec(line);
  if (m) {
    keep = inScope(m[1].split(sep).join('/').replace(/^\.\//, ''));
  } else if (line.length > 0 && !/^\s/.test(line)) {
    // ファイルに紐づかない行 (tsconfig のエラーなど) は常に表示する
    keep = true;
  }
  if (keep && line.length > 0) out.push(line);
}

if (out.length > 0) {
  console.error(out.join('\n'));
  console.error(`\n型エラー: 指定範囲 (${scopes.join(', ')}) に ${out.filter((l) => FILE_LINE.test(l) || !/^\s/.test(l)).length} 件`);
  process.exit(1);
}
console.log(`型チェック OK (${scopes.join(', ')})`);
