CREATE TABLE article_categories (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name_vi TEXT NOT NULL,
  name_en TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

INSERT INTO article_categories (slug, name_vi, name_en) VALUES
  ('gia-danh-co-quan-to-chuc', 'Giả danh cơ quan, tổ chức', 'Impersonation scams'),
  ('chiem-doat-sim-va-tai-khoan', 'Chiếm đoạt SIM và tài khoản', 'SIM and account takeover'),
  ('dau-tu-va-viec-lam', 'Đầu tư và việc làm', 'Investment and job scams'),
  ('mua-sam-va-giao-hang', 'Mua sắm và giao hàng', 'Shopping and delivery scams'),
  ('tin-nhan-link-va-ma-doc', 'Tin nhắn, link và mã độc', 'Phishing and malware'),
  ('cam-nang-phong-tranh', 'Cẩm nang phòng tránh', 'Safety guides');

ALTER TABLE articles ADD COLUMN category_id INTEGER REFERENCES article_categories(id);
CREATE INDEX idx_articles_category ON articles(category_id);

CREATE TABLE article_slug_redirects (
  locale TEXT NOT NULL CHECK (locale IN ('vi', 'en')),
  slug TEXT NOT NULL,
  article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (locale, slug)
) WITHOUT ROWID;
CREATE INDEX idx_article_slug_redirects_article ON article_slug_redirects(article_id);

UPDATE articles SET category_id = (SELECT id FROM article_categories WHERE slug = 'chiem-doat-sim-va-tai-khoan')
WHERE slug = 'lua-dao-nang-cap-sim-cach-nhan-biet-va-xu-ly-khi-mat-song';

INSERT INTO article_slug_redirects (locale, slug, article_id)
SELECT locale, slug, id FROM articles
WHERE locale = 'vi' AND slug = 'lua-dao-nang-cap-sim-cach-nhan-biet-va-xu-ly-khi-mat-song'
  AND title = 'Lừa đảo nâng cấp SIM: vụ 23 tỷ đồng và 5 cách phòng tránh';

UPDATE articles SET slug = 'lua-dao-nang-cap-sim-vu-23-ty-dong-va-5-cach-phong-tranh'
WHERE locale = 'vi' AND slug = 'lua-dao-nang-cap-sim-cach-nhan-biet-va-xu-ly-khi-mat-song'
  AND title = 'Lừa đảo nâng cấp SIM: vụ 23 tỷ đồng và 5 cách phòng tránh';
