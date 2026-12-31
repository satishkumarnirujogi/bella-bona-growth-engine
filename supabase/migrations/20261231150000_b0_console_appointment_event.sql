set role b0_console;
-- Shows the appointments of a company on its page. The newest event of a booking counts; "open" is a wish that nobody has confirmed yet.
insert into core.vocab (kind, key, label, config) values
 ('event_type', 'appointment.changed', 'Appointment', '{"by":"b2_outreach","data":{"booking_id":"string","kind":"string","status":"string"}}')
on conflict (kind, key) do nothing;
reset role;
