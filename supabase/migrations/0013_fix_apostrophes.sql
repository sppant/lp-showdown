-- Six titles were stored with scrambled apostrophes (a UTF-8 curly apostrophe re-read as Mac Roman).
-- Rewrite them with the correct character. chr(8217) is the right single quotation mark.
update public.songs set title = 'I' || chr(8217) || 'll Be Gone'        where slug = 'lt-05-ill-be-gone';
update public.songs set title = 'Don' || chr(8217) || 't Stay'          where slug = 'met-02-dont-stay';
update public.songs set title = 'Nobody' || chr(8217) || 's Listening'  where slug = 'met-11-nobodys-listening';
update public.songs set title = 'What I' || chr(8217) || 've Done'      where slug = 'mtm-06-what-ive-done';
update public.songs set title = 'Valentine' || chr(8217) || 's Day'     where slug = 'mtm-09-valentines-day';
update public.songs set title = 'Until It' || chr(8217) || 's Gone'     where slug = 'thp-07-until-its-gone';
