'use strict';

// 已在真实页面校准（2026-12-02）
const CANDIDATES = {
  allianceEntry: ['联盟推广', '精选联盟', '进入精选联盟'],
  closeDialog: ['知道了', '我知道了', '关闭提示'],
  newStrategy: ['新增推广策略', '新建推广策略', '添加推广策略'],
  tabUnpromoted: ['未推广商品'],
  tabPromoted: ['已推广商品'],
  productSearchInput: ['.aurora-input-tag-input'],
  searchButton: ['查询'],
  confirmProduct: ['确认推广'],
  tabSpecifiedTalent: ['指定达人佣金'],
  addTalent: ['添加达人'],
  talentUidInput: ['.aurora-input-tag-input'],
  startRecognize: ['开始识别', '重新识别'],
  confirmAddTalent: ['确定添加', '确认添加'],
  dailyCommission: ['cos_ratio'],
  campaignCommission: ['ladder_cos_ratio'],
  submit: ['提交']
};

async function byCandidates(page, candidates, options = {}) {
  const { exact = false } = options;
  const tried = [];

  // 优先按 class / id 选择器匹配
  for (const text of candidates) {
    tried.push(text);
    if (text.startsWith('.')) {
      const loc = page.locator(text).first();
      if (await loc.count() > 0) return { locator: loc, via: `CSS ${text}` };
    } else if (['cos_ratio', 'ladder_cos_ratio'].includes(text)) {
      const loc = page.locator(`#${text}`).first();
      if (await loc.count() > 0) return { locator: loc, via: `#${text}` };
    }
  }
  // role=button 文案
  for (const text of candidates) {
    const roleButton = page.getByRole('button', { name: text, exact });
    if (await roleButton.count() > 0) return { locator: roleButton.first(), via: `role=button "${text}"` };
  }
  // 可见文案
  for (const text of candidates) {
    const textLocator = page.getByText(text, { exact });
    if (await textLocator.count() > 0) return { locator: textLocator.first(), via: `text "${text}"` };
  }
  // placeholder
  for (const text of candidates) {
    const placeholder = page.locator(`[placeholder*="${text}"]`).first();
    if (await placeholder.count() > 0) return { locator: placeholder, via: `placeholder "${text}"` };
  }

  const err = new Error(`未找到元素，候选: ${tried.join(' | ')}`);
  err.tried = tried;
  throw err;
}

module.exports = { CANDIDATES, byCandidates };
