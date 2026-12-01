# 智卷 · 基于 RAG 的智能题库与在线考试系统

面向课程随堂测试的教师工作台：上传课程 PDF / 讲义构建私有知识库，按知识点检索课件原文，再由大模型**仅依据检索内容**生成试题；覆盖题库管理、标签分类、智能组卷、在线考试、主观题 AI 辅助评阅与答题统计全流程。

- [使用文档](docs/使用文档.md) — 教师端、学生端完整操作流程与常见问题
- [技术栈详解](docs/技术栈详解.md) — 架构、数据模型、RAG 算法、接口清单与部署安全

## 核心特性

- **私有 RAG 知识库**：PDF / TXT / Markdown 自动解析、语义分块、向量化，支持按课程隔离。
- **原文可溯源命题**：先做 BM25 + 向量混合检索，再把命中片段交给大模型；每道题保存 `source_chunk_ids`，可在题库中查看课件出处。
- **多种题型**：单选、多选、判断、填空、简答，支持难度与标签。
- **智能组卷**：按题型、数量、分值、难度、标签配置蓝图，从题库抽题并校验数量缺口。
- **在线考试**：考试发布、倒计时、答案自动保存、客观题即时评分、成绩报告。
- **AI 辅助阅卷**：简答题依据参考答案与评分要点辅助给分并生成评语，教师可手动调整最终分数。
- **统计分析**：成绩分布、题目得分率、知识点掌握情况、学生排名。
- **可切换数据库**：本地零配置 SQLite，正式环境切换 MySQL，业务代码无需改动。
- **可公网部署**：支持 `0.0.0.0` 监听、Docker Compose、Nginx + HTTPS。
- **离线可运行**：未配置大模型时自动使用离线规则引擎，仍会先检索原文再生成示例题；配置 `LLM_API_KEY` 后启用大模型命题与评阅。

## 技术栈

| 层 | 技术 |
| --- | --- |
| 后端 | Python 3.9+、FastAPI、SQLAlchemy、Uvicorn |
| 数据库 | SQLite（默认）/ MySQL 5.7+（PyMySQL 驱动） |
| RAG | pypdf、语义分块、哈希向量（1024 维）、BM25 + 余弦混合召回 |
| 大模型 | 任意兼容 OpenAI Chat Completions 协议的服务（DeepSeek / 通义千问 / OpenAI 等） |
| 前端 | React 18、Vite、Ant Design 5、ECharts、Axios |
| 鉴权 | JWT + PBKDF2 口令哈希，教师 / 学生角色隔离 |
| 部署 | Uvicorn + Nginx，或 Docker Compose（MySQL + 应用） |

## 快速开始

环境要求：Python 3.9+、Node.js 18+。

### 1. 构建前端

```bash
cd frontend
npm install
npm run build
```

### 2. 启动后端（SQLite，零配置）

```bash
cd backend
python -m pip install -r requirements.txt

# 可选：配置大模型。不配置也能以离线规则引擎运行
copy .env.example .env        # Windows
# cp .env.example .env        # macOS / Linux

python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

开发环境（`APP_ENV=development`）首次启动会自动：

- 创建 `backend/data/app.db`；
- 写入演示账号、示例课程《计算机网络基础》；
- 解析示例讲义并构建向量知识库；
- 生成 28 道示例题、1 套试卷、1 场考试和 3 份学生答卷。

构建完成后访问 **http://127.0.0.1:8000** 即可（后端会自动托管 `frontend/dist`）。局域网/公网访问使用 `http://服务器IP:8000`，并放行对应端口。

前端开发模式（可选）：

```bash
cd frontend
npm run dev
# 访问 http://127.0.0.1:5173，/api 已代理到 8000
```

### 3. 演示账号

| 角色 | 账号 | 密码 |
| --- | --- | --- |
| 教师 | `teacher` | `123456` |
| 学生 | `student`（李小明） | `123456` |
| 学生 | `student2`（张小红） | `123456` |
| 学生 | `student3`（陈小刚，留有主观题待阅卷） | `123456` |

