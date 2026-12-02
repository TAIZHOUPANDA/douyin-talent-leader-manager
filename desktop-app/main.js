'use strict';

const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

// 商品参数配置文件（放在程序目录下，跟着便携版走）
const CONFIG_FILE = path.join(__dirname, 'goods-config.json');

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    }
  } catch (err) {
    log('读取配置失败：' + err.message);
  }
  return {};
}

function saveConfig(data) {
  try {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch (err) {
    log('保存配置失败：' + err.message);
    return false;
  }
}

// 沙箱/兼容性环境关闭 GPU 硬件加速，避免启动崩溃
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('no-sandbox');

const LOGIN_URL = 'https://fxg.jinritemai.com/login/common?from=buyin';
const GOODS_URL = 'https://fxg.jinritemai.com/ffa/g/list';
const BASE = 'https://fxg.jinritemai.com';
const BUYIN = 'https://buyin.jinritemai.com';
const PRESET_FIELDS = ['daily','campaign','serviceRate','adServiceRate','endDate','protectMonths'];

// 动态任务字段（达人 UID、活动码）永远不落盘。
function sanitizePreset(input) {
  const source = input && typeof input === 'object' ? input : {};
  const preset = {};
  PRESET_FIELDS.forEach((field) => {
    if (source[field] != null) preset[field] = source[field];
  });
  return preset;
}

let mainWindow = null;
let workWindow = null; // 隐藏的工作浏览器，保持登录态

function log(message) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('log', `[${new Date().toLocaleTimeString('zh-CN')}] ${message}`);
  }
  console.log(message);
}

function createWorkWindow() {
  if (workWindow && !workWindow.isDestroyed()) return workWindow;
  workWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });
  workWindow.loadURL(LOGIN_URL);
  return workWindow;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    title: '佣金大师 - 达人定向佣金与团长报名',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  createWorkWindow();
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// 显示登录窗口
ipcMain.handle('login', async () => {
  const win = createWorkWindow();
  win.show();
  win.focus();
  log('已打开登录窗口，请在窗口内登录抖店后台');
  return true;
});

// 隐藏登录窗口
ipcMain.handle('hide-login', async () => {
  if (workWindow && !workWindow.isDestroyed()) workWindow.hide();
  return true;
});

// 检查是否已登录
ipcMain.handle('check-login', async () => {
  if (!workWindow || workWindow.isDestroyed()) return false;
  const url = workWindow.webContents.getURL();
  const loggedIn = !url.includes('/login/') && (url.startsWith(BASE) || url.startsWith(BUYIN));
  log(loggedIn ? '已登录' : '未登录');
  return loggedIn;
});

// 抓取商品清单
ipcMain.handle('grab-goods', async () => {
  const win = createWorkWindow();
  log('正在打开商品管理页…');
  await win.webContents.loadURL(GOODS_URL);
  await new Promise((r) => setTimeout(r, 3000));

  const code = `(() => {
    const rows = Array.from(document.querySelectorAll('tbody tr'))
      .filter(tr => !tr.classList.contains('ecom-g-table-measure-row'));
    return rows.map(tr => {
      const titleEl = tr.querySelector('[class*="style_goodsName"]')
        || tr.querySelector('[class*="style_productNameNew"]');
      const idEl = tr.querySelector('[class*="style_productId"]');
      const imgEl = tr.querySelector('img[src*="ecombdimg"]') || tr.querySelector('img');
      let src = imgEl ? (imgEl.getAttribute('src') || '') : '';
      if (src.startsWith('//')) src = 'https:' + src;
      const idText = idEl ? idEl.textContent : '';
      const idMatch = idText.match(/(\\d{15,25})/);
      return {
        id: idMatch ? idMatch[1] : '',
        title: titleEl ? titleEl.textContent.trim() : '',
        image: src
      };
    }).filter(g => g.id && g.title);
  })()`;

  try {
    const goods = await win.webContents.executeJavaScript(code);
    log('抓到 ' + goods.length + ' 件商品');
    return { ok: true, goods };
  } catch (err) {
    log('抓取失败：' + err.message);
    return { ok: false, error: err.message };
  }
});

