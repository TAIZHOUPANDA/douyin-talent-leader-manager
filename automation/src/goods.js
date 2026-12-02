'use strict';

// 从商品管理列表抓取：主图 + 标题 + 商品ID
async function grabGoods(page) {
  return page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('tbody tr'))
      .filter((tr) => !tr.classList.contains('ecom-g-table-measure-row'));

    return rows.map((tr) => {
      const titleEl = tr.querySelector('[class*="style_goodsName"]')
        || tr.querySelector('[class*="style_productNameNew"]');
      const idEl = tr.querySelector('[class*="style_productId"]');
      const imgEl = tr.querySelector('img[src*="ecombdimg"]') || tr.querySelector('img');

      let src = imgEl ? imgEl.getAttribute('src') || '' : '';
      if (src.startsWith('//')) src = 'https:' + src;

      const idText = idEl ? idEl.textContent : '';
      const idMatch = idText.match(/(\d{15,25})/);

      return {
        id: idMatch ? idMatch[1] : '',
        title: titleEl ? titleEl.textContent.trim() : '',
        image: src
      };
    }).filter((g) => g.id && g.title);
  });
}

async function grabAllPages(page, maxPages = 20) {
  const all = [];
  const seen = new Set();

  for (let i = 0; i < maxPages; i += 1) {
    const goods = await grabGoods(page);
    let added = 0;
    for (const g of goods) {
      if (!seen.has(g.id)) {
        seen.add(g.id);
        all.push(g);
        added += 1;
      }
    }
    console.log(`  第 ${i + 1} 页: ${goods.length} 件，新增 ${added} 件`);

    // 找下一页按钮
    const next = page.getByRole('button', { name: '下一页' }).first();
    if (await next.count() === 0) break;
    const disabled = await next.isDisabled().catch(() => false);
    if (disabled) break;
    await next.click();
    await page.waitForTimeout(1500);
  }
  return all;
}

module.exports = { grabGoods, grabAllPages };
