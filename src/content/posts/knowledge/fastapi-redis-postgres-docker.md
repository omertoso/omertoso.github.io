---
title: "用 Docker Compose 搭建 FastAPI + PostgreSQL + Redis 的 Todo API"
published: 2026-12-15
updated: 2026-12-15
description: "从 FastAPI 单容器起步，逐步加入 PostgreSQL、Redis、Nginx 和健康检查，完成一个可复现的 Compose 多容器应用。"
image: ""
tags: ["Docker", "Docker Compose", "FastAPI", "PostgreSQL", "Redis", "Nginx"]
category: "DevOps 与云原生"
draft: false
lang: "zh_CN"
---

Docker 学到 Compose 时，单看命令很容易，难的是让一组服务互相找到、让数据活得比容器长、让启动顺序不出错。这个练习用一个 Todo API 串起这条路线：从 FastAPI 单容器开始，逐步接入 PostgreSQL 和 Redis，用 Volume 持久化，最后加上 Nginx 反向代理与健康检查。

最终的请求链路大致是：

```text
Browser
   │
   ▼
 Nginx :80
   │
   ▼
 FastAPI :8000 ──► PostgreSQL :5432   Todo 数据
        └────────► Redis :6379        访问计数
```

> 示例中的 `admin`、`password`、`demo` 是本地演示用的占位值，不是真实凭据。生产环境应使用强随机密码，并通过 Docker secrets、平台密钥管理或外部 secret manager 注入，不要把口令写进 Compose 文件、镜像或代码仓库。

这个练习会反复用到几块能力：Compose 组织多容器、Network 与 Docker DNS 提供服务发现、Volume 保存数据、环境变量注入配置、healthcheck 判断服务是否就绪，以及 Dockerfile 构建 Python 运行环境。

## 阶段路线与目录

| 阶段 | 目标 | 完成标志 |
| --- | --- | --- |
| 1 | FastAPI 单容器 | 访问 `/` 返回 `{"hello":"world"}` |
| 2 | 接入 PostgreSQL | 数据库连接成功 |
| 3 | PostgreSQL 数据持久化 | 重建容器后记录仍存在 |
| 4 | 接入 Redis 并持久化 | 计数在重启后延续 |
| 5 | Todo API 结构 | 可以创建和查询待办 |
| 6 | Nginx 反向代理 | 通过 80 端口访问 API 与文档 |
| 7 | healthcheck 与启动顺序 | 等待数据库健康，验证恢复能力 |

最终的项目结构如下：

```text
.
├── compose.yaml
├── Dockerfile
├── requirements.txt
├── main.py
├── database.py
├── models.py
├── schemas.py
└── nginx
    └── default.conf
```

起步时只需要 `main.py`、`requirements.txt` 和 `Dockerfile`；`compose.yaml`、`database.py`、`models.py`、`schemas.py` 与 Nginx 配置会在后续阶段加入。

## Dockerfile 的基本顺序

写 Dockerfile 时可以按这七步组织：

1. 选择基础镜像；
2. 设置工作目录；
3. 复制依赖文件；
4. 安装依赖；
5. 复制项目代码；
6. 暴露端口；
7. 设置启动程序。

把依赖安装放在复制业务代码之前，是为了让依赖层在代码变化时仍能命中缓存。下面每一步的 Dockerfile 都会延续这个顺序。

## 第 1 步：FastAPI 单容器

### 应用代码

`main.py`：

```python
from fastapi import FastAPI

app = FastAPI()


@app.get("/")
def root():
    return {"hello": "world"}
```

`requirements.txt`：

```text
fastapi
uvicorn
```

`Dockerfile`：

```dockerfile
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
EXPOSE 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
```

### 构建与运行

```bash
docker build -t fastapi-demo .
docker run --rm -p 8000:8000 fastapi-demo
curl http://localhost:8000
```

应当返回：

```json
{"hello": "world"}
```

访问宿主机 `localhost:8000` 时，请求先到宿主机端口，再经端口映射到达容器的 8000 端口，由 Uvicorn 交给 FastAPI 处理并返回 JSON。`--host 0.0.0.0` 很重要：它让 Uvicorn 监听容器内的所有接口，而不是只监听容器自己的回环地址。

## 第 2 步：接入 PostgreSQL

服务多了起来，改用 Compose 管理。先只加入 API 和数据库两个服务。

`compose.yaml`：

```yaml
services:
  api:
    build: .
    ports:
      - "8000:8000"

  postgres:
    image: postgres:16
    environment:
      POSTGRES_USER: admin
      POSTGRES_PASSWORD: password
      POSTGRES_DB: demo
```

