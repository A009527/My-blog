---
title: Linux 排查端口占用
description: 服务起不来?端口被占了?一套组合拳定位到底是谁占着端口。
date: 2026-12-10
tags: [Linux, 运维]
draft: false
---

## 先看谁在监听

```bash
ss -tlnp
```

输出示例:

```
LISTEN 0  128  0.0.0.0:8080  0.0.0.0:*  users:(("java",pid=1234,fd=56))
```

- `-t` TCP、`-l` 监听、`-n` 数字端口、`-p` 显示进程
- `pid` 就是占用者

老系统没有 `ss` 时用:

```bash
netstat -tlnp
```

## 定位到进程细节

拿到 pid 后:

```bash
ps -ef | grep 1234
ls -l /proc/1234/cwd        # 进程工作目录
ls -l /proc/1234/exe        # 可执行文件路径
```

## 杀进程

```bash
kill 1234          # 优雅终止(SIGTERM)
kill -9 1234       # 强制杀掉(SIGKILL)
```

先 `kill` 再 `kill -9`,给程序机会清理连接和临时文件。

## 检查防火墙

端口开着但连不上,多半是防火墙:

```bash
# Ubuntu/Debian
sudo ufw status

# CentOS/RHEL
sudo firewall-cmd --list-all

# 直接放行
sudo ufw allow 8080/tcp
sudo firewall-cmd --add-port=8080/tcp --permanent
```

## 一个常见坑

`ss -tlnp` 显示 `127.0.0.1:8080`,说明只监听本地回环——**外部访问不到**。要让外网连上,服务得绑定 `0.0.0.0`。

```bash
# 错误:只对本机开放
java -jar app.jar --server.address=127.0.0.1

# 正确:监听所有网卡
java -jar app.jar --server.address=0.0.0.0
```

## 排障顺序

1. `ss -tlnp` → 服务到底起没起
2. `ps` → 进程还活着吗
3. `ufw` / `firewalld` → 防火墙放行了吗
4. 云厂商安全组 → 云端是否放行
5. 从外部 `curl -v` → 确认是不是网络问题
