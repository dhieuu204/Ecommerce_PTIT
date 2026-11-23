-- SRC-02: sửa lỗi chính tả khi tìm kiếm (so độ giống giữa các từ). pg_trgm là extension "trusted" nên chủ database tự bật được.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
