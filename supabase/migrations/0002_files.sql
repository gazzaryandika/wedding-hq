-- Uploads for Wedding HQ (P13 §6.2 File dan link, P14 proof of payment).
-- One private bucket. Only the two member accounts can read or write it, the same rule as every table.
-- Files are opened through short-lived signed URLs, never public links.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('files', 'files', false, 20971520, array[
  'application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/gif',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
])
on conflict (id) do nothing;

create policy files_members_read on storage.objects for select to authenticated
  using (bucket_id = 'files' and public.is_member());
create policy files_members_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'files' and public.is_member());
create policy files_members_update on storage.objects for update to authenticated
  using (bucket_id = 'files' and public.is_member());
create policy files_members_delete on storage.objects for delete to authenticated
  using (bucket_id = 'files' and public.is_member());
