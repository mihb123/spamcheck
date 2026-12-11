CREATE TABLE article_images (
  id INTEGER PRIMARY KEY,
  article_id INTEGER REFERENCES articles(id) ON DELETE SET NULL,
  mime TEXT NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  data BLOB NOT NULL,
  bytes INTEGER NOT NULL,
  width INTEGER,
  height INTEGER,
  alt TEXT NOT NULL,
  source_url TEXT NOT NULL,
  image_url TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  license TEXT NOT NULL,
  license_url TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_article_images_article ON article_images(article_id);

ALTER TABLE articles ADD COLUMN cover_image_id INTEGER REFERENCES article_images(id) ON DELETE SET NULL;
