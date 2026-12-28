import "server-only";
import { calendarProvider, overlaps } from "./calendar";
import { loadLead, loadSettings, sql } from "./context";

export type BookingForm = { kind: "tasting" | "demo"; starts_at: Date | null; people: number | null; food_wishes: string | null; notes: string | null };
export type Booking = BookingForm & { id: string; lead_id: string; status: "open" | "booked" | "cancelled"; calendar_event_id: string | null; calendar_url: string | null };

export const loadBookings = (leadId: string) => sql()<Booking[]>`
  select id, lead_id, kind, starts_at, people, food_wishes, notes, status, calendar_event_id, calendar_url
    from b2_outreach.booking where lead_id = ${leadId} and status <> 'cancelled' order by created_at desc`;

/** Puts the booking into our own calendar, if one is connected, and marks it as booked. A checked form replaces what the call
 *  noted. Nothing is stored before the calendar has accepted the time, so a refused change leaves the appointment as it was. */
export async function book(bookingId: string, form?: BookingForm): Promise<void> {
  const db = sql();
  const [stored] = await db<Booking[]>`select * from b2_outreach.booking where id = ${bookingId} and status <> 'cancelled'`;
  if (!stored) throw new Error("This appointment no longer exists");
  const booking = { ...stored, ...form };
  if (!booking.starts_at) throw new Error("Choose a date and time first");
  const { lead } = await loadLead(booking.lead_id);
  const { outreach, providers, timeZone } = await loadSettings(lead.campaign_id);
  const calendar = await calendarProvider(providers, timeZone);
  let event = { eventId: booking.calendar_event_id, url: booking.calendar_url };
  if (calendar) {
    const { minutes } = outreach.calendar;
    const taken = await calendar.busy(booking.starts_at, new Date(booking.starts_at.getTime() + minutes * 60_000));
    if (overlaps(taken, booking.starts_at, minutes, booking.calendar_event_id)) throw new Error("This time is already taken in the calendar");
    event = await calendar.save({
      title: `${booking.kind === "demo" ? "Demo" : "Tasting"}: ${lead.company_name} (simulation)`,
      // No notes and no names of people, because the calendar is outside this app and its deletion rules.
      text: [booking.people && `People: ${booking.people}`, booking.food_wishes && `Food: ${booking.food_wishes}`,
        "From a simulated call. Nobody at the company was contacted."].filter(Boolean).join("\n"),
      start: booking.starts_at, minutes,
    }, booking.calendar_event_id);
  }
  await db.begin(async (tx) => {
    await tx`update b2_outreach.booking set status = 'booked', kind = ${booking.kind}, starts_at = ${booking.starts_at},
      people = ${booking.people}, food_wishes = ${booking.food_wishes}, notes = ${booking.notes}, calendar_event_id = ${event.eventId}, calendar_url = ${event.url}, updated_at = now() where id = ${bookingId}`;
    await tx`update core.lead set stage = 'booked', next_step_at = ${booking.starts_at},
      -- the step that came out of the call stays, unless this booking has just settled it
      next_step = case when next_step like 'Confirm the time they asked for:%' or next_step = 'Offer a new appointment' or next_step is null
                       then ${booking.kind === "demo" ? "Prepare the demo" : "Prepare the tasting"} else next_step end
      where id = ${booking.lead_id}`;
    await tx`update core.task set done_at = now() where lead_id = ${booking.lead_id} and done_at is null and title like 'Confirm the time they asked for:%'`;
  });
}

export async function cancelBooking(bookingId: string): Promise<void> {
  const db = sql();
  const [booking] = await db<Booking[]>`select * from b2_outreach.booking where id = ${bookingId} and status <> 'cancelled'`;
  if (!booking) return;
  const { lead } = await loadLead(booking.lead_id);
  const { providers, timeZone } = await loadSettings(lead.campaign_id);
  if (booking.calendar_event_id) await (await calendarProvider(providers, timeZone))?.remove(booking.calendar_event_id);
  await db.begin(async (tx) => {
    await tx`update b2_outreach.booking set status = 'cancelled', updated_at = now() where id = ${bookingId}`;
    await tx`update core.lead set stage = 'engaged', next_step = 'Offer a new appointment', next_step_at = null where id = ${booking.lead_id} and stage = 'booked'`;
  });
}
