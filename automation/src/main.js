'use strict';

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');
const { Flow } = require('./flow');
const { probe } = require('./probe');
const { Capture } = require('./capture');

function parseArgs(argv) {
  const args = { submit: false, probe: false, config: 'config.json' };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--submit') args.submit = true;
    if (argv[i] === '--probe') args.probe = true;
    if (argv[i] === '--config') args.config = argv[i + 1];
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const root = path.resolve(__dirname, '..');
  const configPath = path.resolve(root, args.config);

  if (!fs.existsSync(configPath)) {
    console.error(`缺少配置文件 ${configPath}`);
    console.error('请先复制 config.example.json 为 config.json 并填写参数');
    process.exit(1);
  }
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));

  const runId = new Date().toISOString().replace(/[:.]/g, '-');
  const outDir = path.join(root, 'runs', runId);
  fs.mkdirSync(outDir, { recursive: true });

  console.log(`[连接] ${config.cdpUrl}`);
  let browser;
  try {
    browser = await chromium.connectOverCDP(config.cdpUrl);
  } catch (err) {
    console.error('[错误] 无法连接到浏览器调试端口。');
    console.error('请先用远程调试模式启动 Chrome/Edge，参见 README.md');
    process.exit(1);
  }

  const contexts = browser.contexts();
  const context = contexts[0] || (await browser.newContext());
  let page = context.pages().find((p) => p.url().includes('jinritemai.com'));
  if (!page) page = await context.newPage();

  const capture = new Capture(outDir);
  capture.attach(page);

  try {
    if (args.probe) {
      await probe(page, outDir, 'manual');
      console.log('[提示] 探测完成，请把输出的 JSON 与截图回传用于校准 selector');
    } else {
      const flow = new Flow(page, config, { submit: args.submit, outDir });
      await flow.run();
    }
  } catch (err) {
    console.error(`\n[中止] ${err.message}`);
    process.exitCode = 1;
  } finally {
    await capture.save();
    await browser.close();
    console.log(`\n[留痕] ${outDir}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
