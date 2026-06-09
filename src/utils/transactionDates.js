export function buildTransactionDate(dateText, existingDate = new Date()) {
  const [year, month, day] = String(dateText || '')
    .split('-')
    .map((value) => Number(value));

  if (!year || !month || !day) {
    return new Date(existingDate || Date.now()).toISOString();
  }

  const timeSource = existingDate ? new Date(existingDate) : new Date();
  const safeTimeSource = Number.isNaN(timeSource.getTime()) ? new Date() : timeSource;
  const mergedDate = new Date(
    year,
    month - 1,
    day,
    safeTimeSource.getHours(),
    safeTimeSource.getMinutes(),
    safeTimeSource.getSeconds(),
    safeTimeSource.getMilliseconds()
  );

  return mergedDate.toISOString();
}