// 识别达人
ipcMain.handle('recognize', async (event, uid, productId) => {
  if (!/^\d{5,25}$/.test(String(uid)) || !/^\d{5,25}$/.test(String(productId))) {
    return { ok: false, error: '达人 UID 或商品 ID 格式不正确' };
  }
  const win = createWorkWindow();
  const code = `fetch('/doudian_pc/pc/api/strategy/check/user', {
    method:'POST',
    headers:{'content-type':'application/json'},
    body: JSON.stringify({
      add_users:[{app_id:1128,user_id:${JSON.stringify(uid)}}],
      product_ids:${JSON.stringify(productId)},
      is_check_swap:true
    })
  }).then(r => r.json())`;

  log('正在识别达人 ' + uid + '…');
  try {
    const result = await win.webContents.executeJavaScript(code);
    const errors = result.data && result.data.user_error_result
      ? Object.values(result.data.user_error_result).flat().map((e) => e.error_reason).join('；')
      : '';
    const success = result.data && result.data.user_success_result
      && Object.keys(result.data.user_success_result).length > 0;
    log(success ? '识别成功' : '识别失败：' + (errors || '未知原因'));
    return { ok: true, success, errors, raw: result };
  } catch (err) {
    log('识别请求失败：' + err.message);
    return { ok: false, error: err.message };
  }
});

// 提交策略
ipcMain.handle('submit', async (event, payload) => {
  const uids = payload && Array.isArray(payload.talents) ? payload.talents.map(String) : [];
  if (!/^\d{5,25}$/.test(String(payload && payload.productId))
    || !uids.length || !uids.every(uid => /^\d{5,25}$/.test(uid))
    || !Number.isFinite(payload.daily) || !Number.isFinite(payload.campaign)) {
    return { ok: false, error: '提交参数格式不正确，请检查商品、达人和佣金' };
  }
  const win = createWorkWindow();
  const body = {
    is_check_swap: true,
    product_ids: payload.productId,
    all_kol_strategy: {},
    condition_circle_strategy: [],
    orient_kol_strategy: [{
      user_info: payload.talents.map((uid) => ({ user_id: uid, app_id: 1128, kol_source: 1 })),
      cos_ratio: [{
        cos_ratio: payload.daily,
        ladder_bar: null,
        ladder_cos_ratio: payload.campaign,
        cos_ratio_type: 3
      }],
      cos_ratio_info: [{
        cos_ratio: payload.daily,
        ladder_cos_ratio: payload.campaign,
        cos_ratio_type: 3
      }],
      end_time: '3000-01-01 00:00:00'
    }]
  };

  const code = `fetch('/doudian_pc/pc/api/strategy/create', {
    method:'POST',
    headers:{'content-type':'application/json'},
    body: ${JSON.stringify(JSON.stringify(body))}
  }).then(r => r.json())`;

  log('正在提交策略…');
  try {
    const result = await win.webContents.executeJavaScript(code);
    if (result.code === 0 && result.st === 0) {
      log('提交成功：' + (result.data && result.data.text || ''));
      return { ok: true, text: result.data && result.data.text || '提交成功', raw: result };
    }
    log('提交失败：' + (result.msg || JSON.stringify(result)));
    return { ok: false, error: result.msg || JSON.stringify(result), raw: result };
  } catch (err) {
    log('提交请求失败：' + err.message);
    return { ok: false, error: err.message };
  }
});

// ============ 预设参数（本地保存） ============

ipcMain.handle('load-preset', async () => {
  const cfg = loadConfig();
  log('已加载预设参数');
  return sanitizePreset(cfg.preset);
});

ipcMain.handle('save-preset', async (event, preset) => {
  const cfg = loadConfig();
  cfg.preset = sanitizePreset(preset);
  const ok = saveConfig(cfg);
  return { ok };
});

