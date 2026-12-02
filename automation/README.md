# 达人定向佣金自动化（第一版）

基于 Playwright + CDP，直接操作你**已登录**的浏览器页面。脚本不读取、不导出、不保存 Cookie，登录态完全留在你的浏览器里。

## 1. 启动带调试端口的浏览器

脚本通过 `http://127.0.0.1:9222` 连接浏览器。请先关闭已开的 Chrome/Edge，然后用以下命令启动（Windows，cmd）：

**Edge：**

```
msedge --remote-debugging-port=9222 --user-data-dir=C:\pw-profile
```

**Chrome：**

```
chrome --remote-debugging-port=9222 --user-data-dir=C:\pw-profile
```

如果提示找不到命令，用完整路径，例如：

```
"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --remote-debugging-port=9222 --user-data-dir=C:\pw-profile
```

启动后在浏览器里正常登录抖店/精选联盟后台。

## 2. 配置

```
cd C:\Users\Administrator\WorkBuddy\2026-12-02-13-35-09\automation
copy config.example.json config.json
```

编辑 `config.json`：

- `productId`：商品 ID。**注意**：脚本先搜这个 ID，搜不到会自动改用列表第一个商品（方便测试）
- `talentUids`：达人 UID 数组，可填多个，一次性粘贴识别（最多 200 个）。必须是**真实有效的达人 UID**，截图里的示例 UID 无效
- `dailyCommission`：日常佣金，整数 5-80（如 12 表示 12%）
- `campaignCommission`：投放期佣金，整数 5-80
- `cdpUrl`：默认 `http://127.0.0.1:9222`，一般不用改

## 3. 运行

**跑 dry-run（不提交，走到提交前停止）：**

```
node src/main.js
```

脚本会依次：进入联盟推广 → 新增推广策略 → 搜商品/选商品 → 确认推广 → 切到「指定达人佣金」→ 添加达人并识别 → 填双佣金 → 在提交前停止。

检查 `runs/<时间戳>/` 下的截图，确认每一步都对。若达人识别结果为 0，脚本会自动停止。

**确认无误后才真正提交：**

```
node src/main.js --submit
```

**页面结构变了需要校准时：**

```
node src/main.js --probe
```

导出当前页面元素和截图。

## 当前状态

已在你真实页面上校准过 selector（2026-12-02），全流程 dry-run 走到达人识别步骤正常。佣金输入框 `#cos_ratio`（日常）、`#ladder_cos_ratio`（投放期）验证可正常填写。

唯一未端到端验证的是「有效达人 → 确定添加 → 提交」，因为截图里的示例 UID 无效。用真实 UID 跑一次 dry-run 即可确认。

## 4. 安全说明

- 默认 dry-run，不加 `--submit` 绝不会点提交按钮。
- 每一步都有截图留痕，出问题可回溯。
- 失败时自动 dump 当前页面元素到 `runs/<时间戳>/probe-error-*.json`。
- 建议先用低佣金、测试商品跑通，避免平台风控。

## 5. 当前状态

Selector 按截图文案做了多候选匹配，但**未在真实页面上验证**。首次运行大概率需要在探测结果基础上校准 `src/locators.js`。把 probe 输出发我即可。
