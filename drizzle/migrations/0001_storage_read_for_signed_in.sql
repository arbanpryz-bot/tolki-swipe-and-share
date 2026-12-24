DROP POLICY "Users read own uploads" ON storage.objects;
CREATE POLICY "Signed-in users read tolki media" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id IN ('videos', 'avatars'));