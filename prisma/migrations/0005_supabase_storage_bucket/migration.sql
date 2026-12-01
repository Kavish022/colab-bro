DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'storage' AND table_name = 'buckets'
  ) THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit)
    VALUES ('document-assets', 'document-assets', true, 26214400)
    ON CONFLICT (id) DO UPDATE
      SET public = true,
          file_size_limit = 26214400;

    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'storage'
        AND tablename = 'objects'
        AND policyname = 'colab_bro_assets_insert'
    ) THEN
      CREATE POLICY "colab_bro_assets_insert"
      ON storage.objects
      FOR INSERT
      TO authenticated
      WITH CHECK (bucket_id = 'document-assets');
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'storage'
        AND tablename = 'objects'
        AND policyname = 'colab_bro_assets_select'
    ) THEN
      CREATE POLICY "colab_bro_assets_select"
      ON storage.objects
      FOR SELECT
      TO public
      USING (bucket_id = 'document-assets');
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'storage'
        AND tablename = 'objects'
        AND policyname = 'colab_bro_assets_update'
    ) THEN
      CREATE POLICY "colab_bro_assets_update"
      ON storage.objects
      FOR UPDATE
      TO authenticated
      USING (bucket_id = 'document-assets')
      WITH CHECK (bucket_id = 'document-assets');
    END IF;
  END IF;
END $$;
