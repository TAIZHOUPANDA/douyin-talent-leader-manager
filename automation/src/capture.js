'use strict';

const fs = require('fs');
const path = require('path');

// 敏感字段脱敏
const SENSITIVE_HEADERS = new Set(['cookie', 'authority', 'x-csrftoken', 'x-secret', 'authorization']);

function safeHeaders(headers) {
  const out = {};
  for (const [key, value] of Object.entries(headers || {})) {
    if (SENSITIVE_HEADERS.has(key.toLowerCase())) {
      out[key] = '<已隐藏>';
    } else {
      out[key] = value;
    }
  }
  return out;
}

class Capture {
  constructor(outDir) {
    this.outDir = outDir;
    this.records = [];
    this.pending = [];
  }

  attach(page) {
    page.on('request', (request) => {
      if (request.method() !== 'POST') return;
      const record = {
        method: request.method(),
        url: request.url(),
        resourceType: request.resourceType(),
        headers: safeHeaders(request.headers()),
        postData: request.postData() || '',
        responseStatus: null,
        responseBody: null,
        timestamp: new Date().toISOString()
      };
      this.records.push(record);
      this.pending.push(
        (async () => {
          try {
            const response = await request.response();
            if (response) {
              record.responseStatus = response.status();
              const body = await response.text();
              record.responseBody = body.length > 20000 ? body.slice(0, 20000) + '…(截断)' : body;
            }
          } catch (err) {
            record.responseBody = `[读取失败] ${err.message}`;
          }
        })()
      );
    });
  }

  async save() {
    await Promise.all(this.pending);
    fs.mkdirSync(this.outDir, { recursive: true });
    const file = path.join(this.outDir, 'post-capture.json');
    fs.writeFileSync(file, JSON.stringify(this.records, null, 2), 'utf8');

    // 生成简明摘要
    let summary = `共捕获 ${this.records.length} 个 POST 请求\n\n`;
    this.records.forEach((r, i) => {
      summary += `[${i + 1}] ${r.responseStatus} ${r.url}\n`;
      if (r.postData) summary += `  请求体: ${r.postData.slice(0, 300)}\n`;
      if (r.responseBody) summary += `  返回: ${r.responseBody.slice(0, 300)}\n`;
      summary += '\n';
    });
    const summaryFile = path.join(this.outDir, 'post-summary.txt');
    fs.writeFileSync(summaryFile, summary, 'utf8');

    console.log(`\n[抓包] ${this.records.length} 个 POST 请求 -> ${file}`);
    console.log(`[摘要] ${summaryFile}`);
    return this.records;
  }
}

module.exports = { Capture };
