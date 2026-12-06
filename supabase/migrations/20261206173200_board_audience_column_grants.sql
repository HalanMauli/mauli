begin;
revoke insert, update on public.family_board_posts from authenticated;
grant insert (family_id, title, body, image_file_id, visible_to_all) on public.family_board_posts to authenticated;
grant update (title, body, image_file_id, updated_at, visible_to_all) on public.family_board_posts to authenticated;
commit;
