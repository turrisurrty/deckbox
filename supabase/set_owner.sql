-- Run by hand in the Supabase SQL editor AFTER you have signed up in DeckBox.
-- A second owner is rejected by the unique index profiles_single_owner.
update public.profiles set role = 'owner', blocked = false where email = 'you@example.com';
