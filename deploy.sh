#!/usr/bin/env bash
# ============================================================
# 一键部署 Astro 博客到服务器
#   构建 -> 备份旧版本 -> rsync 上传 -> 校验
#
# 用法:
#   ./deploy.sh                     # 读取 deploy.env 或环境变量
#   ./deploy.sh --dry-run           # 只演练,不真正上传
#   DEPLOY_HOST=1.2.3.4 ./deploy.sh # 临时指定服务器
# ============================================================
set -euo pipefail

# ---------- 定位脚本目录 ----------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# ---------- 加载配置 ----------
if [[ -f "$SCRIPT_DIR/deploy.env" ]]; then
  # shellcheck disable=SC1091
  source "$SCRIPT_DIR/deploy.env"
fi

# ---------- 默认配置(可被 deploy.env 或环境变量覆盖)----------
DEPLOY_USER="${DEPLOY_USER:-root}"
DEPLOY_HOST="${DEPLOY_HOST:-}"
DEPLOY_PORT="${DEPLOY_PORT:-22}"
DEPLOY_PATH="${DEPLOY_PATH:-/var/www/blog}"
DEPLOY_KEY="${DEPLOY_KEY:-}"          # 可选:SSH 私钥路径
BASE_PATH="${BASE_PATH:-/}"           # 部署到域名根目录用 /,子目录用 /xxx/
SITE_URL="${SITE_URL:-}"              # 可选:自定义域名
BACKUP="${BACKUP:-1}"                 # 1=部署前备份旧版本
KEEP_BACKUPS="${KEEP_BACKUPS:-5}"     # 保留最近几份备份
DRY_RUN=0

# ---------- 参数解析 ----------
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    -h|--help)
      sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "未知参数: $arg(用 --help 查看用法)" >&2
      exit 1
      ;;
  esac
done

# ---------- 日志 ----------
C_RESET='\033[0m'; C_GREEN='\033[0;32m'; C_YELLOW='\033[0;33m'
C_RED='\033[0;31m'; C_BLUE='\033[0;34m'; C_BOLD='\033[1m'
info()  { printf "${C_BLUE}[信息]${C_RESET} %s\n" "$*"; }
ok()    { printf "${C_GREEN}[成功]${C_RESET} %s\n" "$*"; }
warn()  { printf "${C_YELLOW}[警告]${C_RESET} %s\n" "$*"; }
err()   { printf "${C_RED}[错误]${C_RESET} %s\n" "$*" >&2; }
step()  { printf "\n${C_BOLD}==> %s${C_RESET}\n" "$*"; }

# ---------- 前置检查 ----------
step "检查环境"

if [[ -z "$DEPLOY_HOST" ]]; then
  err "未配置服务器地址。请设置 DEPLOY_HOST(见 deploy.env.example)"
  exit 1
fi

for cmd in pnpm rsync ssh; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    err "缺少命令: $cmd,请先安装"
    exit 1
  fi
done

if [[ ! -f package.json ]]; then
  err "当前目录不是 Astro 项目根目录(缺少 package.json)"
  exit 1
fi

# SSH 参数
SSH_OPTS=(-p "$DEPLOY_PORT" -o StrictHostKeyChecking=accept-new -o ConnectTimeout=15)
if [[ -n "$DEPLOY_KEY" ]]; then
  SSH_OPTS+=(-i "$DEPLOY_KEY")
fi
REMOTE="${DEPLOY_USER}@${DEPLOY_HOST}"
REMOTE_TARGET="${REMOTE}:${DEPLOY_PATH}/"

info "服务器: ${REMOTE}  (端口 ${DEPLOY_PORT})"
info "部署路径: ${DEPLOY_PATH}"
info "Base 路径: ${BASE_PATH}"
[[ -n "$SITE_URL" ]] && info "站点地址: ${SITE_URL}"
[[ "$DRY_RUN" == "1" ]] && warn "DRY-RUN 模式:不会真正改动服务器"

