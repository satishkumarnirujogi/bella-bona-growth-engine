import "server-only";
import type { TransactionSql } from "postgres";
import { calendarProvider, overlaps } from "./calendar";
import { loadLead, loadSettings, sql } from "./context";
import { assertMayContact } from "@/shared/do-not-contact";

export type BookingForm = { kind: "tasting" | "demo"; starts_at: Date | null; people: number | null; food_wishes: string | null; notes: string | null };
export type Booking = BookingForm & { id: string; lead_id: string; call_id: string | null; status: "open" | "booked" | "cancelled"; calendar_event_id: string | null; calendar_url: string | null };

export const loadBookings = (leadId: string) => sql()<Booking[]>`
  select id, lead_id, call_id, kind, starts_at, people, food_wishes, notes, status, calendar_event_id, calendar_url
    from b2_outreach.booking where lead_id = ${leadId} and status <> 'cancelled' order by created_at desc`;

/** Tells the CRM about an appointment. The company page shows the newest event of each booking. */
export async function recordAppointment(tx: TransactionSql, campaignId: string, booking: Pick<Booking, "id" | "lead_id" | "kind" | "starts_at">, status: Booking["status"]): Promise<void> {
  const kind = booking.kind === "demo" ? "Demo" : "Tasting";
  await tx`insert into core.event (type, campaign_id, lead_id, summary, data, is_simulated) values ('appointment.changed', ${campaignId}, ${booking.lead_id},
    ${status === "open" ? `${kind} wished, to be confirmed` : `${kind} ${status}`},
    ${tx.json({ booking_id: booking.id, kind: booking.kind, status, starts_at: booking.starts_at && new Date(booking.starts_at).toISOString() })}, true)`;
}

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
  const { minutes } = outreach.calendar;
  // Without a connected calendar, only the other appointments in this app can be checked.
  const [other] = await db`select 1 from b2_outreach.booking where status = 'booked' and id <> ${bookingId}
    and starts_at > ${booking.starts_at}::timestamptz - make_interval(mins => ${minutes}) and starts_at < ${booking.starts_at}::timestamptz + make_interval(mins => ${minutes})`;
  if (other) throw new Error("This time is already taken in the calendar");
  const calendar = await calendarProvider(providers, timeZone);
  let event = { eventId: booking.calendar_event_id, url: booking.calendar_url };
  if (calendar) {
    const taken = await calendar.busy(booking.starts_at, new Date(booking.starts_at.getTime() + minutes * 60_000));
    if (overlaps(taken, booking.starts_at, minutes, booking.calendar_event_id)) throw new Error("This time is already taken in the calendar");
    event = await calendar.save({
      title: `${booking.kind === "demo" ? "Demo" : "Tasting"}: ${lead.company_name} (simulation)`,
      // No notes and no names of people, because the calendar is outside this app and its deletion rules.
      text: [booking.people && `People: ${booking.people}`, booking.food_wishes && `Food: ${booking.food_wishes}`,
        `${booking.call_id ? "From a simulated call" : "Added by hand"}. Nobody at the company was contacted.`].filter(Boolean).join("\n"),
      start: booking.starts_at, minutes,
    }, booking.calendar_event_id);
  }
  await db.begin(async (tx) => {
    await tx`update b2_outreach.booking set status = 'booked', kind = ${booking.kind}, starts_at = ${booking.starts_at},
      people = ${booking.people}, food_wishes = ${booking.food_wishes}, notes = ${booking.notes}, calendar_event_id = ${event.eventId}, calendar_url = ${event.url}, updated_at = now() where id = ${bookingId}`;
    await tx`update core.lead set stage = 'booked', next_step_at = ${booking.starts_at},
      -- the step that came out of the call stays, unless this booking has just settled it
      next_step = case when ${!stored.call_id && stored.status === "open"} or next_step like 'Confirm the time they asked for:%' or next_step = 'Offer a new appointment' or next_step is null
                       then ${booking.kind === "demo" ? "Prepare the demo" : "Prepare the tasting"} else next_step end
      where id = ${booking.lead_id}`;
    await tx`update core.task set done_at = now() where lead_id = ${booking.lead_id} and done_at is null and title like 'Confirm the time they asked for:%'`;
    await recordAppointment(tx, lead.campaign_id, booking, "booked");
  });
}

/** Books a time that a colleague picked. An appointment this company only wished for so far becomes this one. */
export async function addBooking(leadId: string, form: BookingForm & { starts_at: Date }): Promise<void> {
  const db = sql();
  if (form.starts_at < new Date()) throw new Error("This time is in the past");
  await assertMayContact(db, leadId);
  const [wish] = await db<Booking[]>`select * from b2_outreach.booking where lead_id = ${leadId} and status = 'open' order by created_at desc limit 1`;
  if (wish) return book(wish.id, { ...form, people: form.people ?? wish.people, food_wishes: form.food_wishes ?? wish.food_wishes, notes: form.notes ?? wish.notes });
  const [{ id }] = await db<{ id: string }[]>`insert into b2_outreach.booking (lead_id, kind) values (${leadId}, ${form.kind}) returning id`;
  try {
    await book(id, form);
  } catch (error) {
    await db`delete from b2_outreach.booking where id = ${id} and status = 'open'`;
    throw error;
  }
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
    await recordAppointment(tx, lead.campaign_id, booking, "cancelled");
  });
}
