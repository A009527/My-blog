---
title: Git 常用命令速查
description: 日常开发最常用的 Git 操作,分支、回退、rebase、stash 一网打尽。
date: 2026-12-14
tags: [Git, 工具]
draft: false
---

## 提交相关

```bash
git status                    # 看工作区状态
git add -A                    # 暂存所有改动
git commit -m "feat: xxx"     # 提交
git log --oneline --graph     # 简洁的历史图
```

## 分支

```bash
git switch -c feature/x       # 新建并切换分支
git branch -d feature/x       # 删除已合并分支
git branch -D feature/x       # 强制删除
git merge feature/x           # 合并到当前分支
```

> 新版 Git 推荐 `switch` / `restore`,取代容易混淆的 `checkout`。

## 撤销

| 场景 | 命令 |
| --- | --- |
| 撤销未暂存的修改 | `git restore file` |
| 取消暂存 | `git restore --staged file` |
| 修改最近一次提交 | `git commit --amend` |
| 回退到某个提交(保留改动) | `git reset --soft HEAD~1` |
| 回退并丢弃改动 | `git reset --hard HEAD~1` |

⚠️ `reset --hard` 会丢工作区改动,执行前先确认。

## Rebase 整理历史

```bash
git rebase main               # 把当前分支变基到 main 上
git rebase -i HEAD~3          # 交互式整理最近 3 个提交
```

rebase 后的历史是一条直线,比 merge 更干净。但**不要 rebase 已经推送的公共分支**。

## Stash 暂存

```bash
git stash                     # 暂存当前改动
git stash list                # 查看暂存列表
git stash pop                 # 恢复并删除
git stash apply stash@{0}     # 恢复但保留
```

临时切分支又不想提交时很好用。

## 找 bug 的利器

```bash
git blame file.cs             # 每行是谁改的
git bisect start              # 二分查找引入 bug 的提交
git log -S "关键字"           # 找包含某字符串的提交
```
