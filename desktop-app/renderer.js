'use strict';

const $ = (id) => document.getElementById(id);
const api = window.api;

let goods = [];
let selectedIds = new Set();
let recognized = false;

function log(message) {
  const el = $('logContent');
  el.innerHTML += message.replace(/</g, '&lt;') + '<br>';
  el.scrollTop = el.scrollHeight;
}

api.onLog(log);

function updateStatus(loggedIn) {
  $('statusDot').classList.toggle('on', loggedIn);
  $('statusText').textContent = loggedIn ? '已登录' : '未登录';
}

function updateSummary() {
  const uidCount = $('talentUids').value.split(/[,\n，]+/).map((s) => s.trim()).filter(Boolean).length;
  $('summary').textContent = `已选 ${selectedIds.size} 件商品 · ${uidCount} 个达人`;
}

function renderGoods() {
  const list = $('goodsList');
  if (goods.length === 0) {
    list.innerHTML = '<div class="empty">点击「刷新商品」加载您的商品</div>';
    return;
  }
  list.innerHTML = '';
  goods.forEach((g) => {
    const item = document.createElement('div');
    item.className = 'goods-item' + (selectedIds.has(g.id) ? ' selected' : '');
    item.innerHTML = `
      <input type="checkbox" ${selectedIds.has(g.id) ? 'checked' : ''}>
      <img src="${g.image}" alt="">
      <div class="goods-info">
        <div class="goods-title">${g.title}</div>
        <div class="goods-id">ID：${g.id}</div>
      </div>`;
    item.addEventListener('click', (e) => {
      if (e.target.tagName === 'INPUT') return;
      const cb = item.querySelector('input');
      cb.checked = !cb.checked;
      toggleGoods(g.id, cb.checked);
    });
    item.querySelector('input').addEventListener('change', (e) => {
      toggleGoods(g.id, e.target.checked);
    });
    list.appendChild(item);
  });
}

function toggleGoods(id, checked) {
  if (checked) selectedIds.add(id);
  else selectedIds.delete(id);
  const item = Array.from($('goodsList').children).find((el) => el.querySelector('.goods-id') && el.querySelector('.goods-id').textContent.includes(id));
  if (item) item.classList.toggle('selected', checked);
  updateSummary();
}

$('btnLogin').addEventListener('click', async () => {
  await api.login();
  log('请在弹出的窗口中登录，登录完成后回来点「刷新状态」');
});

$('btnRefreshLogin').addEventListener('click', async () => {
  const ok = await api.checkLogin();
  updateStatus(ok);
  if (ok) await api.hideLogin();
});

$('btnGrabGoods').addEventListener('click', async () => {
  const loggedIn = await api.checkLogin();
  if (!loggedIn) {
    log('请先登录抖店');
    return;
  }
  $('btnGrabGoods').disabled = true;
  const result = await api.grabGoods();
  $('btnGrabGoods').disabled = false;
  if (result.ok) {
    goods = result.goods;
    selectedIds.clear();
    renderGoods();
    updateSummary();
    log('商品加载完成');
  } else {
    log('加载失败：' + result.error);
  }
});

$('btnRecognize').addEventListener('click', async () => {
  const uids = $('talentUids').value.split(/[,\n，]+/).map((s) => s.trim()).filter(Boolean);
  if (uids.length === 0) {
    $('recognizeResult').className = 'result err';
    $('recognizeResult').textContent = '请先输入达人 UID';
    return;
  }
  if (selectedIds.size === 0) {
    $('recognizeResult').className = 'result err';
    $('recognizeResult').textContent = '请先勾选商品';
    return;
  }
  const productId = Array.from(selectedIds)[0];
  $('btnRecognize').disabled = true;
  let allOk = true;
  let messages = [];
  for (const uid of uids) {
    const result = await api.recognize(uid, productId);
    if (result.ok && result.success) {
      messages.push(uid + ' ✓');
    } else {
      allOk = false;
      messages.push(uid + ' ✗ ' + (result.errors || result.error || ''));
    }
  }
  $('btnRecognize').disabled = false;
  recognized = allOk;
  $('recognizeResult').className = 'result ' + (allOk ? 'ok' : 'err');
  $('recognizeResult').innerHTML = messages.join('<br>');
  updateSummary();
});

$('talentUids').addEventListener('input', () => {
  recognized = false;
  updateSummary();
});

$('btnSubmit').addEventListener('click', async () => {
  if (selectedIds.size === 0) {
    log('请先勾选商品');
    return;
  }
  const uids = $('talentUids').value.split(/[,\n，]+/).map((s) => s.trim()).filter(Boolean);
  if (uids.length === 0) {
    log('请先输入达人 UID');
    return;
  }
  if (!recognized) {
    log('请先点「识别达人」确认有效');
    return;
  }

  const payload = {
    productId: Array.from(selectedIds)[0],
    talents: uids,
    daily: Number($('dailyCommission').value),
    campaign: Number($('campaignCommission').value)
  };

  $('btnSubmit').disabled = true;
  const result = await api.submit(payload);
  $('btnSubmit').disabled = false;

  if (result.ok) {
    alert('提交成功！\n' + result.text);
  } else {
    alert('提交失败：' + result.error);
  }
});

updateStatus(false);
updateSummary();
