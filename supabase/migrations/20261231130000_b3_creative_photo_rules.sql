-- Photo rules after the first batch: whole people or none, few objects, nothing cut off. Rows only, no change to tables.
set role b3_creative;

update b3_creative.kit set value = value || $json${
  "image_style": "A real photograph by a food photographer, 50 mm lens, natural daylight, true colours, fine natural texture, small imperfections. Not glossy, no dramatic glow. Setting: a present-day German office, tidy and plain. One clear subject and at most four other things, each whole, standing on its own with a gap to the next. No plants, vases or carafes near food. Bowls and plates are complete inside the picture. Food is a dish that people know, fresh and generous, in matte dark-green reusable bowls, each bowl a different dish, cut and arranged by hand rather than in perfect patterns. At most six bowls. Usually no people. If the idea needs people, one or two whole persons with head, body and both arms in the picture, from behind or from the side at some distance, faces turned away. Never a hand or an arm without its person. Steam only from hot dishes and hardly visible. No text, letters, numbers, logos or brand names anywhere. No screens with content."
}$json$ where campaign_id is null;

update b3_creative.angle set look = v.look from (values
 ('group_chat', 'A phone lying face down next to an empty plate on a meeting table, empty chairs around it.'),
 ('invisible_heroine', 'A tidy desk corner seen from above: a bunch of keys, a roll of tape, a small parcel and a blank paper list with a pen on it. No people.'),
 ('impossible_table', 'Top-down table with six very different fresh dishes in dark-green reusable bowls, set apart from each other, cutlery beside them, large calm surface around. No people.'),
 ('lunch_forecast', 'Two or three fresh lunch bowls on a plain table by a large window, real grey rain clouds outside.'),
 ('sound_of_noon', 'Close-up of one steaming fresh dish in a dark-green reusable bowl, its lid leaning beside it, dark background. No people.')
) as v (key, look) where angle.key = v.key;

reset role;