# 测试 SSH 连通性
step "测试 SSH 连接"
if ! ssh "${SSH_OPTS[@]}" "$REMOTE" "echo ok" >/dev/null 2>&1; then
  err "无法连接服务器 ${REMOTE}。请检查 IP、端口、密钥或防火墙。"
  exit 1
fi
ok "SSH 连接正常"

# ---------- 构建 ----------
step "构建静态站点"
info "清理旧产物..."
rm -rf dist
info "执行 pnpm build ..."
SITE_URL="$SITE_URL" BASE_PATH="$BASE_PATH" pnpm build
if [[ ! -f dist/index.html ]]; then
  err "构建失败:未生成 dist/index.html"
  exit 1
fi
SIZE=$(du -sh dist | cut -f1)
ok "构建完成,产物大小 ${SIZE}"

# ---------- 备份旧版本 ----------
if [[ "$BACKUP" == "1" ]]; then
  step "备份服务器上的旧版本"
  if ssh "${SSH_OPTS[@]}" "$REMOTE" "test -d '${DEPLOY_PATH}' && [ -n \"\$(ls -A '${DEPLOY_PATH}' 2>/dev/null)\" ]"; then
    STAMP=$(date +%Y%m%d_%H%M%S)
    BACKUP_DIR="${DEPLOY_PATH}.bak.${STAMP}"
    if [[ "$DRY_RUN" == "1" ]]; then
      info "[dry-run] 将备份 ${DEPLOY_PATH} -> ${BACKUP_DIR}"
    else
      ssh "${SSH_OPTS[@]}" "$REMOTE" "cp -a '${DEPLOY_PATH}' '${BACKUP_DIR}'"
      ok "已备份到 ${BACKUP_DIR}"
      # 只保留最近 N 份
      ssh "${SSH_OPTS[@]}" "$REMOTE" "ls -dt '${DEPLOY_PATH}'.bak.* 2>/dev/null | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm -rf"
    fi
  else
    info "服务器上暂无旧版本,跳过备份"
  fi
fi

# ---------- 创建目标目录 ----------
step "准备目标目录"
if [[ "$DRY_RUN" == "1" ]]; then
  info "[dry-run] 将创建目录 ${DEPLOY_PATH}"
else
  ssh "${SSH_OPTS[@]}" "$REMOTE" "mkdir -p '${DEPLOY_PATH}'"
  ok "目录就绪"
fi

# ---------- 上传 ----------
step "上传文件 (rsync)"
RSYNC_FLAGS=(-az --delete --human-readable --info=progress2)
if [[ "$DRY_RUN" == "1" ]]; then
  RSYNC_FLAGS+=(--dry-run)
fi
RSYNC_SSH="ssh -p ${DEPLOY_PORT} -o StrictHostKeyChecking=accept-new -o ConnectTimeout=15"
[[ -n "$DEPLOY_KEY" ]] && RSYNC_SSH+=" -i ${DEPLOY_KEY}"

rsync "${RSYNC_FLAGS[@]}" -e "$RSYNC_SSH" dist/ "$REMOTE_TARGET"
ok "上传完成"

# ---------- 校验 ----------
step "校验部署结果"
if [[ "$DRY_RUN" == "1" ]]; then
  info "[dry-run] 跳过远程校验"
else
  REMOTE_FILES=$(ssh "${SSH_OPTS[@]}" "$REMOTE" "find '${DEPLOY_PATH}' -type f | wc -l" | tr -d ' ')
  LOCAL_FILES=$(find dist -type f | wc -l | tr -d ' ')
  info "本地文件数: ${LOCAL_FILES},远程文件数: ${REMOTE_FILES}"
  if [[ "$REMOTE_FILES" -ne "$LOCAL_FILES" ]]; then
    warn "文件数量不一致,请人工确认"
  else
    ok "文件数量一致"
  fi
fi

echo
if [[ "$DRY_RUN" == "1" ]]; then
  ok "DRY-RUN 完成,未改动服务器"
else
  ok "部署完成 🎉"
  if [[ -n "$SITE_URL" ]]; then
    echo "   访问: ${SITE_URL}"
  else
    echo "   请用浏览器访问你的域名确认"
  fi
fi
