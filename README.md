<p align="center">
  <img src="public/preview.png" alt="Plugin Preview">
</p>

# 🕰 ChatGPT Conversation Timeline Extension (Derived Edition)

> Current version: **1.0.0** (independent version line for the derived edition, see [CHANGELOG.md](./CHANGELOG.md))

> 🇨🇳 查看中文版：[README.zh-CN.md](./README.zh-CN.md)

> **About this project**
> This is a new project derived from [Reborn14/chatgpt-conversation-timeline](https://github.com/Reborn14/chatgpt-conversation-timeline), independently modified and maintained by [**gorgeous211**](https://github.com/gorgeous211). The original project is licensed under the MIT License; original copyright © 2025 Reborn14. See [LICENSE](./LICENSE).

An extension that adds an interactive timeline to your AI chat conversations. **Supports ChatGPT, DeepSeek, and Google Gemini.**

This derived project keeps the original multi-platform timeline features and focuses on compatibility and stability for ChatGPT's 2026 virtualized UI:

- Adapts to ChatGPT's new DOM structure (`data-turn-key`, `data-content-search-unit-key`, `.thread-scroll-container`).
- Restores the complete conversation index through a MAIN-world React `rows` bridge.
- Uses direct, stable positioning for ChatGPT jumps instead of smooth-scroll animations that fight the virtual list.
- Prevents node preview tooltips from flickering when a timeline node is clicked.
- Retains the original DeepSeek and Gemini support.

---

## ✨ Features

- **🌐 Multi-Platform Support**: Works seamlessly on **ChatGPT**, **DeepSeek**, and **Google Gemini**.
- **📍 Clickable Markers**: Instantly jump to any point in the conversation via clickable markers for each user message.
- **⭐ Star Messages**: Long-press a message to star it, and see it highlighted on the timeline. Stars are saved locally and persist across sessions.
- **🌗 Auto-Theming**: Automatically adapts to the light/dark theme of each platform.
- **⚙️ Full Control**: A simple popup menu allows you to enable or disable the timeline globally or for each site individually.

---

## 🧩 How to Install (Chrome / Edge)

### 🛠 Manual Installation

This derived project is not currently published on the Chrome Web Store. Install the local build:

1. Download this repository and locate the `extension/` folder.
2. In your browser, go to: `chrome://extensions/`
3. Enable “Developer Mode” (top right).
4. Click **“Load unpacked”**.
5. Select the `extension/` folder to install.

> After installation, open any ChatGPT, DeepSeek, or Gemini conversation and the timeline will appear on the right.

> The [Chrome Web Store listing](https://chromewebstore.google.com/detail/ickndngbbabdllekmflaaogkpmnloalg?utm_source=item-share-cb) belongs to the original upstream project and does not include this project's ChatGPT fixes.

## 🙏 Attribution and Acknowledgements

- This project is based on [Reborn14/chatgpt-conversation-timeline](https://github.com/Reborn14/chatgpt-conversation-timeline). Original author and copyright holder: **Reborn14** (MIT License).
- Derived project modifications and maintenance: [**gorgeous211**](https://github.com/gorgeous211) (2026).
- The original project was inspired by the timeline navigation interface in **Google AI Studio**.

---

## 📄 License

This project is open-sourced under the [MIT License](LICENSE). The original copyright and license notice are preserved.
