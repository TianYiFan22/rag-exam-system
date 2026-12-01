-- ============================================================
-- 智卷 · RAG 智能题库与在线考试系统 - MySQL 初始化脚本
-- 适用于 MySQL 5.7+ / 8.0+
-- 执行方式：
--   mysql -u root -p < backend/scripts/init_mysql.sql
-- 注意：请先修改下面的密码，并与 backend/.env 中的 DB_PASSWORD 保持一致
-- ============================================================

CREATE DATABASE IF NOT EXISTS `zhijuan`
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_unicode_ci;

-- 生产环境请把 'your-strong-password' 替换为强密码
CREATE USER IF NOT EXISTS 'zhijuan'@'%' IDENTIFIED BY 'your-strong-password';

GRANT ALL PRIVILEGES ON `zhijuan`.* TO 'zhijuan'@'%';
FLUSH PRIVILEGES;

-- 表结构由后端启动时通过 SQLAlchemy 自动创建（Base.metadata.create_all）
-- 若需要授权更小的权限，可只授予：
-- GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, DROP ON `zhijuan`.* TO 'zhijuan'@'%';
