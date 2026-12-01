begin;

drop function if exists public.get_website_widget_usage_summary(uuid, integer);
drop table if exists public.website_widget_usage_events;

commit;
