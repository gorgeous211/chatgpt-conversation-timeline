# Changelog

本文件记录本二次开发版（Derived Edition）的版本变更。本项目基于
[Reborn14/chatgpt-conversation-timeline](https://github.com/Reborn14/chatgpt-conversation-timeline)
的 3.3.0 版本二次开发，自 1.0.0 起独立维护版本号。

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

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
