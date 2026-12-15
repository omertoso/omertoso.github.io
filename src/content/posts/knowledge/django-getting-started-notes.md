---
title: "Django 入门：从安装、项目结构到模板与数据模型"
published: 2026-12-15
updated: 2026-12-15
description: "Django 入门整理：安装与项目结构、app 注册、URL 与视图、模板、静态文件、迁移和常用扩展。"
image: ""
tags: ["Django", "Python", "Web 开发", "入门"]
category: "软件研发"
draft: false
lang: "zh_CN"
---

Django 是一个用 Python 编写的 Web 框架。本文从安装和创建项目开始，顺着“项目 → 应用 → 路由 → 视图 → 模板 → 数据模型”的顺序，把入门阶段常用的结构、配置和命令整理在一起。

## 安装与创建项目

先准备 Python 环境。下面以虚拟环境为例：

```bash
python -m venv .venv
source .venv/bin/activate    # Windows 使用 .venv\Scripts\activate
pip install django
```

安装完成后，用 `django-admin` 创建项目，再进入项目目录：

```bash
django-admin startproject mysite
cd mysite
python manage.py runserver
```

`runserver` 启动的是开发服务器，默认监听 `127.0.0.1:8000`。能正常启动，说明基础环境已经可用。

## 项目结构

创建项目和应用后，目录大致如下：

```text
mysite/
├── manage.py
├── mysite/
│   ├── __init__.py
│   ├── asgi.py
│   ├── settings.py
│   ├── urls.py
│   └── wsgi.py
└── TestApp/
    ├── __init__.py
    ├── admin.py
    ├── apps.py
    ├── migrations/
    ├── models.py
    ├── tests.py
    └── views.py
```

外层 `mysite/` 是项目目录，内层 `mysite/` 存放全局配置；`TestApp/` 是通过 `startapp` 创建的 app。一个项目可以包含多个 app，每个 app 负责一组相关的功能。

## 创建并注册 app

```bash
python manage.py startapp TestApp
```

然后在 `mysite/settings.py` 的 `INSTALLED_APPS` 中加入这个 app：

```python
INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "TestApp.apps.TestAppConfig",
]
```

`TestApp.apps.TestAppConfig` 对应 `TestApp/apps.py` 中的配置类；直接写应用名 `TestApp` 也可以。具体类名以生成的文件为准。

`INSTALLED_APPS` 默认包含的 Django 自带应用如下：

| 应用 | 作用 |
| --- | --- |
| `django.contrib.admin` | 管理员站点 |
| `django.contrib.auth` | 认证与授权系统 |
| `django.contrib.contenttypes` | 内容类型框架 |
| `django.contrib.sessions` | 会话框架 |
| `django.contrib.messages` | 消息框架 |
| `django.contrib.staticfiles` | 管理静态文件的框架 |