ipcMain.handle('export-preset', async (event, preset) => {
  const res = await dialog.showSaveDialog({
    title: '导出预设参数',
    defaultPath: '预设参数-佣金大师.json',
    filters: [{ name: 'JSON 文件', extensions: ['json'] }]
  });
  if (res.canceled || !res.filePath) return { ok: false };
  try {
    fs.writeFileSync(res.filePath, JSON.stringify(sanitizePreset(preset), null, 2), 'utf8');
    log('预设已导出：' + res.filePath);
    return { ok: true, path: res.filePath };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('import-preset', async () => {
  const res = await dialog.showOpenDialog({
    title: '导入预设参数',
    filters: [{ name: 'JSON 文件', extensions: ['json'] }],
    properties: ['openFile']
  });
  if (res.canceled || !res.filePaths.length) return { ok: false };
  try {
    const data = JSON.parse(fs.readFileSync(res.filePaths[0], 'utf8'));
    const preset = sanitizePreset(data.preset || data);
    const cfg = loadConfig(); cfg.preset = preset; saveConfig(cfg);
    log('预设已导入：' + res.filePaths[0]);
    return { ok: true, config: preset };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// ============ 团长报团 ============

// 在 buyin 页面上下文里确保登录
async function ensureBuyinWindow() {
  if (!workWindow || workWindow.isDestroyed()) {
    workWindow = new BrowserWindow({
      width: 1280, height: 800, show: false,
      webPreferences: { nodeIntegration: false, contextIsolation: true }
    });
  }
  const url = workWindow.webContents.getURL();
  if (!url.startsWith(BUYIN)) {
    await workWindow.webContents.loadURL(BUYIN + '/dashboard');
    await new Promise((r) => setTimeout(r, 2500));
  }
  return workWindow;
}

// 拉取团长活动详情 + 商品列表
ipcMain.handle('leader-fetch', async (event, activityCode) => {
  activityCode = String(activityCode || '').trim();
  if (!/^\d{1,25}$/.test(activityCode)) return { ok: false, error: '活动码必须为纯数字' };
  const safeCode = encodeURIComponent(activityCode);
  const win = await ensureBuyinWindow();
  try {
    // 活动详情
    const detail = await win.webContents.executeJavaScript(`
      fetch('/ecom/captain/institution/activity/detail?activity_id=${safeCode}', {credentials:'include'})
        .then(r => r.json())`);
    // 商品列表
    const list = await win.webContents.executeJavaScript(`
      fetch('/ecom/captain/shop/activity/product/list?page=1&page_size=100&apply_status=0&activity_id=${safeCode}&tab_status=0&due_days=0', {credentials:'include'})
        .then(r => r.json())`);
    log('团长活动加载：' + (detail.data && detail.data.activity_name || activityCode) + '，商品 ' + ((list.data && list.data.length) || 0) + ' 件');
    return { ok: true, detail, goods: list.data || [] };
  } catch (err) {
    log('团长活动加载失败：' + err.message);
    return { ok: false, error: err.message };
  }
});

// 团长报名提交
ipcMain.handle('leader-apply', async (event, p) => {
  if (!p || !/^\d{1,25}$/.test(String(p.activityCode))
    || !/^\d{5,25}$/.test(String(p.productId)) || !/^\d{5,25}$/.test(String(p.productPromotionId))
    || !Number.isFinite(p.daily) || !Number.isFinite(p.campaign)
    || !/^\d{4}-\d{2}-\d{2}$/.test(String(p.endDate))) {
    return { ok: false, error: '报名参数格式不正确，请检查活动码、商品和日期' };
  }
  const win = await ensureBuyinWindow();
  const body = {
    cos_type: 1,
    commission_rate: p.daily,
    service_rate: p.serviceRate || 0,
    promotion_end_time: p.endDate,
    exclusive_duration: p.protectMonths || 0,
    use_binded_phone: true,
    ad_commission_rate: p.campaign,
    ad_service_rate: p.adServiceRate || 0,
    activity_id: String(p.activityCode),
    product_promotion_id: String(p.productPromotionId),
    product_id: String(p.productId),
    exclusive_status: 1
  };
  const code = `fetch('/ecom/captain/shop/activity/apply', {
    method:'POST', headers:{'content-type':'application/json'},
    body: ${JSON.stringify(JSON.stringify(body))}
  }).then(r => r.json())`;
  log('正在报名团长活动（商品 ' + p.productId + '）…');
  try {
    const result = await win.webContents.executeJavaScript(code);
    if (result.code === 0 && result.st === 0) {
      log('报名成功');
      return { ok: true, raw: result };
    }
    log('报名失败：' + (result.msg || JSON.stringify(result)));
    return { ok: false, error: result.msg || JSON.stringify(result), raw: result };
  } catch (err) {
    log('报名请求失败：' + err.message);
    return { ok: false, error: err.message };
  }
});
