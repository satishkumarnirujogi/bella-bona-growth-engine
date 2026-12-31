-- An office must be recognised as one at first glance, and an arm may be hidden behind its body. Rows only, no change to tables.
set role b3_creative;

update b3_creative.kit set value = jsonb_set(value, '{image_style}', to_jsonb(replace(replace(replace(value->>'image_style',
  'Setting: a present-day German office, tidy and plain. One clear subject and at most four other things, each whole, standing on its own with a gap to the next.',
  'Setting: a present-day German office that nobody could mistake for a home. Whenever a scene is at work, show the room and not only a table, with at least two of these in the background, softly out of focus: a row of desks with dark monitors, office chairs on castors, a glass wall of a meeting room, ceiling panels with office lights, shelves with plain folders, an empty whiteboard. No living room, no home kitchen, no dining room furniture. In front: one clear subject and at most four other things, each whole, standing on its own with a gap to the next.'),
  'one or two whole persons with head, body and both arms in the picture, from behind',
  'one to three whole persons with head and body in the picture, in everyday office clothes, from behind'),
  'Never a hand or an arm without its person.',
  'An arm may be hidden behind its body. Never a hand or an arm without its person.')))
 where value ? 'image_style';

update b3_creative.angle set look = 'Two or three colleagues eating lunch together at a long table in an open-plan office, desks with dark monitors, office chairs and a glass meeting room behind them.'
 where key = 'office_lunch' and look = 'office look';

reset role;
