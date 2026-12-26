# Changelog

本文件记录本二次开发版（Derived Edition）的版本变更。本项目基于
[Reborn14/chatgpt-conversation-timeline](https://github.com/Reborn14/chatgpt-conversation-timeline)
的 3.3.0 版本二次开发，自 1.0.0 起独立维护版本号。

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [1.1.0] - 2026-12-26

### 新增

- 新增自定义稳定右侧滚动条（可逆隐藏原生滚动条）与真实高度缓存，避免 ChatGPT 虚拟列表高度变化导致滚动条抖动。
- `chatgpt-thread-bridge.js` 支持从数组及 `content.parts` 提取用户消息文本，并为无文本的附件消息添加 `hasAttachment` 标记。

### 改进

- 适配 ChatGPT 2026-12 虚拟列表结构，兼容 `props.list.rows` 与 `getRowKey`，并扩展首尾节点采样范围。
- 重构 ChatGPT 跳转为统一的 rAF 平滑定位引擎（覆盖已挂载与未挂载虚拟节点），并补偿异步布局偏移与回退定位。
- 按 ID 复用时间轴节点 DOM，避免流式输出或虚拟滚动刷新时中断 hover、焦点与长按状态。
- 优化单行 tooltip 宽度自适应收缩、深浅色主题动态切换监听及 `prefers-reduced-motion` 无障碍支持。

### 变更

- 移除 `README.md`、`README.zh-CN.md` 中的预览图引用及 `public/preview.png`。
- 移除 `.github/workflows/release.yml` 自动发布工作流。

## [1.0.0] - 2026-12-15

### 新增

- 基于上游 3.3.0 建立二次开发版独立版本线，初始版本号为 1.0.0。
- 适配 ChatGPT 新 DOM：`data-turn-key`、`data-content-search-unit-key`、`.thread-scroll-container`。
- 通过 MAIN-world 的 React `rows` 桥接恢复完整的时间轴节点。
- ChatGPT 跳转改为直接定位，避免与虚拟列表冲突。

### 修复

- 修复点击时间轴节点时消息预览浮层抖动的问题。

### 保留

- 原项目的 ChatGPT、DeepSeek 与 Google Gemini 时间轴功能。
