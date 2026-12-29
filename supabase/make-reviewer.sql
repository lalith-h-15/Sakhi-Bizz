-- Makes an account a group reviewer. Run it in the Supabase SQL editor, after creating the account under Authentication, Users.
-- Change the three texts. A reviewer account should not also keep a business in SakhiBiz.
insert into private.reviewers (user_id, name, group_name)
select id, 'Name of the reviewer', 'Name of the group' from auth.users where email = 'reviewer@example.com'
on conflict (user_id) do update set name = excluded.name, group_name = excluded.group_name, active = true
returning name, group_name, code;

-- To end it: update private.reviewers set active = false where user_id = (select id from auth.users where email = 'reviewer@example.com');
