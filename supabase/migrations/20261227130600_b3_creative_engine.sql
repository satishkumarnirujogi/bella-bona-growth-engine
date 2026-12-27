-- Creative engine: angles and the brand kit are rows, so a new idea, look or language needs no code.
set role b3_creative;

create table b3_creative.angle (
  key        text primary key check (key ~ '^[a-z0-9_]+$'),
  label      text not null,
  idea       text not null,              -- the story or joke, for the writer
  look       text not null,              -- art direction for photos
  layout     text not null default 'photo',   -- a layout from builds/b3_creative/layouts.tsx
  music      text not null default 'playful', -- a file assets/music-<name>.mp3
  personas   text[] not null default '{}',    -- best fit first; empty = anyone
  formats    text[] not null default '{}',    -- empty = every format
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

create table b3_creative.kit (           -- campaign_id null = default; a city's row overrides top-level keys
  campaign_id uuid references core.campaign (id) on delete cascade,
  value       jsonb not null,
  unique nulls not distinct (campaign_id)
);

alter table b3_creative.creative
  add column content_hash text,
  add column cost_usd numeric(10,4) not null default 0;
create index on b3_creative.creative (brief_id);
create index on b3_creative.brief (campaign_id, batch);

insert into b3_creative.kit (value) values ($json${
  "colors": {"green": "#024930", "lime": "#E5FFA6", "ink": "#1D0505", "blush": "#FFF0ED", "white": "#FFFFFF"},
  "tone": "Dry, warm, a little absurd. Like a colleague with good timing, never like an advert. In German use the informal plural (ihr, euch, euer). Short sentences. No exclamation marks, no superlatives, no emoji, no dashes as punctuation.",
  "claims": [
    "Employees order individually on the Bella&Bona platform.",
    "The menu rotates weekly and has about 25 dishes.",
    "Meals cost 7.90 to 10.40 euros. Companies can subsidise them and choose how much.",
    "Fresh meals are delivered to the office.",
    "There are dishes for different diets, and allergens are labelled.",
    "Meals come in reusable packaging.",
    "The company needs no kitchen of its own.",
    "More than 300 companies in Munich, Berlin and NRW already order. Never say or imply that companies in another city do.",
    "A meal subsidy can have tax advantages in Germany. Give no amounts and no advice.",
    "The free online calculator shows what a lunch subsidy would cost the company."
  ],
  "served_cities": ["München", "Berlin", "Düsseldorf", "Köln"],
  "allowed_numbers": ["12", "12:00", "12:30", "13", "13:00"],
  "ctas": {
    "de": ["Zuschuss berechnen", "Jetzt durchrechnen", "Kosten ansehen"],
    "en": ["Calculate the subsidy", "Run the numbers", "See the cost"]
  },
  "image_style": "Editorial advertising photograph, natural texture, one clear subject, considered light, slightly deadpan humour. Setting: a present-day German office. Food looks fresh and generous, in sturdy matte dark-green reusable bowls. People only as hands, backs or silhouettes, never a recognisable face. Every arm enters from the edge of the frame and is complete up to it. No text, letters, numbers, logos or brand names anywhere. No screens with content.",
  "labels": {
    "de": {"image": "Symbolbild, KI-generiert", "voice": "Bilder und Stimmen KI-generiert", "scene": "Fiktive Szene", "spoken": "Dieser Spot wurde mit KI-Stimmen produziert.", "soon": "Bald in {city}", "here": "In {city}"},
    "en": {"image": "Illustration, AI-generated", "voice": "Images and voices AI-generated", "scene": "Fictional scene", "spoken": "This spot was made with AI voices.", "soon": "Coming to {city} soon", "here": "In {city}"}
  },
  "voices": {
    "de": {"announcer": "de-DE-Mia:MAI-Voice-2.1-Flash", "a": "de-DE-Klaus:MAI-Voice-2.1-Flash", "b": "de-DE-Harper:MAI-Voice-2.1-Flash"},
    "en": {"announcer": "en-GB-Emily:MAI-Voice-2.1-Flash", "a": "en-US-Grant:MAI-Voice-2.1-Flash", "b": "en-US-Harper:MAI-Voice-2.1-Flash"}
  },
  "sizes": {
    "meta": {"static": [1080, 1350], "carousel": [1080, 1080], "video": [1080, 1920], "audio": [1080, 1920]},
    "linkedin": {"static": [1080, 1080], "carousel": [1080, 1350], "video": [1080, 1350], "audio": [1080, 1080]}
  },
  "mix": {"static": 12, "carousel": 7, "video": 7, "audio": 4},
  "clip_seconds": 5,
  "explore_share": 0.4
}$json$);

insert into b3_creative.angle (key, label, idea, look, layout, music, personas, formats) values
 ('group_chat', 'The daily lunch chat', 'Every day the same office chat: "Lunch?" and then an endless negotiation in which nobody decides. The chat is the comedy. The way out: everyone orders for themselves.', 'A phone lying face down next to an empty plate on a meeting table, everyone else just leaving the frame.', 'chat', 'playful', '{office_manager,hr}', '{}'),
 ('fridge_crime', 'True crime in the office fridge', 'A deadpan true-crime story. The victim: a labelled lunch box. The scene: the shared fridge. The motive: hunger. Investigations stop on the day lunch is delivered.', 'Hard flash, deep green shadows, an emptied lunch box in an open office fridge at night with a blank yellow evidence card beside it.', 'photo', 'noir', '{office_manager,facility_manager}', '{}'),
 ('sandwich_obituary', 'Obituary for the desk sandwich', 'A solemn death notice for the cheese sandwich eaten alone at the desk. Dry, affectionate, formal obituary language. It leaves behind crumbs in the keyboard.', 'A cling-filmed cheese sandwich lying in state on a dark green velvet cushion, one white lily beside it, large plain wall above.', 'notice', 'noir', '{ceo,hr}', '{}'),
 ('honest_receipt', 'The honest receipt', 'A till receipt that lists what the lunch break really costs: the walk, the queue, the discussion about where to go. Items are hours and nerves, not invented euro amounts. Last item: a dish at our real price.', 'A crumpled blank paper receipt curling out of a small printer on a clean desk, hard side light.', 'receipt', 'playful', '{finance,procurement}', '{}'),
 ('meeting_you_accept', 'The only meeting you accept', 'A calendar invitation: lunch. No agenda, no slides, no minutes, nobody shares a screen. The one meeting everybody accepts at once.', 'An empty meeting room with a long table laid with fresh lunch bowls instead of laptops, warm noon light.', 'calendar', 'playful', '{ceo,hr,office_manager}', '{}'),
 ('canteen_without_kitchen', 'A canteen without the kitchen', 'What an own canteen brings along (extractor fan, cold store, shift plan) against what the team really wanted: lunch. A sober, slightly absurd comparison.', 'A single dark-green lunch bowl on a pallet in the middle of a huge empty industrial kitchen shell, wide shot.', 'compare', 'playful', '{facility_manager,finance}', '{}'),
 ('invisible_heroine', 'What the office manager also does', 'Told from inside the head of the person who looks after everything: the plant, the printer, the parcel, the wrong pizza list. One thing falls off the list. Respectful, never patronising.', 'A crowded desk corner seen from above: keys, tape, a parcel, a plant, a paper list, and one hand crossing out a single line.', 'note', 'playful', '{office_manager}', '{}'),
 ('impossible_table', 'One table, no compromise', 'One team, completely different tastes: vegan, hungry, no coriander, "just a salad" and "just a salad" who then eats everyone else''s chips. They still eat together because everyone picks their own dish.', 'Top-down table with six very different fresh dishes in dark-green reusable bowls, several hands reaching in from the edges, large calm surface in the top third.', 'photo', 'playful', '{hr,office_manager}', '{}'),
 ('diary_of_a_bowl', 'Diary of a reusable bowl', 'First-person diary of a reusable bowl: Monday pasta, Tuesday curry, washed, back again. It has seen more of the office than most managers. Life goal: never to be a bin.', 'Heroic close-up portrait of one matte dark-green reusable bowl on an office windowsill at dawn, city out of focus.', 'note', 'playful', '{facility_manager,procurement}', '{}'),
 ('lunch_forecast', 'The lunch weather forecast', 'A weather report for the office lunch: a low over the meeting room towards noon, gusts of hunger, clearing up from the kitchenette with fresh dishes. Strict weather presenter language.', 'Steam rising like clouds from a row of fresh lunch bowls on a long table by a window with real grey rain clouds outside.', 'photo', 'playful', '{}', '{}'),
 ('fruit_basket', 'The benefit that is not a fruit basket', 'Every job advert promises a fruit basket. A gentle joke about the lonely banana, and what a benefit feels like that people use every day.', 'One lonely overripe banana in a large elegant empty bowl on a reception desk, museum lighting.', 'type', 'playful', '{hr,ceo}', '{}'),
 ('office_magnet', 'A reason to come in', 'Office days do not need another rule. They need something to look forward to. Tone: relaxed, no moralising about home office.', 'A row of empty office chairs all turned towards one table by the window with fresh lunch bowls on it, low sun.', 'photo', 'playful', '{ceo,facility_manager,hr}', '{}'),
 ('local_habit', 'The local lunch question', 'Start from a real, commonly known food habit or word of the campaign city and its region, treat it with affection, and turn it to lunch at work. Use only habits that are widely known and true. Example for Nuremberg: three small sausages in a roll.', 'The well-known local dish of the campaign city, beautifully lit on an office desk between a keyboard and a notebook.', 'photo', 'playful', '{}', '{}'),
 ('predictable_line', 'The calmest line in the budget', 'For people who love a predictable number. Lunch as the calmest line of the whole budget: the company chooses its share and knows it beforehand. Quietly funny about surprises in all other lines.', 'A perfectly tidy desk with one ruler-straight row of small dark-green bowls like a bar chart, all the same height.', 'type', 'playful', '{finance,procurement}', '{}'),
 ('sound_of_noon', 'The sound of noon', 'Told by sounds and words for sounds: typing gets slower, a stomach joins the call unmuted, a lid opens, then quiet, because everyone is eating.', 'Extreme close-up of a hand lifting the lid off a steaming fresh dish in a dark-green reusable bowl, dark background, drops of condensation.', 'photo', 'noir', '{}', '{audio,video}');

reset role;