> 演示账号仅用于本地体验，公网部署请关闭演示数据并创建自己的管理员。远程/公网实例必须修改默认密码；本机远程实例已完成密码轮换，新密码不在仓库中记录。

## 使用 MySQL

1. 执行初始化脚本创建数据库与账号（先修改脚本中的密码）：

   ```bash
   mysql -u root -p < backend/scripts/init_mysql.sql
   ```

2. 编辑 `backend/.env`：

   ```env
   DB_HOST=127.0.0.1
   DB_PORT=3306
   DB_USER=zhijuan
   DB_PASSWORD=你的数据库密码
   DB_NAME=zhijuan
   ```

   或直接使用完整连接串：

   ```env
   DATABASE_URL=mysql+pymysql://zhijuan:密码@127.0.0.1:3306/zhijuan?charset=utf8mb4
   ```

3. 重启后端。启动日志会显示 `数据库后端: mysql+pymysql`，表结构自动创建。

数据库切换优先级：`DATABASE_URL` > `DB_HOST` 等分项配置 > 本地 SQLite。

## 公网部署

### 方式一：Docker Compose（推荐）

```bash
cp .env.example .env
# 填写 SECRET_KEY、MYSQL_ROOT_PASSWORD、DB_PASSWORD，按需填写 ADMIN_USERNAME / ADMIN_PASSWORD
docker compose up -d --build
```

访问 `http://服务器IP:8000`。云服务器需在安全组放行 8000（或 80/443）端口。

### 方式二：Nginx + HTTPS

应用监听本机端口：

```bash
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 2
```

参考 [deploy/nginx.conf](deploy/nginx.conf) 配置域名、TLS 证书与反向代理。

### 方式三：Tailscale 私有网络（推荐远程访问）

适合没有公网 IP、又需要远程访问的场景，不向公网暴露端口：

1. 本机与远程设备安装并登录同一个 Tailscale 网络；
2. 本机执行 `tailscale ip -4` 获取 Tailscale 地址；
3. 远程设备访问 `http://<Tailscale IP>:8000`。

应用仍需以 `--host 0.0.0.0` 启动。首次远程访问前请完成下方安全检查。

### 上线前安全检查

- 修改或删除默认演示账号（teacher/student 等），不要保留 `123456`；
- 更换 `SECRET_KEY`（`python -c "import secrets;print(secrets.token_urlsafe(48))"`）；
- 设置 `APP_ENV=production`；
- 设置 `SEED_DEMO_DATA=false`，关闭演示数据；
- 设置 `ENABLE_DOCS=false`，关闭 `/docs`；
- `CORS_ORIGINS` 改为实际域名，不要使用 `*`；
- MySQL 使用强密码，建议 `bind-address=127.0.0.1`，不向公网暴露 3306；
- 通过 Tailscale 内网或 Nginx HTTPS 访问，不要直接暴露 8000；
- 不要把 `.env`、数据库文件、上传课件提交到公开仓库；
- 如果通过网页/压缩包上传，先确认包内不含 `backend/.env`、`backend/data/`、`node_modules/`。

