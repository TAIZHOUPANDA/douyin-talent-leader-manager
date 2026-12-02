# 交接文档 · 佣金大师（抖店达人定向佣金 + 团长报团）

> 面向接手开发的 AI（Codex）与工程师。最后更新：2026-12-02

## 0. 一句话现状

**达人定向佣金功能已完整跑通并封装成 Windows 桌面程序（Electron）**；
**团长报团后台接口已抓包并真实报名验证成功**（活动「优聚品严选-草莓蛋糕」3901965），接口文档见 `automation/团长报团-接口抓包结果.md`，桌面程序模块待开发。

---

## 1. 项目目标

做一个工具，自动化抖店（jinritemai.com）精选联盟的两块业务：

1. **达人定向佣金**（已完成）：给商品设置指定达人的佣金策略，含日常佣金 + 投放期佣金。
2. **团长报团**（接口已通，程序待开发）：商家报名团长活动，接口已抓包并真实报名验证成功，详见 `automation/团长报团-接口抓包结果.md`。

用户是非技术人员，最终交付物要求：**Windows 上双击即可运行的独立程序**，不要命令行、不要网页部署。

---

## 2. 仓库结构

```
.
├── HANDOFF.md                  ← 本文档（接手必读）
├── automation/                 ← 阶段一：Playwright 探索脚本 + 抓包资料
│   ├── README.md               ← 脚本使用说明
│   ├── config.example.json     ← 配置样例（商品ID、达人UID、佣金）
│   ├── 接口抓包结果.md          ← ★ 核心：达人定向佣金后台 POST 接口文档
│   ├── 团长报团-接口抓包结果.md  ← ★ 团长报团后台接口文档（2026-12-02 新增）
│   ├── 双击我打开浏览器.bat      ← 以调试端口启动 Chrome，供脚本连接
│   └── src/
│       ├── main.js             ← 入口：--probe 探测 / --submit 真提交
│       ├── flow.js             ← 完整流程编排
│       ├── locators.js         ← 元素定位（多候选文案匹配）
│       ├── capture.js          ← POST 抓包监听（敏感 header 已脱敏）
│       ├── probe.js            ← 页面元素 dump
│       ├── goods.js            ← 商品抓取逻辑
│       └── grab-goods.js       ← 商品清单抓取入口
├── desktop-app/                ← 阶段二：Electron 桌面程序源码
│   ├── main.js                 ← ★ 主进程：登录态 + 接口直连 + IPC
│   ├── preload.js              ← 暴露 IPC API 给渲染进程
│   ├── index.html              ← 界面结构
│   ├── style.css               ← 样式
│   ├── renderer.js             ← 渲染进程逻辑
│   ├── package.json            ← 依赖与打包配置
│   └── 使用说明.md             ← 面向终端用户的使用说明
└── goods-output/goods.json     ← 商品清单样例（5 件商品，主图+标题+ID）
```

**注意**：250MB 的 `佣金大师-便携版.zip`、`node_modules/`、`runs/`（抓包运行时数据）**不入库**，通过 .gitignore 排除。

---

## 3. 关键技术结论（踩坑得来，务必遵守）

### 3.1 登录态方案：不碰 Cookie，复用浏览器会话

- 前期用 Playwright 通过 CDP 连接用户已登录的 Chrome（`双击我打开浏览器.bat` 以 `--remote-debugging-port=9222` 启动）。
- 登录态**始终留在浏览器/程序内**，不导出 Cookie、不进对话、不落盘明文。
- 用户最初说"获取 CK"，已明确告知不要把 Cookie 贴出来。

### 3.2 接口直连可行（最终采用）

关键验证：**在已登录的页面上下文里直接 `fetch()` 调接口，能成功**，无需模拟点击、无需手动拼 csrf token。

```js
// 在 BrowserWindow 的 webContents 里执行
await win.webContents.executeJavaScript(`
  fetch('/doudian_pc/pc/api/strategy/check/user', {...}).then(r => r.json())
`)
```

因此 `desktop-app/main.js` 采用：内嵌一个隐藏的 `workWindow` 保持登录态，所有接口都在这个窗口的页面上下文里用 `fetch` 发出。这样 Cookie / `x-secsdk-csrf-token` 都由浏览器自动带上。

> ⚠️ 不要尝试用纯 Node `axios`/`http` 直连接口：请求头里有字节风控 token（`x-secsdk-csrf-token`）、URL 上有 `__token`，与登录态绑定且会刷新，纯 HTTP 客户端很难稳定复现。

### 3.3 商品 ID 的坑

- 用户曾给出短 ID `72685345493`，**搜不到**。
- 商品管理页（`/ffa/g/list`）里的真实商品 ID 都是 **19 位长 ID**（如 `3809262574302789689`）。
- 已实现从商品管理页抓取 主图 + 标题 + 商品ID，输出 `goods-output/goods.json`。
- 建议流程：先从商品清单选商品，再用其 ID 提交，避免选错。

