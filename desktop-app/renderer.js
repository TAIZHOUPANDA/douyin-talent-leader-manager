'use strict';

const $ = (id) => document.getElementById(id);
const api = window.api;

let goods = [];
let leaderGoods = [];
let directSelected = new Set();
let leaderSelected = new Set();
let preset = {};           // 统一预设参数（本地保存）
let recognized = false;
let saveTimer = null;
let currentMode = 'direct';
let loadedLeaderCode = '';

function log(message) {
  const el = $('logContent');
  el.innerHTML += message.replace(/</g, '&lt;') + '<br>';
  el.scrollTop = el.scrollHeight;
}
api.onLog(log);

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function parseUids(value) {
  return value.split(/[,\n，;；\s]+/).map(s => s.trim()).filter(Boolean);
}

function validUids(uids) {
  return uids.length > 0 && uids.every(uid => /^\d{5,25}$/.test(uid)) && new Set(uids).size === uids.length;
}

// ============ 预设参数读写 ============
// UID 和活动码是本次任务数据，不进入持久化预设。
const PRESET_FIELDS = ['daily','campaign','serviceRate','adServiceRate','endDate','protectMonths'];

function collectPreset() {
  const p = {};
  PRESET_FIELDS.forEach(f => { if ($(f)) p[f] = $(f).value; });
  return p;
}

function applyPreset(p) {
  PRESET_FIELDS.forEach(f => { if ($(f) && p[f] != null) $(f).value = p[f]; });
  // 默认结束日期：一年后
  if (!$('endDate').value) {
    const d = new Date(); d.setFullYear(d.getFullYear() + 1);
    $('endDate').value = d.toISOString().slice(0,10);
  }
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    preset = collectPreset();
    await api.savePreset(preset);
    flashSaved();
  }, 400);
}

function flashSaved() {
  const el = $('saveStatus');
  el.textContent = '✓ 已保存';
  el.classList.add('saved');
  setTimeout(() => { el.textContent = '参数自动保存在本机'; el.classList.remove('saved'); }, 1500);
}

// ============ 商品列表 ============
function renderCards(list, container, selectedSet) {
  if (!list.length) { container.innerHTML = '<div class="empty">暂无商品</div>'; return; }
  container.innerHTML = '';
  list.forEach((g) => {
    const id = String(g.id);
    const item = document.createElement('div');
    item.className = 'goods-item' + (selectedSet.has(id) ? ' selected' : '');
    item.innerHTML = `
      <input type="checkbox" ${selectedSet.has(id) ? 'checked' : ''}>
      <img src="${esc(g.image)}" alt="">
      <div class="goods-info">
        <div class="goods-title">${esc(g.title)}</div>
        <div class="goods-id">ID：${esc(id)}${g.promotionId ? ' · 推广ID：'+esc(g.promotionId) : ''}</div>
      </div>`;
    const cb = item.querySelector('input');
    cb.addEventListener('change', (e) => {
      e.stopPropagation();
      if (e.target.checked) selectedSet.add(id); else selectedSet.delete(id);
      item.classList.toggle('selected', e.target.checked);
      if (container === $('goodsList')) {
        recognized = false;
        $('recognizeResult').textContent = '';
        $('recognizeResult').className = 'result';
      }
      updateSummary();
    });
    item.addEventListener('click', () => { cb.checked = !cb.checked; cb.dispatchEvent(new Event('change')); });
    container.appendChild(item);
  });
}

function updateSummary() {
  const n = currentMode === 'direct' ? directSelected.size : leaderSelected.size;
  $('summary').textContent = `当前标签已选 ${n} 件商品`;
}

// ============ 初始化 ============
async function init() {
  preset = await api.loadPreset();
  applyPreset(preset);
  updateStatus(false);
  updateSummary();
}

function updateStatus(loggedIn) {
  $('statusDot').classList.toggle('on', loggedIn);
  $('statusText').textContent = loggedIn ? '已登录' : '未登录';
}

// 标签切换
document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.mode-pane').forEach(p => p.classList.remove('active'));
    tab.classList.add('active');
    $('pane-' + tab.dataset.mode).classList.add('active');
    currentMode = tab.dataset.mode;
    updateSummary();
  });
});

// 预设字段自动保存
PRESET_FIELDS.forEach(f => {
  const el = $(f);
  if (el) el.addEventListener('input', scheduleSave);
});

// ============ 登录 ============
$('btnLogin').addEventListener('click', async () => {
  await api.login();
  log('请在弹出的窗口中登录，登录完成后回来点「刷新状态」');
});
$('btnRefreshLogin').addEventListener('click', async () => {
  const ok = await api.checkLogin();
  updateStatus(ok);
  if (ok) await api.hideLogin();
});

// ============ 店铺商品 ============
$('btnGrabGoods').addEventListener('click', async () => {
  const loggedIn = await api.checkLogin();
  if (!loggedIn) { log('请先登录抖店'); return; }
  $('btnGrabGoods').disabled = true;
  const result = await api.grabGoods();
  $('btnGrabGoods').disabled = false;
  if (result.ok) {
    goods = result.goods.map(g => ({ id: String(g.id), title: g.title, image: g.image }));
    directSelected.clear();
    renderCards(goods, $('goodsList'), directSelected);
    updateSummary();
    log('商品加载完成，共 ' + goods.length + ' 件');
  } else {
    log('加载失败：' + result.error);
  }
});