更多设置项可以查阅 [Django settings 官方文档](https://docs.djangoproject.com/zh-hans/4.2/ref/settings/)。

## URL 与视图

`urls.py` 负责把 URL 路径映射到视图函数。一个最小的例子是：

```python
from django.contrib import admin
from django.urls import path
from TestApp import views

urlpatterns = [
    path("admin/", admin.site.urls),
    path("index/", views.index),
]
```

`path(route, view, kwargs, name)` 是最常用的路由函数；上面的配置把 `/index/` 交给 `views.index` 处理。

在 `TestApp/views.py` 中编写视图：

```python
from django.http import HttpResponse


def index(request):
    return HttpResponse("Hello world!")
```

视图函数接收 `request`，返回一个响应。再次执行 `python manage.py runserver` 后，访问 `http://127.0.0.1:8000/index/` 就能看到返回的文本。

## 模板：把页面与视图分开

视图可以用 `render` 加载模板，并把数据作为上下文传进去：

```python
from django.shortcuts import render


def html(request):
    return render(request, "001.html")
```

默认会从 app 目录下的 `templates/` 目录中查找模板，例如 `TestApp/templates/001.html`。模板中可以直接显示变量；如果变量不存在，`default` 过滤器可以给出默认值：

```html
{{ blog|default:"没有 blog 变量" }}
```

例如在视图中调用 `render(request, "temp.html", context={"blog": "test"})`，模板里的 `blog` 就会得到这个值。

列表数据也可以交给模板循环渲染。比如视图把 `recently_open_list` 放进上下文，模板中可以这样写：

```html
{% for site in recently_open_list %}
<tr>
  <td>{{ site.id }}</td>
  <td>{{ site.sitecode }}</td>
  <td>{{ site.site_name }}</td>
  <td>{{ site.date }}</td>
  <td>{{ site.site_type }}</td>
</tr>
{% endfor %}
```

如果数据来自数据库，先在视图里用模型查询，再把结果放进 context 即可；模板这一侧仍然是变量的循环与展示。

## 静态文件

在模板顶部先加载 `static` 标签，再通过 `{% static %}` 引用静态资源：

```html
{% load static %}
<link rel="stylesheet" href="{% static 'css/site.css' %}">
```

静态文件通常放在 app 的 `static/` 目录中，例如 `TestApp/static/css/site.css`。`STATIC_URL` 等相关配置位于 `settings.py` 中。

## 数据模型与迁移

在 app 的 `models.py` 中定义模型、设置数据表之间的关系后，需要生成并应用迁移：

```bash
python manage.py makemigrations TestApp
python manage.py migrate
```

`makemigrations` 生成迁移文件，`migrate` 把变化应用到数据库。数据库连接在 `settings.py` 的 `DATABASES` 中配置；换成其他数据库时，需要按所用的后端补充驱动和连接参数。

进入交互式 shell 可以测试模型与查询：

```bash
python manage.py shell
```

创建管理员用户：

```bash
python manage.py createsuperuser
```

要让管理后台可用，需要保留 `django.contrib.admin`、在 `urls.py` 中挂载 `admin.site.urls`，并创建超级用户。

## 时区设置

在 `settings.py` 中设置时区，例如：

```python
TIME_ZONE = "Asia/Shanghai"
```

如果项目面向多个时区，还需要结合 `USE_TZ` 等配置一起考虑。

## 开发服务器与对外访问

默认的 `runserver` 只监听本机。如果需要在同一网络中的其他设备访问，可以指定监听地址：

```bash
python manage.py runserver 0.0.0.0:8000
```

这适合在受信任的开发或测试网络中临时使用。开发服务器不适合当作生产 Web 服务器；正式部署通常要配合 WSGI / ASGI 服务器和反向代理。

## 一个入门练习：站点与线路管理

把上面的知识点串起来，可以做一个小型的站点与线路管理应用：

- **站点信息页**：按 `sitecode` 或站点名称搜索，用表格展示结果，点开后可以查看详情。
- **线路台账**：记录 `sitecode`、站点名称、地址、联系人、线路速率、运营商、线路状态（申请中 / 已完工）、站点类型。
- **线路进度**：记录 `sitecode`、站点名称、地址、联系人、运营商、申请日期、期望完工日期、完工日期。
- **页面操作**：简单的新增、编辑与导出。

这个练习会用到 URL 路由、视图、模板、模型和迁移，适合作为入门后的第一个 CRUD 项目。

## 常用扩展

下面这些 Django 扩展覆盖了常见需求。是否仍在维护、是否支持当前使用的 Django 版本，使用前建议查看各自文档。

| 扩展 | 适合的场景 |
| --- | --- |
| Wagtail | 内容管理系统 |
| django-haystack | 搜索，可集成 Elasticsearch、Solr、Whoosh 等搜索引擎 |
| django-taggit | 标签与分类 |
| django-guardian | 对象级权限管理 |
| django-filer | 文件管理 |
| django-allauth | 用户认证，支持 OAuth、OpenID 等多种方式 |
| django-ckeditor | 富文本编辑器 |
| django-contrib-comments | 评论系统 |
| django-mptt | 层次结构数据，如树形分类 |
