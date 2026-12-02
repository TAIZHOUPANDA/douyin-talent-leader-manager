# 交接文档 · 佣金大师（抖店达人定向佣金 + 团长报团）

> 面向接手开发的 AI（Codex）与工程师。最后更新：2026-12-02

## 0. 一句话现状

**达人定向佣金和团长报团均已真实提交验证成功，并已整合进 Windows Electron 便携桌面程序。** 最新界面已改为单页统一参数 + 商品标签切换；达人 UID 和活动码每次填写，不进入持久化预设。

本次已完成源码语法检查、DOM 引用检查和便携包重新组装；未对最新界面重复执行真实业务提交，避免产生额外佣金/报名数据。

---

## 1. 项目目标

做一个 Windows 双击即用的桌面工具，自动化抖店精选联盟业务：

1. **达人定向佣金**：选择商品和达人，设置日常佣金 + 投放期佣金。
2. **团长报团**：输入活动码加载活动商品，设置佣金、服务费、报名结束日期和保护期并报名。
3. **统一预设**：两个功能共用可复用参数，减少重复填写。

用户是非技术人员，最终交付物要求：Windows 独立程序，不要命令行和网页部署。

---

## 2. 仓库结构

```text
.
├── HANDOFF.md                    ← 本文档（接手必读）
├── README.md
├── automation/                   ← Playwright 探索脚本 + 抓包资料
│   ├── README.md
│   ├── config.example.json
│   ├── 接口抓包结果.md            ← 达人定向佣金接口
│   ├── 团长报团-接口抓包结果.md    ← 团长报团接口
│   ├── 双击我打开浏览器.bat
│   ├── goods-output/             ← 商品采集样例
│   └── src/
│       ├── main.js               ← --probe / --submit 入口
│       ├── flow.js
│       ├── locators.js
│       ├── capture.js
│       ├── probe.js
│       ├── goods.js
│       └── grab-goods.js
├── desktop-app/                  ← Electron 桌面程序源码
│   ├── main.js                   ← 主进程：登录态、接口、IPC、预设持久化
│   ├── preload.js                ← 安全暴露 IPC API
│   ├── index.html
│   ├── style.css
│   ├── renderer.js
│   ├── package.json
│   └── 使用说明.md
├── portable-build/               ← 本机便携运行目录（不入库）
└── 佣金大师-便携版.zip            ← 最终便携包（不入库）
```

`.gitignore` 排除依赖、便携目录、ZIP、运行时抓包数据和本地账号配置。不要提交 `goods-config.json`、Cookie、token 或真实登录数据。

---

## 3. 关键技术结论

### 3.1 登录态：复用浏览器会话，不碰 Cookie

- automation 阶段使用 Playwright 通过 CDP 连接已登录 Chrome。
- Electron 阶段使用隐藏 `BrowserWindow` 保持登录态。
- 所有接口请求都在已登录页面上下文执行 `fetch()`，Cookie 和 `x-secsdk-csrf-token` 由浏览器自动携带。
- 抖店主站为 `fxg.jinritemai.com`，团长活动接口位于 `buyin.jinritemai.com`，两者均检查为有效登录状态。
- 不使用纯 Node HTTP 客户端直连：风控 token 与登录态绑定且会刷新。

### 3.2 商品 ID

- 商品管理页 `/ffa/g/list` 中的真实商品 ID 为 19 位长 ID。
- 不要使用搜索页里的短 ID。
- 团长报名同时需要 `product_id` 和活动商品列表返回的 `product_promotion_id`，两者不能混用。

### 3.3 Electron 便携打包

- 本机采用手动组装：程序源码放入 `portable-build/resources/app/`，入口为 `佣金大师.exe`。
- 启动脚本使用 `--disable-gpu --no-sandbox`。
- 沙箱环境需清除 `ELECTRON_RUN_AS_NODE`。
- `package.json` 的实际 Electron 版本不是便携包运行时版本；便携包沿用已验证的本地 Electron v24.23.0。
- 若重新打包，必须包含 `preload.js`，否则渲染进程拿不到 `window.api`。

---

## 4. 数据模型与预设规则（最新需求）

### 持久化预设

保存在程序目录 `goods-config.json` 的 `preset` 字段：

```json
{
  "daily": 5,
  "campaign": 5,
  "serviceRate": 0,
  "adServiceRate": 0,
  "endDate": "2027-12-02",
  "protectMonths": 0
}
```

### 本次任务数据，不持久化

- 达人 UID：支持多个，逗号、换行或空格分隔，纯数字 5–25 位。
- 团长活动码：纯数字，每次输入。

主进程 `sanitizePreset()` 和渲染层 `PRESET_FIELDS` 使用同一白名单。即使旧配置、导入文件或 IPC 参数中混入 `talentUids` / `leaderCode`，也不会保存或导出。

活动码变化时立即清空旧活动商品和勾选状态；提交前还会再次校验当前活动码与已加载活动一致。

---

## 5. 桌面程序与 IPC

| IPC | 作用 |
|---|---|
| `login` / `hide-login` / `check-login` | 登录窗口与登录态 |
| `grab-goods` | 抓取店铺商品主图、标题、长商品 ID |
| `recognize(uid, productId)` | 校验达人 UID |
| `submit(payload)` | 提交达人定向佣金 |
| `leader-fetch(activityCode)` | 加载团长活动详情和商品 |
| `leader-apply(payload)` | 提交单商品团长报名 |
| `load-preset` / `save-preset` | 读取/保存白名单预设 |
| `export-preset` / `import-preset` | 导出/导入预设 |
| `log` | 主进程日志推送到界面 |

### 达人定向核心请求

`POST /doudian_pc/pc/api/strategy/create`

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

`cos_ratio` 为日常佣金，`ladder_cos_ratio` 为投放期佣金，`cos_ratio_type: 3` 为双佣金。

### 团长报名核心请求

`POST /ecom/captain/shop/activity/apply`

```json
{
  "cos_type": 1,
  "commission_rate": 10,
  "service_rate": 0,
  "ad_commission_rate": 10,
  "ad_service_rate": 0,
  "promotion_end_time": "2027-11-30",
  "exclusive_duration": 0,
  "use_binded_phone": true,
  "activity_id": "<活动码>",
  "product_promotion_id": "<活动商品推广ID>",
  "product_id": "<商品ID>",
  "exclusive_status": 1
}
```

---

## 6. 已验证结果

- 达人 UID `1670895965576413`（美好生活）真实识别并提交成功。
- 团长活动 `3901965` 的商品 `3837629100516835791` 真实报名成功，状态为待审核。
- 多商品、多 UID 和活动商品加载已实现；批量提交按单商品逐条调用已抓包接口。
- 最新源码通过 `node --check`，渲染层引用的 26 个 DOM 元素均存在。

真实提交有业务副作用，后续修改优先做静态检查和单商品验证。

---

## 7. 后续可优化项

- [ ] 登录态跨版本/长期使用观察。
- [ ] 活动商品列表分页（当前请求 `page_size=100`）。
- [ ] 提交失败后的断点续跑和结果导出。
- [ ] 查看、修改、删除已有达人策略（删除接口尚未抓包）。
- [ ] 团长活动状态刷新与已报名过滤。
- [ ] 用 electron-builder 构建正式安装包（当前交付为便携包）。

---

## 8. 工作目录

`C:/Users/Administrator/WorkBuddy/2026-12-02-13-35-09/`

仓库：`https://github.com/TAIZHOUPANDA/douyin-talent-leader-manager`