`requirements.txt` 增加 Python 的数据库操作库与 PostgreSQL 驱动：

```text
fastapi
uvicorn
sqlalchemy
psycopg2-binary
```

`main.py` 改为连接数据库：

```python
from fastapi import FastAPI
from sqlalchemy import create_engine, text

app = FastAPI()

DATABASE_URL = "postgresql://admin:password@postgres:5432/demo"

engine = create_engine(DATABASE_URL)


@app.get("/")
def root():
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))

        return {"database": "connected"}

    except Exception as e:
        return {"error": str(e)}
```

启动并验证：

```bash
docker compose up --build
curl http://localhost:8000
```

预期返回：

```json
{"database": "connected"}
```

如果第一次请求在 PostgreSQL 初始化期间报连接错误，稍等片刻再重试即可；第 7 步会用 healthcheck 与 `depends_on` 让启动顺序更可靠。

这里的关键是 `DATABASE_URL` 中的主机名 `postgres`：它是 Compose 中的服务名，不是 `localhost`。在同一个 Compose 网络里，Docker 的内置 DNS 会把服务名解析到对应容器的地址。请求的走向是：FastAPI 容器 → Docker 网络 DNS → PostgreSQL 容器 → 数据库连接。

示例把异常信息直接返回给调用方，只为观察方便；生产环境不应把数据库错误的详细信息暴露给客户端。

## 第 3 步：用 Volume 持久化 PostgreSQL 数据

没有卷时，PostgreSQL 的数据目录在容器可写层里。重建容器，数据也跟着没了。修改 `compose.yaml`：

```yaml
services:
  api:
    build: .
    ports:
      - "8000:8000"

  postgres:
    image: postgres:16
    environment:
      POSTGRES_USER: admin
      POSTGRES_PASSWORD: password
      POSTGRES_DB: demo
    volumes:
      - postgres_data:/var/lib/postgresql/data

volumes:
  postgres_data:
```

服务里的 `volumes` 负责把卷挂到容器内路径；文件最外层单独的 `volumes` 是卷的声明，不能省略。

接着让应用真正写入一些数据。`main.py` 改成每次访问都插入一条 `visits` 记录并返回总数：

```python
from fastapi import FastAPI
from sqlalchemy import create_engine, text

app = FastAPI()

DATABASE_URL = "postgresql://admin:password@postgres:5432/demo"

engine = create_engine(DATABASE_URL)


@app.get("/")
def root():
    try:
        with engine.begin() as connection:
            connection.execute(text("""
                CREATE TABLE IF NOT EXISTS visits (
                    id SERIAL PRIMARY KEY
                )
            """))

            connection.execute(text("""
                INSERT INTO visits DEFAULT VALUES
            """))

            result = connection.execute(text("""
                SELECT COUNT(*) FROM visits
            """))

            count = result.scalar_one()

        return {"visits": count}

    except Exception as e:
        return {"error": str(e)}
```

这里用 `with engine.begin() as connection:`，它在代码块正常结束时提交事务、出现异常时回滚。如果改成 `engine.connect()`，就需要自己调用 `commit()`，否则 `INSERT` 可能随事务回滚而没有留下记录。另一个常见错误是把它写成 `engine()` 或 `with engine:`，`engine.begin()` 本身返回的是可用的上下文管理器。

验证持久化：

```bash
docker compose up -d --build

curl http://localhost:8000    # 返回递增的 visits 计数
curl http://localhost:8000

docker compose down            # 不加 -v，命名卷会保留
docker compose up -d

curl http://localhost:8000    # 计数应当从之前的值继续
```

要注意两点。第一，`docker compose down -v` 会删除命名卷，想验证数据保留就不要带 `-v`。第二，从一个没有卷的项目切换到有卷的项目时，旧的数据库目录不会自动迁入新卷；演练时从空库开始即可，已有数据的数据库要先备份再迁移。

## 第 4 步：接入 Redis

在 `requirements.txt` 中加上 Redis 客户端：

```text
fastapi
uvicorn
sqlalchemy
psycopg2-binary
redis
```

在 `compose.yaml` 的 `services` 下加入 Redis：

```yaml
  redis:
    image: redis:7
```

先用一个最小的路由验证连接。把 `main.py` 临时换成：

```python
from fastapi import FastAPI
import redis

app = FastAPI()

redis_client = redis.Redis(
    host="redis",
    port=6379,
    decode_responses=True
)


@app.get("/")
def root():
    count = redis_client.incr("visits")

    return {"redis_visits": count}
```

启动时要重新构建镜像，因为依赖变了：

```bash
docker compose up -d --build
curl http://localhost:8000
```

