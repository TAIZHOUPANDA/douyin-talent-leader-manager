'use strict';

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');
const { grabAllPages } = require('./goods');

function renderHtml(goods) {
  const cards = goods.map((g, i) => `
    <div class="card">
      <img src="${g.image}" alt="${g.title}" onerror="this.style.display='none'">
      <div class="info">
        <div class="name">${i + 1}. ${g.title}</div>
        <div class="id">商品ID：${g.id}</div>
      </div>
    </div>`).join('\n');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>商品清单</title>
<style>
  body { font-family: -apple-system, "Microsoft YaHei", sans-serif; margin: 24px; background:#f7f8fa; }
  h1 { font-size: 20px; }
  .list { display: grid; gap: 12px; }
  .card { display:flex; align-items:center; gap:16px; background:#fff; padding:12px; border-radius:8px; border:1px solid #e5e6eb; }
  .card img { width:80px; height:80px; object-fit:cover; border-radius:6px; }
  .name { font-size:14px; margin-bottom:6px; }
  .id { font-size:13px; color:#666; font-family:monospace; }
</style>
</head>
<body>
<h1>商品清单（共 ${goods.length} 件）</h1>
<div class="list">
${cards}
</div>
</body>
</html>`;
}

async function main() {
  const root = path.resolve(__dirname, '..');
  const outDir = path.join(root, 'goods-output');
  fs.mkdirSync(outDir, { recursive: true });

  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const context = browser.contexts()[0];
  let page = context.pages().find((p) => p.url().includes('/ffa/g/list'));
  if (!page) {
    page = await context.newPage();
    await page.goto('https://fxg.jinritemai.com/ffa/g/list', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3000);
  }

  console.log('抓取商品列表...');
  const goods = await grabAllPages(page);

  fs.writeFileSync(path.join(outDir, 'goods.json'), JSON.stringify(goods, null, 2), 'utf8');
  fs.writeFileSync(path.join(outDir, 'goods.html'), renderHtml(goods), 'utf8');

  console.log(`\n完成：${goods.length} 件商品`);
  goods.forEach((g, i) => console.log(`  ${i + 1}. ${g.id}  ${g.title.slice(0, 40)}`));
  console.log(`\n输出：${outDir}`);

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