### 3.4 Electron 打包

- `electron-builder` 打 NSIS 安装版在本环境**失败**（下载 Electron 45.6.0 超时 600s）。
- 最终采用**手动组装绿色便携版**：把程序代码放进 `electron dist/resources/app/`，双击 `electron.exe` 即运行。已实测可用。
- 启动需 unset 环境变量 `ELECTRON_RUN_AS_NODE`，否则 Electron 以普通 Node 模式运行、无 GUI。
- 沙箱环境需 `--disable-gpu --no-sandbox`（代码里已加 `app.disableHardwareAcceleration()`）。
- `main.js` 里的 `loadFile` 必须用 `path.join(__dirname, 'index.html')`，否则打包后找不到界面文件。

---

## 4. 核心接口（详见 automation/接口抓包结果.md）

| 接口 | 路径 | 作用 |
|---|---|---|
| 达人识别 | `POST /doudian_pc/pc/api/strategy/check/user` | 校验达人 UID 有效性/电商权限 |
| 创建策略 | `POST /doudian_pc/pc/api/strategy/create` | ★ 最终提交，带商品/达人/双佣金 |

创建策略请求体骨架：

```json
{
  "is_check_swap": true,
  "product_ids": "<商品ID>",
  "all_kol_strategy": {},
  "condition_circle_strategy": [],
  "orient_kol_strategy": [{
    "user_info": [{"user_id": "<达人UID>", "app_id": 1128, "kol_source": 1}],
    "cos_ratio": [{"cos_ratio": 5, "ladder_bar": null, "ladder_cos_ratio": 5, "cos_ratio_type": 3}],
    "cos_ratio_info": [{"cos_ratio": 5, "ladder_cos_ratio": 5, "cos_ratio_type": 3}],
    "end_time": "3000-01-01 00:00:00"
  }]
}
```

- `cos_ratio` = 日常佣金，`ladder_cos_ratio` = 投放期佣金，整数百分比。
- `cos_ratio_type: 3` = 双佣金类型。
- `end_time: 3000-01-01 00:00:00` = 长期有效。
- 成功返回：`{"st":0,"code":0,"data":{"succ_strategy_count":1,...}}`

---

## 5. 已完成功能清单（桌面程序）

`desktop-app/` 通过 IPC 暴露 5 个能力：

| IPC | 作用 |
|---|---|
| `login` | 显示登录窗口 |
| `check-login` | 检查登录态 |
| `grab-goods` | 抓取商品清单（主图+标题+ID） |
| `recognize(uid, productId)` | 识别达人 |
| `submit(payload)` | 提交佣金策略 |

界面：登录状态、带图商品勾选、达人 UID 输入、日常/投放期佣金输入、识别/提交按钮、日志区。

**验证情况**：达人 UID `1670895965576413`（美好生活）已真实识别成功并提交成功，佣金 5%/5%。

---

## 6. 待办 / 下一步

### 6.1 团长报团（主线待办）

**已完成**：操作流程走通 + 后台接口抓包 + 真实报名验证（活动 3901965，商品 3837629100516835791 报名成功进入待审核）。接口文档见 `automation/团长报团-接口抓包结果.md`。

**待开发**：

- [ ] 把报名接口 `POST /ecom/captain/shop/activity/apply` 封装进桌面程序 IPC
- [ ] 界面加"团长报团"标签页：活动码输入 → 拉取活动详情/商品列表 → 勾选商品 → 填双佣金/结束时间/保护期 → 报名
- [ ] `product_promotion_id` 需从商品列表接口响应或 DOM 中提取（抓包样本见文档）
- [ ] 报名前二次确认（活动要求可能写"团长勿报"，避免误操作）
- [ ] 批量报名接口与单商品报名的差异待验证（本次抓的是单商品）

### 6.2 达人定向可优化项

- [ ] 批量提交：目前单商品单策略，可扩展多商品/多达人
- [ ] 策略管理：查看/修改/删除已创建的策略（删除接口尚未抓包）
- [ ] 提交前二次确认弹窗（当前点提交即生效）
- [ ] 登录态持久化验证（Electron 默认保留 session，需长期观察）

---

## 7. 给用户的重要提醒（延续到交接）

- 提交是**真实生效**操作，务必核对商品和佣金数值。
- 批量操作可能触发平台风控，建议先单条测试。
- 任何情况下都不要把 Cookie / token 贴到对话或代码里。

---

## 8. 环境与版本

- Node.js + `playwright-core`（automation 用）
- Electron v24.23.0（便携版实际使用；package.json 里的 45.6.0 是打包尝试残留，可无视或统一）
- 工作目录：`C:/Users/Administrator/WorkBuddy/2026-12-02-13-35-09/`
- 原始抓包数据因体积较大未入库，接口详情已完整整理进 `automation/接口抓包结果.md`
