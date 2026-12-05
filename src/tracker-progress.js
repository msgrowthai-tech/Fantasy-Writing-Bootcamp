const daysPerWeek = 7;
const millisecondsPerDay = 86_400_000;

const day = (value) => Date.parse(value) / millisecondsPerDay;
export function expectedModule(start, pauses, today, moduleCount = 12) {
  const first = day(start);
  const last = day(today);
  if (!Number.isFinite(first) || first > last) return null;
  const ranges = pauses
    .map((pause) => [
      Math.max(first, day(pause.start)),
      Math.min(last, pause.end ? day(pause.end) : last),
    ])
    .filter(([from, to]) => from <= to)
    .sort(([a], [b]) => a - b);
  let paused = 0;
  let coveredThrough = first - 1;
  for (const [from, to] of ranges) {
    paused += Math.max(0, to - Math.max(from, coveredThrough + 1) + 1);
    coveredThrough = Math.max(coveredThrough, to);
  }
  return Math.min(
    moduleCount,
    1 + Math.floor(Math.max(0, last - first - paused) / daysPerWeek),
  );
}
