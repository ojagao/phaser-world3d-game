// 今日の日付の文字列 (端末のローカル日付)。flow は Date を使わないので、シーン側で作って渡す。
export function todayKey(): string {
  const d = new Date();
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