`host="redis"` 用的同样是 Compose 服务名。`incr("visits")` 会在 Redis 中把 `visits` 键加一并返回新值。

此时 Redis 的数据仍在容器内，重建后会丢失。把 AOF 持久化打开并把 `/data` 挂到卷上：

```yaml
  redis:
    image: redis:7
    command: redis-server --appendonly yes
    volumes:
      - redis_data:/data
```

同时在顶层 `volumes` 中声明 `redis_data`：

```yaml
volumes:
  postgres_data:
  redis_data:
```

重启后再次访问，如果计数能延续，就说明 AOF 与卷一起生效了。这个阶段替换成了纯 Redis 的示例路由；前面的 PostgreSQL 数据仍保存在自己的卷里，下文会回到 Todo 业务代码。

## 第 5 步：Todo API 结构

把数据库连接、表结构和输入模型拆成独立文件，项目结构更清楚。

`database.py`：

```python
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

DATABASE_URL = "postgresql://admin:password@postgres:5432/demo"

engine = create_engine(DATABASE_URL)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine
)

Base = declarative_base()
```

`models.py`：

```python
from sqlalchemy import Column, Integer, String

from database import Base


class Todo(Base):

    __tablename__ = "todos"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, index=True)
```

`schemas.py`：

```python
from pydantic import BaseModel


class TodoCreate(BaseModel):
    title: str
```

`main.py`：

```python
from fastapi import Depends, FastAPI
from sqlalchemy.orm import Session

from database import Base, SessionLocal, engine
import schemas
import models

app = FastAPI()

Base.metadata.create_all(bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@app.get("/")
def root():
    return {"message": "todo api"}


@app.post("/todos")
def create_todo(todo: schemas.TodoCreate, db: Session = Depends(get_db)):
    db_todo = models.Todo(title=todo.title)
    db.add(db_todo)
    db.commit()
    db.refresh(db_todo)
    return {"id": db_todo.id, "title": db_todo.title}


@app.get("/todos")
def list_todos(db: Session = Depends(get_db)):
    todos = db.query(models.Todo).all()
    return [{"id": todo.id, "title": todo.title} for todo in todos]
```

相对最初的最小示例，这里补上了查询列表的路由，并用 FastAPI 的依赖注入管理数据库会话，确保请求结束后会话被关闭。`Base.metadata.create_all` 适合演示时自动建表；真实项目通常用迁移工具管理表结构变化。

新增了文件，先重新构建镜像并启动：

```bash
docker compose up -d --build
```

测试：

```bash
curl -X POST localhost:8000/todos \
  -H "Content-Type: application/json" \
  -d '{"title":"learn docker"}'
```

预期返回类似：

```json
{"id": 1, "title": "learn docker"}
```

再查询列表：

```bash
curl localhost:8000/todos
```

```json
[{"id": 1, "title": "learn docker"}]
```

浏览器打开 `http://localhost:8000/docs` 还能看到 FastAPI 自动生成的接口文档。创建接口之外，可以自行把删除功能补成练习，例如实现 `DELETE /todos/{id}`。

## 第 6 步：用 Nginx 做反向代理

新建 `nginx/default.conf`：

```nginx
server {
    listen 80;

    location / {
        proxy_pass http://api:8000;
    }
}
```

在 `compose.yaml` 的 `services` 中加入 Nginx：

```yaml
  nginx:
    image: nginx:latest
    ports:
      - "80:80"
    volumes:
      - ./nginx/default.conf:/etc/nginx/conf.d/default.conf
    depends_on:
      - api
```

启动前先确认宿主机的 `./nginx/default.conf` 已经存在，否则单个文件的绑定挂载可能被当成目录创建。Nginx 的 `proxy_pass` 必须写服务名 `api`，不能写 `localhost`——在 Nginx 容器里，`localhost` 指的是 Nginx 自己。

```bash
docker compose up -d --build
curl http://localhost
curl http://localhost/docs
```

如果宿主机的 80 端口已被占用，可以把映射改成 `"8080:80"`，再访问 `localhost:8080`。此时 API 仍通过 `8000:8000` 暴露着，便于直连调试；生产环境可以不再发布这个端口，只让 Nginx 对外。

## 第 7 步：healthcheck 与启动顺序

PostgreSQL 需要一点时间才能接受连接。只写 `depends_on` 的短语法，只能约束容器启动的先后，不保证数据库已经准备好。给数据库加健康检查：

```yaml
  postgres:
    image: postgres:16
    environment:
      POSTGRES_USER: admin
      POSTGRES_PASSWORD: password
      POSTGRES_DB: demo
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U admin -d demo"]
      interval: 5s
      timeout: 5s
      retries: 5
```

