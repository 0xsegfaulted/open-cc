# Building Claude Code from Leaked Source

本文档记录了从泄露的源码到可运行状态所做的全部改动。

源码通过 npm registry 暴露的 `.map` 文件提取，缺少构建配置和部分源文件，无法直接编译运行。

---

## 1. 创建构建配置

原项目缺少所有构建配置文件，需要从零创建。

### `package.json`

从源码中扫描所有 `import`/`require` 语句，识别出 ~40 个外部 npm 依赖，手动编写 `package.json`。

关键依赖版本选择：
- **React 19** — 源码使用了 `react/compiler-runtime`，仅 React 19 提供
- **Commander.js 12** — 源码调用 `configureHelp()` API，该 API 在 v13 中被移除
- **OpenTelemetry v2** — 源码使用 `resourceFromAttributes()`，仅 v2 提供

### `tsconfig.json`

```json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "baseUrl": ".",
    "paths": { "src/*": ["./src/*"] }
  }
}
```

源码中大量使用 `from 'src/utils/...'` 形式的绝对路径导入，需要配置 `paths` 别名。

### `bunfig.toml`

```toml
preload = ["./preload.ts"]

[loader]
".md" = "text"
".txt" = "text"
```

- **preload** — 启动前执行修复脚本（详见下文）
- **loader** — 源码中 `import x from './SKILL.md'` 需要将 `.md` 文件作为文本字符串导入

---

## 2. `preload.ts` — 解决三个运行时问题

### 2.1 注入编译期宏 `MACRO`

原项目通过 `bun build --compile` 在编译时注入 `MACRO.VERSION` 等全局变量。源码中多处引用 `MACRO.VERSION`，运行时不存在会 crash。

```ts
globalThis.MACRO = { VERSION: '1.0.75', BUILD_DATE: '...', COMMIT: 'dev' };
```

### 2.2 修复 React JSX 运行时

**问题**：Bun 在运行 `.tsx` 文件时始终使用 `jsxDEV`（开发模式 JSX 变换），但 React 19 在 `NODE_ENV=production` 下将 `react/jsx-dev-runtime` 中的 `jsxDEV` 设为 `undefined`。导致所有 JSX 渲染报错：`jsxDEV is not a function`。

**修复**：在 preload 中将 production 模式的 `jsx` 函数赋值给 `jsxDEV`：

```ts
const devRuntime = require('react/jsx-dev-runtime');
if (!devRuntime.jsxDEV) {
  devRuntime.jsxDEV = require('react/jsx-runtime').jsx;
}
```

### 2.3 Shim `bun:bundle` 模块

源码使用 `import { feature } from 'bun:bundle'` 进行编译期功能开关（dead code elimination）。该模块仅在 `bun build --compile` 时可用，运行时不存在。

通过 Bun plugin 拦截 `bun:bundle` 的解析，返回 `feature() => false`，关闭所有内部功能开关。

同时在 `node_modules/bundle/` 创建一个 shim 包（因为 Bun 将 `bun:bundle` 解析为包名 `bundle`），由 `postinstall` 脚本自动创建。

---

## 3. 补全 157 个缺失源码文件

源码从编译产物中提取，部分文件丢失。编写 Python 脚本扫描所有 import 语句，对比文件系统，找出 157 个被引用但不存在的模块，自动生成 stub 文件。

### 缺失文件分类

| 类别 | 数量 | 示例 |
|------|------|------|
| 核心类型定义 | 8 | `types/message.ts`, `types/tools.ts`, `types/utils.ts` |
| 内部工具 | ~20 | `TungstenTool`, `SleepTool`, `MonitorTool`, `WebBrowserTool` |
| 新功能模块 | ~15 | `proactive/`, `workflows/`, `ssh/`, `coordinator/` |
| SDK 类型 | 6 | `entrypoints/sdk/controlTypes.ts` 等 |
| Skill 模板 | ~25 | `skills/bundled/claude-api/*.md` |
| 服务模块 | ~15 | `services/skillSearch/`, `services/contextCollapse/` |
| UI 组件 | ~20 | `components/messages/`, `components/permissions/` |
| 其他 | ~48 | prompt 文本、配置类型、工具类型等 |

### Stub 生成策略

对每个缺失文件，从使用方的 import 语句推断需要导出的符号：
- `import type { X }` → `export type X = any`
- `import { X }` → `export const X: any = undefined as any`
- 无具名导入 → `export {}`

对 `.md`/`.txt` 文件生成空白占位内容。

---

## 4. 替换 7 个无法获取的内部包

以下包是 Anthropic 内部包或自定义原生插件，npm 上不存在。