// ============ 识别达人 ============
$('btnRecognize').addEventListener('click', async () => {
  const uids = parseUids($('talentUids').value);
  if (!validUids(uids)) { $('recognizeResult').className='result err'; $('recognizeResult').textContent='请填写纯数字达人 UID（5-25 位，多个用逗号或换行隔开，勿重复）'; return; }
  if (!directSelected.size) { $('recognizeResult').className='result err'; $('recognizeResult').textContent='请先在「店铺商品」标签勾选商品'; return; }
  const productIds = Array.from(directSelected);
  $('btnRecognize').disabled = true;
  let allOk = true; const messages = [];
  for (const productId of productIds) {
    for (const uid of uids) {
      const r = await api.recognize(uid, productId);
      if (r.ok && r.success) messages.push('商品 ' + productId + ' · ' + uid + ' ✓');
      else { allOk = false; messages.push('商品 ' + productId + ' · ' + uid + ' ✗ ' + (r.errors || r.error || '')); }
    }
  }
  $('btnRecognize').disabled = false;
  recognized = allOk;
  $('recognizeResult').className = 'result ' + (allOk ? 'ok' : 'err');
  $('recognizeResult').innerHTML = messages.join('<br>');
});
$('talentUids').addEventListener('input', () => { recognized = false; });

// ============ 导入导出 ============
$('btnExport').addEventListener('click', async () => {
  const r = await api.exportPreset(collectPreset());
  if (r.ok) log('预设已导出');
});
$('btnImport').addEventListener('click', async () => {
  const r = await api.importPreset();
  if (r.ok) { applyPreset(r.config); scheduleSave(); log('预设已导入'); }
});

// ============ 团长活动 ============
$('leaderCode').addEventListener('input', () => {
  if ($('leaderCode').value.trim() !== loadedLeaderCode) {
    loadedLeaderCode = '';
    leaderGoods = [];
    leaderSelected.clear();
    $('leaderInfo').textContent = '活动码已变化，请重新加载活动';
    renderCards([], $('leaderGoodsList'), leaderSelected);
    updateSummary();
  }
});

$('btnLeaderFetch').addEventListener('click', async () => {
  const code = $('leaderCode').value.trim();
  if (!/^\d{1,25}$/.test(code)) { log('请输入纯数字活动码'); return; }
  $('btnLeaderFetch').disabled = true;
  const r = await api.leaderFetch(code);
  $('btnLeaderFetch').disabled = false;
  if (!r.ok) { log('加载失败：' + r.error); return; }
  leaderGoods = r.goods.map(g => ({
    id: String(g.product_id),
    promotionId: String(g.product_promotion_id || ''),
    title: g.product_name,
    image: g.product_img
  }));
  loadedLeaderCode = code;
  leaderSelected.clear();
  renderCards(leaderGoods, $('leaderGoodsList'), leaderSelected);
  const d = r.detail && r.detail.data;
  $('leaderInfo').innerHTML = d
    ? `<b>${esc(d.activity_name || d.name || '团长活动')}</b> · 共 ${leaderGoods.length} 件商品`
    : `共 ${leaderGoods.length} 件商品`;
  updateSummary();
  log('团长活动加载完成，商品 ' + leaderGoods.length + ' 件');
});

// ============ 提交：达人定向佣金 ============
$('btnDirectSubmit').addEventListener('click', async () => {
  const ids = Array.from(directSelected);
  if (!ids.length) { log('请先在「店铺商品」标签勾选商品'); return; }
  const uids = parseUids($('talentUids').value);
  if (!validUids(uids)) { log('请填写有效的纯数字达人 UID'); return; }
  if (!recognized) { log('请先点「识别达人」确认有效'); return; }
  if (!confirm(`确认为 ${ids.length} 件商品设置 ${uids.length} 位达人的定向佣金？提交后真实生效。`)) return;

  const daily = Number($('daily').value);
  const campaign = Number($('campaign').value);
  $('btnDirectSubmit').disabled = true;
  let succ = 0, fail = 0;
  for (const id of ids) {
    const r = await api.submit({ productId: id, talents: uids, daily, campaign });
    if (r.ok) { succ++; log('商品 ' + id + ' 定向佣金提交成功'); }
    else { fail++; log('商品 ' + id + ' 失败：' + r.error); }
  }
  $('btnDirectSubmit').disabled = false;
  alert(`达人定向佣金提交完成：成功 ${succ} 件，失败 ${fail} 件`);
});

// ============ 提交：团长报名 ============
$('btnLeaderSubmit').addEventListener('click', async () => {
  const ids = Array.from(leaderSelected);
  if (!ids.length) { log('请先在「团长活动商品」标签勾选商品'); return; }
  const code = $('leaderCode').value.trim();
  if (!/^\d{1,25}$/.test(code)) { log('请输入纯数字活动码'); return; }
  if (code !== loadedLeaderCode) { log('活动码已变化，请先重新加载活动商品'); return; }
  if (!confirm(`确认报名 ${ids.length} 件商品到活动 ${code}？报名真实生效。`)) return;

  const daily = Number($('daily').value);
  const campaign = Number($('campaign').value);
  const serviceRate = Number($('serviceRate').value || 0);
  const adServiceRate = Number($('adServiceRate').value || 0);
  const endDate = $('endDate').value;
  const protectMonths = Number($('protectMonths').value || 0);

  $('btnLeaderSubmit').disabled = true;
  let succ = 0, fail = 0;
  for (const id of ids) {
    const g = leaderGoods.find(x => x.id === id);
    const r = await api.leaderApply({
      activityCode: code, productId: id,
      productPromotionId: g ? g.promotionId : '',
      daily, campaign, serviceRate, adServiceRate, endDate, protectMonths
    });
    if (r.ok) { succ++; log('商品 ' + id + ' 报名成功'); }
    else { fail++; log('商品 ' + id + ' 报名失败：' + r.error); }
  }
  $('btnLeaderSubmit').disabled = false;
  alert(`团长报名完成：成功 ${succ} 件，失败 ${fail} 件`);
});

init();