再让 API 等待 PostgreSQL 进入健康状态：

```yaml
  api:
    build: .
    ports:
      - "8000:8000"
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_started
```

下面是这一阶段的完整 `compose.yaml`：

```yaml
services:
  api:
    build: .
    ports:
      - "8000:8000"
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_started

  postgres:
    image: postgres:16
    environment:
      POSTGRES_USER: admin
      POSTGRES_PASSWORD: password
      POSTGRES_DB: demo
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U admin -d demo"]
      interval: 5s
      timeout: 5s
      retries: 5

  redis:
    image: redis:7
    command: redis-server --appendonly yes
    volumes:
      - redis_data:/data

  nginx:
    image: nginx:latest
    ports:
      - "80:80"
    volumes:
      - ./nginx/default.conf:/etc/nginx/conf.d/default.conf
    depends_on:
      api:
        condition: service_started

volumes:
  postgres_data:
  redis_data:
```

启动后观察状态：

```bash
docker compose up -d --build
docker compose ps
```

`postgres` 的 STATUS 应当显示为 `healthy`。健康检查通过之后，API 才会启动；`nginx` 则按顺序在 API 启动后启动。不过 healthcheck 只描述容器是否就绪，应用仍应为运行期的临时故障准备重试逻辑——`depends_on` 不会处理数据库重启或网络抖动。

可以做一个停止数据库的恢复测试：

```bash
docker compose stop postgres

curl -i http://localhost:8000/todos   # 数据库不可用时应当报错，并可在 api 日志中看到连接异常
docker compose logs api

docker compose start postgres
docker compose ps                      # 等 postgres 回到 healthy
curl http://localhost:8000/todos       # 确认恢复
```

这里用 `docker compose stop postgres` 而不是写死某个生成的容器名，因为 Compose 的容器名会随项目名和版本变化。恢复后如果第一次请求仍报旧连接错误，再请求一次；也可以在创建 engine 时设置 `pool_pre_ping=True`，让 SQLAlchemy 在取用池中连接前先做探活。

如果需要在应用入口处等待依赖，还可以考虑 `wait-for-it` 一类脚本：在启动应用前先探测数据库端口，再启动服务。`depends_on` 的 `service_healthy` 条件由 Compose 负责启动顺序，应用自身的重试与探活则负责运行期。

## 验收清单

- `docker compose ps` 中 PostgreSQL 为 `healthy`，其他服务正常运行；
- `curl http://localhost` 能通过 Nginx 访问 API，`/docs` 可打开；
- `POST /todos` 创建记录后，`GET /todos` 能读回；
- `docker compose down` 后重新 `up`，Todo 数据仍在；
- 停掉 PostgreSQL 时接口报错，重新启动后恢复。

## 上生产前还要改的几件事

这个示例是为了教学而简化的，至少还有这些地方需要调整：

- **凭据**：`admin` / `password` 只是演示占位符。使用强随机密码，通过 Docker secrets、平台密钥管理或外部 secret manager 注入，限制数据库账号权限，并且不要提交 `.env`。把 `DATABASE_URL` 从代码里移到运行时配置中。
- **镜像版本**：示例使用 `postgres:16`、`redis:7`、`nginx:latest` 等标签。生产环境应选择明确的版本，并考虑用镜像摘要锁定内容。
- **错误信息**：前几个阶段的示例把异常字符串返回给了调用方，生产环境应改为记录日志、返回通用错误。
- **数据库变更**：`create_all` 只适合演示；真实项目需要迁移管理和备份。
- **端口暴露**：对外的只有 Nginx，API 的 `8000` 端口可以不发布；数据库和 Redis 也不需要映射到宿主机。
- **运行安全**：考虑让应用以非 root 用户运行、限制容器资源、设置 restart 策略，并为卷准备备份。

## 下一步

到这里，一条可运行的 Docker 化应用链路已经完整：Dockerfile 构建镜像，Compose 组织服务，Volume 保存数据，DNS 提供服务发现，Nginx 做入口，healthcheck 把关启动顺序。接下来可以把构建与测试接入 GitHub Actions，再把同一个镜像部署到一台 Linux 主机，完成从本地实验到持续交付的过渡。

想补基础可以读[Docker 镜像与容器：生命周期、数据持久化与清理](/posts/knowledge/docker-images-guide/)；遇到 502、连不上数据库或容器反复重启时，可对照[Docker 排障常用命令](/posts/knowledge/docker-cli-guide/)；想弄懂服务名为什么能解析，可以从[用 ip netns 和 veth 理解 Docker 网络隔离](/posts/knowledge/docker-network-namespaces/)开始。
