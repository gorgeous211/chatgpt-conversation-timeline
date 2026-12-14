<p align="center">
  <img src="public/preview.png" alt="Plugin Preview">
</p>

# 🕰️ ChatGPT 对话时间轴插件（二次开发版）

> 当前版本：**1.0.0**（二次开发版独立版本线，见 [CHANGELOG.md](./CHANGELOG.md)）

> 🇺🇸 English version available in [here](./README.md)

> **项目说明**
> 本项目是基于 [Reborn14/chatgpt-conversation-timeline](https://github.com/Reborn14/chatgpt-conversation-timeline) 二次开发并独立维护的新项目，由 [**gorgeous211**](https://github.com/gorgeous211) 维护。原项目采用 MIT 协议，原版权归 Reborn14 所有；本项目是在其基础上的修改版本，详见 [LICENSE](./LICENSE)。

本插件为 ChatGPT、DeepSeek 与 Google Gemini 的对话页面添加时间轴导航功能。本二次开发版保留原项目的多平台功能，并针对 ChatGPT 2026 年改版后的虚拟化界面做了兼容与稳定性改进：

- 适配新版 DOM：`data-turn-key`、`data-content-search-unit-key`、`.thread-scroll-container`。
- 通过 MAIN-world 的 React `rows` 桥接恢复完整的时间轴节点。
- ChatGPT 跳转改为稳定、直接的定位方式，不再使用会与虚拟列表冲突的平滑滚动。
- 修复点击时间轴节点时消息预览浮层抖动的问题。
- 保留原项目的 DeepSeek 与 Gemini 支持。

---

## ✨ 插件功能特色

- **🌐 支持多平台**: 同时为 **ChatGPT**、**DeepSeek** 和 **Google Gemini** 提供无缝的时间轴导航体验。
- **📍 一键跳转**: 为每条用户消息生成可点击锚点，支持一键跳转任意消息位置。
- **⭐ 标记重点**: 支持长按标记重点内容，并在时间轴上高亮显示。标记将保存在本地，刷新后依然保留。
- **🌗 自动主题**: 自动适应各个平台的深色/浅色主题。
- **⚙️ 完全控制**: 通过简洁的弹窗菜单，你可以一键全局启用/禁用，或为每个网站单独设置。

---

## 🧩 安装方式（适用于 Chrome / Edge 浏览器）

### 🛠 手动安装方式

本项目目前尚未发布到 Chrome 应用商店，请使用本地加载方式安装：

1. 下载本项目并找到 `extension/` 文件夹。
2. 打开浏览器，访问：`chrome://extensions/`
3. 右上角开启「开发者模式」。
4. 点击「加载已解压的扩展程序」。
5. 选择项目中的 `extension/` 文件夹进行加载。

> 安装成功后，打开任意 ChatGPT、DeepSeek 或 Gemini 的会话页面，即可看到页面右侧出现对话时间轴。

> [Chrome 应用商店中的版本](https://chromewebstore.google.com/detail/ickndngbbabdllekmflaaogkpmnloalg?utm_source=item-share-cb)属于原项目，不包含本项目的 ChatGPT 修复内容。

## 🙏 来源与致谢

- 本项目基于 [Reborn14/chatgpt-conversation-timeline](https://github.com/Reborn14/chatgpt-conversation-timeline)，原项目作者及版权所有者：**Reborn14**（MIT License）。
- 本二次开发项目的修改与维护：[**gorgeous211**](https://github.com/gorgeous211)（2026）。
- 原项目的灵感来源于 **Google AI Studio** 中优雅直观的对话时间线。

## 📄 开源协议

本项目采用 [MIT License](LICENSE) 协议，并保留原项目的版权与许可声明。
