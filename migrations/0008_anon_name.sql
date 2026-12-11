ALTER TABLE users ADD COLUMN anon_name TEXT;
UPDATE users SET anon_name = printf('%04X', (id * 40503) % 65536)
  WHERE id IN (SELECT DISTINCT user_id FROM comments WHERE is_anonymous = 1 AND user_id IS NOT NULL);
CREATE UNIQUE INDEX idx_users_anon_name ON users(anon_name);
UPDATE comments SET username = (SELECT u.anon_name FROM users u WHERE u.id = comments.user_id)
  WHERE is_anonymous = 1 AND user_id IS NOT NULL;
