-- Starting configuration. Everything here is data: change it in the console, not in code.
insert into core.vocab (kind, key, label, config) values
 ('persona','office_manager','Office Manager','{"cares_about":["convenience","reliability","less admin"]}'),
 ('persona','hr','HR / People & Culture','{"cares_about":["benefits","retention","employer branding"]}'),
 ('persona','facility_manager','Workplace / Facility Manager','{"cares_about":["operational efficiency","reliable service"]}'),
 ('persona','finance','CFO / Finance','{"cares_about":["budget control","predictable cost"]}'),
 ('persona','ceo','CEO / Managing Director','{"cares_about":["culture","employee satisfaction"]}'),
 ('persona','procurement','Procurement','{"cares_about":["price","supplier reliability","contract terms"]}'),
 ('signal_type','office_move','New or moved office','{"points":10}'),
 ('signal_type','hiring_office_hr','Hiring for office or HR roles','{"points":8}'),
 ('signal_type','headcount_growth','Growing on-site headcount','{"points":8}'),
 ('signal_type','new_benefits','New or advertised benefits','{"points":6}'),
 ('signal_type','provider_change','Replacing a food provider','{"points":10}'),
 ('signal_type','return_to_office','Return-to-office policy','{"points":8}'),
 ('signal_type','funding','Funding or expansion news','{"points":6}'),
 ('fact_key','headcount_onsite','Estimated headcount on site','{"type":"number"}'),
 ('fact_key','headcount_total','Total headcount','{"type":"number"}'),
 ('fact_key','has_canteen','Has a canteen','{"type":"boolean"}'),
 ('fact_key','lunch_solution','Current lunch solution','{"type":"string"}'),
 ('fact_key','onsite_share','Share working on site, 0 to 1','{"type":"number"}'),
 ('stage','new','New','{"order":1}'),
 ('stage','drafted','Outreach drafted','{"order":2}'),
 ('stage','contacted','Contacted (simulated in the trial)','{"order":3}'),
 ('stage','engaged','Replied or signed up','{"order":4}'),
 ('stage','qualified','Qualified','{"order":5}'),
 ('stage','booked','Demo or tasting booked','{"order":6}'),
 ('stage','lost','Not a fit or not interested','{"order":7}'),
 ('channel','email','Email','{}'), ('channel','linkedin','LinkedIn','{}'), ('channel','phone','Phone','{}'),
 ('format','static','Static image','{}'), ('format','carousel','Carousel','{}'),
 ('format','video','Short video','{}'), ('format','audio','Audio spot','{}'),
 ('event_type','lead.scored','Lead scored','{"by":"b1_leads","data":{"score":"number"}}'),
 ('event_type','sequence.drafted','Outreach sequence drafted','{"by":"b2_outreach","data":{"sequence_id":"string","steps":"number"}}'),
 ('event_type','call.completed','Voice call finished','{"by":"b2_outreach","data":{"call_id":"string","outcome":"string","objections":"array"}}'),
 ('event_type','creative.ready','Creative passed the quality check','{"by":"b3_creative","data":{"creative_key":"string","persona":"string","angle":"string","format":"string"}}'),
 ('event_type','inbound.submitted','Lead magnet submitted','{"by":"b4_inbound","data":{"submission_id":"string","contact_id":"string","call_consent":"boolean"}}'),
 ('event_type','followup.sent','Follow-up fired','{"by":"b4_inbound","data":{"kind":"string"}}'),
 ('event_type','approval.decided','Draft approved or rejected','{"by":"b0_console","data":{"approval_id":"string","status":"string"}}');

insert into core.setting (key, value) values
 ('contract_version', '"1.0.0"'),
 ('icp', '{"headcount_min":50,"headcount_max":null,"industries":["tech","professional services","finance","media","pharma","industrial"]}'),
 ('scoring', '{"size_fit":25,"industry_fit":15,"canteen_fit":20,"signals":30,"decision_maker":10}'),
 ('providers', '{"text":null,"image":null,"video":null,"speech":null,"transcription":null,"email":null,"search":null}'),
 ('brand', '{"meal_price_min_eur":7.90,"meal_price_max_eur":10.40,"dishes_per_week":25,"customer_claim":"more than 300 companies in Munich, Berlin and NRW","forbidden":["invented customers","fake reviews","AI people shown as real customers or staff"]}'),
 ('outreach', '{"mode":"simulation","top_n":10,"min_steps":3}');

insert into core.campaign (key, city, config) values
 ('nuremberg', 'Nürnberg', '{"nearby_towns":["Fürth","Erlangen","Schwabach"],"radius_km":25}');
