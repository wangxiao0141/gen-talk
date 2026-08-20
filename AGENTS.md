<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# gen-talk 项目规则

## 开始工作前

- 先阅读 `docs/00-项目总览.md`、`docs/01-技术架构.md` 和当前任务对应的步骤文档。
- 修改 Next.js API、约定或文件结构前，按上方规则读取当前安装版本的本地文档。
- 需求、文档和代码冲突时，先说明冲突并同步文档，不让两套规则长期并存。

## 产品与安全边界

- 本项目默认且仅支持当前电脑本机运行，开发和生产服务必须绑定 `127.0.0.1`。
- `/api/talk`、`/api/screenplay` 和开发态 `/api/codex` 都是高成本入口；外部输入必须先经过字节上限和 Zod schema 校验，再进入模型或 Codex CLI。
- API Key、兼容端点、完整提示词和角色秘密不得写入日志、错误响应、测试快照或 Git。
- 本地 Codex 只能在 development 环境启用；必须保持临时目录、只读沙箱、环境变量白名单和中止清理机制。
- 如需公网或局域网访问，必须先单独设计认证、授权、限流、HTTPS 和部署威胁模型，不能只修改监听地址。

## 代码与目录边界

- `app/` 只放 Next.js 页面、错误边界和 Route Handler 编排；共享业务逻辑放到 `src/` 或 `lib/`。
- `src/` 是生成引擎、提示词、模型适配、运行时契约和服务端工具；不要反向依赖页面组件。
- `components/` 中页面级组件只负责编排；超过约 250 至 300 行或包含多个独立区块时，拆到同名 feature 子目录。
- `components/ui/` 继续沿用现有 shadcn 源码，聊天区域继续组合 assistant-ui；不要引入第二套 UI 或样式框架。
- 全局 CSS 只保存 Tailwind v4 主题变量、基础样式和跨组件设计令牌；业务样式留在对应组件。
- 不在 React 组件内部定义子组件；纯转换与协议适配优先放到独立模块。

## 质量门禁

- 静态检查使用 `oxlint`，格式化使用 `oxfmt`；不要添加 ESLint、Prettier 或其配置。
- 测试使用 Vitest；原有不烧 token 的契约脚本由 `pnpm test:contract` 保留。
- 交付前运行 `pnpm check`，它必须覆盖格式、lint、类型、测试和生产构建。
- 测试不得访问真实模型端点、使用真实密钥或产生付费调用；真实端点测量只通过明确的 `probe`/`failure-rate` 命令手动执行。
- 新增高风险输入或协议行为时，至少包含一个有效例和一个相邻无效/边界例。

## 交付规则

- 默认不提交、不推送；只有用户明确要求时才创建 commit 或推送。
- 保留用户已有未提交改动，不回滚、不覆盖无关文件。
- 文档、脚本、CI 和实际命令必须一致；如果某项未验证，交付时明确说明原因与残余风险。
