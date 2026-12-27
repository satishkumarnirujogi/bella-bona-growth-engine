/** MOCK CALENDAR. Offers two times on each of the next two free working days, starting a week from now. */
const HOLIDAYS = new Set(["01-01", "01-06", "05-01", "10-03", "11-01", "12-24", "12-25", "12-26", "12-31"]);

export function offerSlots(timeZone: string, now = new Date()): string[] {
  const slots: string[] = [];
  for (let day = 7; slots.length < 4; day++) {
    const date = new Date(now.getTime() + day * 86_400_000).toLocaleDateString("en-CA", { timeZone });
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    if (weekday === 0 || weekday === 6 || HOLIDAYS.has(date.slice(5))) continue;
    slots.push(zoned(date, 10, timeZone), zoned(date, 14, timeZone));
  }
  return slots;
}

function zoned(date: string, hour: number, timeZone: string): string {
  const guess = new Date(`${date}T${String(hour).padStart(2, "0")}:00:00Z`);
  const shown = Number(guess.toLocaleString("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" }));
  return new Date(guess.getTime() - (shown - hour) * 3_600_000).toISOString();
}

export const sayTime = (iso: string, language: string, timeZone: string) =>
  new Date(iso).toLocaleString(language, { timeZone, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
