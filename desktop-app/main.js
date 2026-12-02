'use strict';

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

// 沙箱/兼容性环境关闭 GPU 硬件加速，避免启动崩溃
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('no-sandbox');

const LOGIN_URL = 'https://fxg.jinritemai.com/login/common?from=buyin';
const GOODS_URL = 'https://fxg.jinritemai.com/ffa/g/list';
const BASE = 'https://fxg.jinritemai.com';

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
    title: '佣金大师 - 达人定向佣金',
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
  const loggedIn = !url.includes('/login/') && url.startsWith(BASE);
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
