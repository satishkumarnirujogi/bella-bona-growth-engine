import { addDays, holiday, weekday } from "./holidays";

/** Which times we offer at all. Without a connected calendar (calendar.ts) every one of them counts as free. */
export type Calendar = {
  lead_days: number; // the first appointment is this many working days after the call
  working_days: number; // how many days are offered from then on
  times: string[]; // "HH:MM"
  minutes: number; // length of one appointment
  closed: string[]; // "MM-DD" every year, or "YYYY-MM-DD" once
};
export const DEFAULT_CALENDAR: Calendar = {
  lead_days: 2, working_days: 10, minutes: 60, times: ["10:00", "11:00", "12:00", "13:00", "14:00", "15:00"], closed: ["12-24", "12-31"],
};

const today = (timeZone: string, now: Date) => now.toLocaleDateString("en-CA", { timeZone });
export const reasonClosed = (date: string, calendar: Calendar, state?: string) =>
  holiday(date, state) ?? (calendar.closed.includes(date) || calendar.closed.includes(date.slice(5)) ? "Bella&Bona is closed" : null);

export function offerSlots(timeZone: string, calendar: Calendar, state?: string, now = new Date()): string[] {
  const slots: string[] = [];
  const last = (calendar.lead_days + calendar.working_days) * 2 + 30; // ends even if nearly every day is closed
  const from = Math.max(calendar.lead_days, 1); // never today: the call is still going on
  for (let day = 1, open = 1; open < from + calendar.working_days && day < last; day++) {
    const date = addDays(today(timeZone, now), day);
    if ([0, 6].includes(weekday(date)) || reasonClosed(date, calendar, state)) continue;
    if (open >= from) slots.push(...calendar.times.map((time) => atLocal(date, time, timeZone)));
    open++;
  }
  return slots;
}

/** Working days from today to the last slot on which nobody can come, with the reason, so that the agent can explain it. */
export function closedDays(slots: string[], timeZone: string, calendar: Calendar, state?: string, now = new Date()): { date: string; reason: string }[] {
  const days: { date: string; reason: string }[] = [];
  const end = slots.length ? today(timeZone, new Date(slots.at(-1)!)) : "";
  for (let date = today(timeZone, now); date <= end; date = addDays(date, 1)) {
    const reason = reasonClosed(date, calendar, state);
    if (reason && ![0, 6].includes(weekday(date))) days.push({ date, reason });
  }
  return days;
}

/** The moment at which clocks in this time zone show this date and time. */
export function atLocal(date: string, time: string, timeZone: string): string {
  const guess = new Date(`${date}T${time}:00Z`);
  const shown = new Date(`${guess.toLocaleString("sv-SE", { timeZone }).replace(" ", "T")}Z`);
  return new Date(guess.getTime() - (shown.getTime() - guess.getTime())).toISOString();
}

export const sayDay = (date: string, language: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString(language, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });

export const sayTime = (iso: string, language: string, timeZone: string) =>
  new Date(iso).toLocaleString(language, { timeZone, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

/** One line per day: "Monday 4 January: 10:00, 11:00". */
export function sayDays(slots: string[], language: string, timeZone: string): string[] {
  const days = new Map<string, string[]>();
  for (const slot of slots) {
    const date = today(timeZone, new Date(slot));
    const time = new Date(slot).toLocaleTimeString("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" });
    days.set(date, [...(days.get(date) ?? []), time]);
  }
  return [...days].map(([date, times]) => `${sayDay(date, language)}: ${times.join(", ")}`);
}

/** Language models sometimes say a date with the wrong weekday ("Tuesday the 13th of January"), so it is corrected before it is spoken. */
export function fixWeekdays(text: string, language: string, now = new Date()): string {
  const names = (count: number, date: (i: number) => Date, part: "weekday" | "month") => Array.from({ length: count }, (_, i) =>
    new Intl.DateTimeFormat(language, { timeZone: "UTC", day: "numeric", month: "long", weekday: "long" })
      .formatToParts(date(i)).find((p) => p.type === part)!.value);
  const weekdays = names(7, (i) => new Date(Date.UTC(2023, 0, 1 + i)), "weekday"); // a Sunday
  const months = names(12, (i) => new Date(Date.UTC(2023, i, 1)), "month");
  const spoken = new RegExp(`(${weekdays.join("|")})(,?\\s+(?:\\p{L}+\\s+)?(\\d{1,2})(?:\\.|\\p{L}{2})?\\s+(?:\\p{L}+\\s+)?(${months.join("|")}))`, "gu");
  return text.replace(spoken, (_, _said, rest: string, day: string, month: string) => {
    const year = now.getUTCFullYear();
    const inYear = (y: number) => new Date(Date.UTC(y, months.indexOf(month), Number(day), 12));
    const date = inYear(year).getTime() < now.getTime() - 86_400_000 ? inYear(year + 1) : inYear(year);
    return weekdays[date.getUTCDay()] + rest;
  });
}

/** When to call somebody who asked for it: after the waiting time, on a working day, within the calling hours. */
export function dueAt(asked: Date, rules: { wait_minutes: number; from: string; to: string }, timeZone: string, calendar: Calendar, state?: string): Date {
  const wanted = new Date(asked.getTime() + rules.wait_minutes * 60_000);
  for (let day = 0; day < 60; day++) {
    const date = addDays(today(timeZone, wanted), day);
    if ([0, 6].includes(weekday(date)) || reasonClosed(date, calendar, state)) continue;
    const opens = new Date(atLocal(date, rules.from, timeZone)), closes = new Date(atLocal(date, rules.to, timeZone));
    if (wanted < opens) return opens;
    if (wanted < closes) return wanted;
  }
  return wanted;
}
