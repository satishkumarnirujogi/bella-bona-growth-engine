// Public holidays by German state, so that a new city only needs its state. "+39" is the number of days after Easter Sunday.
const EVERYWHERE: [string, string][] = [
  ["01-01", "New Year's Day"], ["-2", "Good Friday"], ["+1", "Easter Monday"], ["05-01", "Labour Day"], ["+39", "Ascension Day"],
  ["+50", "Whit Monday"], ["10-03", "German Unity Day"], ["12-25", "Christmas Day"], ["12-26", "Second Day of Christmas"],
];
const IN_SOME_STATES: [string, string, string][] = [
  ["01-06", "Epiphany (Heilige Drei Könige)", "BW BY ST"],
  ["03-08", "International Women's Day", "BE MV"],
  ["+60", "Corpus Christi (Fronleichnam)", "BW BY HE NW RP SL"],
  ["08-15", "Assumption Day (Mariä Himmelfahrt)", "SL"], // in Bavaria only in some towns, not in Nuremberg
  ["09-20", "World Children's Day", "TH"],
  ["10-31", "Reformation Day", "BB HB HH MV NI SH SN ST TH"],
  ["11-01", "All Saints' Day (Allerheiligen)", "BW BY NW RP SL"],
  ["repentance", "Day of Repentance (Buß- und Bettag)", "SN"],
];

/** The name of the public holiday on this date (YYYY-MM-DD). Without a state, a holiday in any state counts, so none is overlooked. */
export function holiday(date: string, state?: string): string | null {
  const isOn = (rule: string) => rule === "repentance" ? date === repentance(date) : /^[+-]/.test(rule)
    ? date === addDays(easter(Number(date.slice(0, 4))), Number(rule)) : date.slice(5) === rule;
  const national = EVERYWHERE.find(([rule]) => isOn(rule));
  if (national) return national[1];
  const regional = IN_SOME_STATES.find(([rule, , states]) => isOn(rule) && (!state || states.split(" ").includes(state)));
  return regional ? `${regional[1]}${state ? "" : ", in some German states"}` : null;
}

export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
export const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

/** The Wednesday before 23 November. */
function repentance(date: string): string {
  const day = `${date.slice(0, 4)}-11-22`;
  return addDays(day, -((weekday(day) + 4) % 7));
}

/** Easter Sunday, by the anonymous Gregorian algorithm. */
function easter(year: number): string {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${year}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String((n % 31) + 1).padStart(2, "0")}`;
}