| 包名 | 用途 | 影响范围 |
|------|------|----------|
| `@ant/claude-for-chrome-mcp` | Chrome 浏览器集成 | 3 个文件 |
| `@ant/computer-use-input` | 计算机操控输入层 | 1 个文件 |
| `@ant/computer-use-mcp` | 计算机操控 MCP 服务 | 7 个文件 |
| `@ant/computer-use-swift` | macOS Swift 桥接 | 1 个文件 |
| `color-diff-napi` | 语法高亮差异着色（原生插件） | 1 个文件 |
| `modifiers-napi` | 键盘修饰键检测（原生插件） | 1 个文件 |
| `audio-capture.node` | 语音模式录音（原生插件） | 1 个文件 |

**处理方式**：在 `src/shims/packages/` 下创建 TypeScript stub 文件，导出空实现。批量修改 16 个源文件的 import 路径指向本地 shim。

示例 (`src/shims/packages/ant-computer-use-mcp.ts`)：
```ts
export const API_RESIZE_PARAMS: any = {}
export function buildComputerUseTools(): any[] { return [] }
export type ComputerExecutor = any
// ...
```

注意：`@anthropic-ai/mcpb` 和 `@anthropic-ai/sandbox-runtime` 最初以为是内部包，实际在 npm 上公开可用，直接安装了真实版本。

---

## 5. 源码级修复

### 5.1 `bootstrap/state.ts` — 补充缺失导出

源码中 2 个函数被其他文件引用但不存在于 `state.ts` 中，添加 stub：

```ts
export function isReplBridgeActive(): boolean { return false }
export async function waitForScrollIdle(): Promise<void> {}
```

### 5.2 `main.tsx` — 修复 `void runHeadless`

原代码使用 `void runHeadless(...)` 调用 headless 模式的主函数，这意味着：
- 不等待 Promise 完成
- 错误被静默吞掉
- 进程可能提前退出

改为 `await runHeadless(...)` 使 print 模式正常工作。

### 5.3 `TungstenTool` — 创建空实现

`TungstenTool`（Anthropic 内部的 tmux 工具）被多处引用但源码缺失，创建了完整的空实现文件：
- `src/tools/TungstenTool/TungstenTool.ts`
- `src/tools/TungstenTool/TungstenLiveMonitor.tsx`

### 5.4 `src/ink/global.d.ts` — 全局类型声明

Ink 组件引用 `../global.d.ts`，需要在 `src/ink/` 下创建类型声明文件。

---

## 6. `postinstall` 脚本

`bun install` 会清除 `node_modules` 中手动创建的内容。`scripts/postinstall.cjs` 在每次安装后自动重建 `node_modules/bundle/` shim 包。

---

## 7. 依赖版本踩坑记录

| 问题 | 原因 | 解决 |
|------|------|------|
| `configureHelp is not a function` | Commander.js v13 移除了该 API | 降级到 v12 |
| `resourceFromAttributes not found` | OpenTelemetry v1 无此导出 | 升级到 v2 |
| `react/compiler-runtime not found` | React 18 无此模块 | 升级到 React 19 |
| `NoEventPriority not found` | CJS/ESM 互操作问题，需 `NODE_ENV=production` | 运行时设 `NODE_ENV=production` |
| `@anthropic-ai/claude-agent-sdk@^0.0.1 not found` | 最低版本为 0.0.4 | 改为 `^0.1.0` |

---

## 最终文件结构

```
claude-code/
├── package.json          # 依赖定义 + postinstall 脚本
├── tsconfig.json         # TypeScript 配置 + 路径别名
├── bunfig.toml           # Bun 配置：preload + loader
├── preload.ts            # 启动修复：MACRO、JSX、bun:bundle
├── claude-dev.sh         # 启动脚本
├── scripts/
│   └── postinstall.cjs   # 安装后自动创建 node_modules shim
├── src/
│   ├── shims/
│   │   ├── bun-bundle.ts           # bun:bundle shim（备用）
│   │   └── packages/               # 7 个内部包的本地 stub
│   │       ├── ant-claude-for-chrome-mcp.ts
│   │       ├── ant-computer-use-input.ts
│   │       ├── ant-computer-use-mcp.ts
│   │       ├── ant-computer-use-swift.ts
│   │       ├── audio-capture-napi.ts
│   │       ├── color-diff-napi.ts
│   │       └── modifiers-napi.ts
│   ├── tools/TungstenTool/         # 内部工具 stub
│   ├── types/                      # 补全的类型定义 stub
│   └── ...                         # 原始源码 + 157 个 stub 文件
└── .gitignore
```
