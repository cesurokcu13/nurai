const readingClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Istanbul',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});

export function getReadingDay(now = new Date()) {
  const parts = Object.fromEntries(readingClock.formatToParts(now).map(({ type, value }) => [type, value]));
  return {
    dateStr: `${parts.year}-${parts.month}-${parts.day}`,
    secondsUntilDeadline: 23 * 3600 + 30 * 60 - (Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second))
  };
}

export function validateReadingDate(dateStr, now = new Date()) {
  const today = getReadingDay(now);
  if (dateStr !== today.dateStr) {
    throw new Error('Yalnızca bugünün okumasını kaydedebilirsiniz.');
  }
  if (today.secondsUntilDeadline <= 0) {
    throw new Error('Bugün için veri girişi saat 23:30 itibarıyla kapanmıştır.');
  }
}
