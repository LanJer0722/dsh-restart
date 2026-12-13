# dsh-restart

One-click restart for the DeepSeek Harness desktop app on Windows.

A single row in **Settings → General → Preferences**. Click **Restart now** and the app closes and launches again — no confirmation dialog, no extra button in the sidebar, no page in the session list.

---

## What it does

- Adds one row to the Preferences group of the General settings page, right after Language, Appearance and Font size.
- The row follows the native settings look: 14px/20px title, 12px/18px description, and a button using the app's own outline + small Button spec. All colors come from the `--dsw-*` theme tokens, so it matches light and dark themes.
- Clicking the button asks the Host for a fresh one-time token, then submits the restart. While the helper runs the button is disabled and the label switches to *Restarting…*. Failures are shown inline in the row — the page never needs to be reloaded.
- UI language follows the browser: Chinese for `zh-*`, English for everything else.

## Requirements

- **Windows.** This plugin restarts the Windows desktop application; on other platforms the row appears but the action reports that restarts are unsupported.
- The desktop build of DeepSeek Harness, running the normal packaged app (the plugin identifies the desktop main process through the Host's ancestor process chain).

## Install

From dsh-market, or with the DSH profile CLI:

```sh
dsh plugin add @lanjer0722/dsh-restart
```

(The repository is `LanJer0722/dsh-restart`; the npm package is scoped because the unscoped `dsh-restart` name belongs to another plugin.)

Once installed, open **Settings → General → Preferences** and use the *Restart DSH* row.

## How the restart is performed

The restart is not a shell command with a path argument. The Host hands the work to a short-lived PowerShell helper that:

1. Walks up from the Host process to the desktop main process and requires it to have a visible main window.
2. Verifies the executable path and records the process start time, then waits 3 seconds and re-checks both — this refuses to act if the process identity changed in between.
3. Asks the window to close, waits up to 8 seconds, then terminates it only after re-verifying path and start time.
4. Launches the same executable again with `Start-Process`.

The helper is created through `Win32_Process.Create` so it survives the Host process it was started from.

## Safety notes

- **Running tasks are interrupted.** Any work in progress in the app is lost when the window closes. There is no confirmation dialog by design.
- Only the owner connection may call the restart endpoint; other callers receive `FORBIDDEN`.
- The endpoint accepts no executable path, PID, or command argument — only the fixed random token issued by the `status` call in the same app session.
- The plugin sends no telemetry, contacts no network service, and keeps no configuration.

## Caveat

The Host side talks to DSH's internal Connection RPC channel (`connection.rpc.handle`) so that the browser bundle can reach it with the same mechanism the app itself uses. That channel is not part of the public plugin documentation, so a future DSH release could change it. If that happens, the row will show a transport error instead of restarting; the plugin then needs a small update.

## Development

```sh
node check.mjs
```

The check runs the Host module in a sandbox with a fake `connection.rpc`/`subprocess` pair and drives the client component through a fake module loader. It asserts the slot registration, the single-click sequence, the wire envelope shape (`payload` must be present — the Host schema declares it non-optional), token/owner/parameter checks, the unsupported-platform path and the helper's identity guards. It does not start any process, install anything, or touch the profile.

## License

MIT

---

# 中文说明

在 Windows 桌面版 DeepSeek Harness 的**设置 → 通用 → 偏好**里加一行「重启 DSH」。点「立即重启」，应用会关闭并重新拉起：没有确认弹窗，左侧栏和会话区也不会多出任何入口。

- 这一行排在语言、外观、字号之后，外观沿用设置页原生行的规格，颜色全部取 `--dsw-*` 主题 token，亮色/暗色主题都匹配。
- 点击时先向 Host 申请一次性令牌，再提交重启；进行中按钮置灰显示「正在重启…」，失败原因就地显示，不需要刷新页面。
- 界面语言跟随浏览器：`zh-*` 显示中文，其它显示英文。

**要求**：Windows 桌面应用。其它平台会提示不支持重启。

**注意**：重启会中断所有进行中的任务，且没有任何确认步骤；插件不联网、不收集数据、不保留配置。

Host 侧使用的是 DSH 内部的 Connection RPC 通道，不在公开插件文档里，未来 DSH 升级可能改动它；届时这一行会显示传输错误，需要小幅更新插件。

**开发自检**：`node check.mjs`（不启动任何进程，不安装、不修改 profile）。

MIT License