完整清单见 [使用文档 · 上线前安全清单](docs/使用文档.md#9-上线前安全清单)。

## 配置大模型

编辑 `backend/.env`（Docker 部署则编辑根目录 `.env`）：

```env
LLM_BASE_URL=https://api.deepseek.com/v1
LLM_API_KEY=sk-xxxxxxxx
LLM_MODEL=deepseek-chat
```

其他服务示例：

```env
# 通义千问
LLM_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
LLM_MODEL=qwen-plus

# OpenAI
LLM_BASE_URL=https://api.openai.com/v1
LLM_MODEL=gpt-4o-mini
```

修改后重启后端。顶部工作台与 AI 出题页会显示当前是否已接入大模型。

## RAG 实现说明

1. **解析**：`pypdf` 按页提取文本，保留页码；TXT / Markdown 直接读取。
2. **分块**：按段落聚合，默认每块约 520 字、重叠 100 字，超长段落按句切分，并记录页码。
3. **向量化**：中文二元组 + 英文词元，经 MD5 哈希映射到 1024 维，采用次线性 TF 与 L2 归一化。无需下载 embedding 模型，离线即可运行。
4. **检索**：BM25 与哈希向量余弦相似度加权融合（0.62 / 0.38），返回 Top-K 片段及得分。
5. **命题**：把带 `chunk_id` 的原文片段放入提示词，要求模型严格依据原文输出 JSON；后端对题型、选项、答案字母、难度、来源片段做校验与清洗。
6. **溯源**：题目保存引用的 `chunk_id`，题库详情可展开查看原文。

> 未配置大模型时，离线规则引擎会从检索片段中抽取术语、构造完形填空 / 判断题 / 简答题，质量弱于大模型，但完整链路仍基于真实检索结果。

## 项目结构

```
.
├── backend
│   ├── app
│   │   ├── main.py              # FastAPI 入口、CORS、安全响应头、静态资源托管
│   │   ├── config.py            # 环境变量、数据库连接串、运行开关
│   │   ├── database.py          # SQLite / MySQL 引擎与会话
│   │   ├── models.py            # 用户/课程/文档/切片/题目/试卷/考试/答卷
│   │   ├── auth.py, deps.py     # JWT 与角色依赖
│   │   ├── seed.py              # 演示数据与管理员初始化
│   │   ├── rag
│   │   │   ├── extractor.py     # PDF / 文本解析
│   │   │   ├── chunker.py       # 语义分块
│   │   │   ├── embedder.py      # 哈希向量
│   │   │   ├── store.py         # BM25 + 向量混合检索
│   │   │   └── generator.py     # 大模型命题 / 离线命题
│   │   ├── services
│   │   │   ├── llm.py           # OpenAI 兼容客户端
│   │   │   ├── grading.py       # 客观题自动评分、主观题 AI 评阅
│   │   │   └── paper.py         # 智能组卷
│   │   └── routers             # auth/courses/knowledge/generation/questions/papers/exams/stats
│   ├── scripts/init_mysql.sql   # MySQL 建库建账号脚本
│   ├── requirements.txt
│   └── .env.example
├── frontend
│   └── src
│       ├── pages               # 工作台、知识库、AI 出题、题库、组卷、考试、阅卷、统计、学生答题
│       ├── components          # 题目编辑器、题目预览、考试表单、图表
│       ├── context             # 登录态、课程上下文
│       └── api                 # Axios 封装
├── deploy/nginx.conf            # Nginx 反向代理示例
├── docs                         # 使用文档、技术栈详解
├── Dockerfile                   # 多阶段构建：前端 + 后端
├── docker-compose.yml           # MySQL + 应用
├── .env.example                 # Docker Compose 环境变量模板
└── README.md
```

## 常用操作

- **API 文档**：开发环境下访问 http://127.0.0.1:8000/docs；生产可用 `ENABLE_DOCS` 控制。
- **重置演示数据（SQLite）**：停止后端，删除 `backend/data/app.db`，重新启动即可自动重建。
- **重置演示数据（MySQL）**：删除并重建 `zhijuan` 数据库后重启。
- **修改上传大小 / 分块参数**：见 `backend/.env.example` 中的 `MAX_UPLOAD_MB`、`CHUNK_SIZE`、`CHUNK_OVERLAP`。
- **备份**：SQLite 备份 `backend/data/app.db` 与 `backend/data/uploads/`；MySQL 使用 `mysqldump`。
- **从 SQLite 迁移到 MySQL**：见 [使用文档](docs/使用文档.md#73-从-sqlite-迁移到-mysql)。

## 说明与边界

- 扫描版图片 PDF 无法直接提取文字，需要先做 OCR。
- 当前使用内存暴力向量检索，适合课程设计与中小规模题库；生产环境可替换为 pgvector / Milvus。
- 主观题 AI 评阅定位为“辅助”，最终分数保留教师人工调整能力。
- 默认 `SECRET_KEY` 仅用于本地演示，上线前请更换。
- 当前未提供注册、找回密码与登录限流，公网部署建议在网关层增加限流与访问控制。
