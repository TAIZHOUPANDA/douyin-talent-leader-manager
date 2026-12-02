'use strict';

const fs = require('fs');
const path = require('path');
const { CANDIDATES, byCandidates } = require('./locators');
const { probe } = require('./probe');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class Flow {
  constructor(page, config, context) {
    this.page = page;
    this.config = config;
    this.context = context;
    this.index = 0;
  }

  async shot(name) {
    const file = path.join(this.context.outDir, `${String(this.index).padStart(2, '0')}-${name}.png`);
    await this.page.screenshot({ path: file, fullPage: true });
    console.log(`  [截图] ${file}`);
  }

  async step(name, fn) {
    this.index += 1;
    console.log(`\n[步骤 ${this.index}] ${name}`);
    try {
      const result = await fn();
      await sleep(this.config.slowMo || 100);
      return result;
    } catch (err) {
      console.error(`  [失败] ${err.message}`);
      await probe(this.page, this.context.outDir, `error-${this.index}`);
      throw err;
    }
  }

  async click(key) {
    const target = await byCandidates(this.page, CANDIDATES[key]);
    console.log(`  [点击] ${target.via}`);
    await target.locator.click();
  }

  async fill(key, value) {
    const target = await byCandidates(this.page, CANDIDATES[key]);
    console.log(`  [填写] ${target.via} = ${value}`);
    await target.locator.fill(String(value));
  }

  async run() {
    const { page, config } = this;

    await this.step('打开精选联盟后台', async () => {
      if (!page.url().startsWith(config.baseUrl)) {
        await page.goto(config.baseUrl, { waitUntil: 'domcontentloaded' });
      }
      await this.shot('landing');
    });

    await this.step('检查登录态', async () => {
      if (page.url().includes('/login/')) {
        console.log('  [提示] 当前未登录。请在打开的浏览器窗口中完成登录，脚本将等待…');
        await page.waitForURL((url) => !url.pathname.includes('/login/'), { timeout: 300000 });
        console.log('  [提示] 检测到登录完成');
      } else {
        console.log('  [提示] 已处于登录态');
      }
      await this.shot('logged-in');
    });

    await this.step('关闭弹窗', async () => {
      const btn = page.getByText('知道了', { exact: false }).first();
      if (await btn.count() > 0 && await btn.isVisible()) {
        await btn.click();
        console.log('  [提示] 已关闭弹窗');
      } else {
        console.log('  [提示] 无弹窗需要关闭');
      }
    });

    await this.step('进入商品推广模块', async () => {
      // 等待页面渲染完成
      try {
        await page.getByRole('button', { name: '新增推广策略' }).waitFor({ timeout: 5000 });
        console.log('  [提示] 已在联盟推广模块内');
      } catch (err) {
        console.log('  [提示] 点击联盟推广入口');
        await this.click('allianceEntry');
        await page.getByRole('button', { name: '新增推广策略' }).waitFor({ timeout: 10000 });
      }
      await this.shot('promotion-module');
    });

    await this.step('点击新增推广策略', async () => {
      await this.click('newStrategy');
      // 等待商品搜索框渲染
      await page.locator('.aurora-input-tag-input').first().waitFor({ timeout: 10000 });
      await this.shot('new-strategy');
    });

    await this.step('搜索并选择商品', async () => {
      await this.fill('productSearchInput', config.productId);
      await this.click('searchButton');
      await sleep(1200);
      const rows = page.locator('tbody tr');
      const empty = (await page.locator('body').innerText()).includes('暂无搜索结果');
      if (empty || rows.count() <= 1) {
        console.log('  [提示] 该商品 ID 未搜到，清空搜索条件改用列表商品');
        await this.click('searchButton');
        const reset = page.getByRole('button', { name: '重置' }).first();
        if (await reset.count() > 0) await reset.click();
        await sleep(800);
      }
      await this.shot('product-search-result');
    });

    await this.step('勾选商品并确认推广', async () => {
      const rows = page.locator('tbody tr');
      if (await rows.count() > 1) {
        const checkbox = rows.nth(1).locator('input[type="checkbox"]');
        if (await checkbox.count() > 0) {
          const wrapper = checkbox.first().locator('xpath=..');
          const cls = await wrapper.getAttribute('class') || '';
          if (!cls.includes('aurora-checkbox-checked')) await wrapper.click();
          console.log('  [提示] 已勾选第一个商品');
        }
      } else {
        console.log('  [警告] 未定位到商品表格，请在 dry-run 后按 probe 输出校准');
      }
      await this.click('confirmProduct');
      await this.shot('product-confirmed');
    });

    await this.step('切换到指定达人佣金', async () => {
      await this.click('tabSpecifiedTalent');
      await this.shot('specified-talent-tab');
    });

    await this.step('添加达人并识别', async () => {
      console.log(`  [达人] 共 ${config.talentUids.length} 个 UID`);
      // 弹窗支持一次粘贴多个 UID（英文逗号分隔，最多 200 个）
      const uidText = config.talentUids.join(',');
      await this.click('addTalent');
      await this.fill('talentUidInput', uidText);
      await sleep(300);
      await this.click('startRecognize');
      await sleep(2500);
      await this.shot('talent-recognized');

      const body = await page.locator('body').innerText();
      const match = body.match(/可添加\s*(\d+)/);
      const addable = match ? Number(match[1]) : 0;
      console.log(`  [识别] 可添加 ${addable} 个达人`);
      if (addable === 0) {
        console.log('  [警告] 没有可添加的达人，停止后续操作');
        throw new Error('达人识别结果为空，请检查 UID 是否有效');
      }
      await this.click('confirmAddTalent');
      await sleep(800);
      await this.shot('talent-added');
    });

    await this.step('填写日常佣金与投放期佣金', async () => {
      const daily = (await byCandidates(page, CANDIDATES.dailyCommission)).locator;
      await daily.fill(String(config.dailyCommission));
      console.log(`  [填写] 日常佣金 = ${config.dailyCommission}`);

      const campaign = (await byCandidates(page, CANDIDATES.campaignCommission)).locator;
      await campaign.fill(String(config.campaignCommission));
      console.log(`  [填写] 投放期佣金 = ${config.campaignCommission}`);
      await this.shot('commission-filled');
    });

    await this.step('提交策略', async () => {
      if (!this.context.submit) {
        console.log('  [dry-run] 已到达提交前，未点击提交。确认无误后加 --submit 重跑。');
        await this.shot('dry-run-before-submit');
        return;
      }
      await this.click('submit');
      await sleep(1500);
      await this.shot('submitted');
      console.log('  [完成] 已提交');
    });

    console.log('\n[结束] 全流程执行完毕');
  }
}

module.exports = { Flow, sleep };
