CREATE INDEX idx_comments_reported ON comments(report_count DESC, created_at DESC) WHERE report_count > 0;
CREATE INDEX idx_comment_reports_ip ON comment_reports(ip, created_at DESC);
CREATE INDEX idx_takedown_email ON takedown_requests(email, status);
