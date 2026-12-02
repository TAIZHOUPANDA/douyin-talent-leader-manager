'use strict';

const fs = require('fs');
const path = require('path');

function interactiveElements(page) {
  return page.evaluate(() => {
    const nodes = Array.from(document.querySelectorAll('button, input, a, [role="button"], [contenteditable="true"]'));
    return nodes
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      })
      .map((el, i) => ({
        index: i,
        tag: el.tagName.toLowerCase(),
        text: (el.innerText || '').trim().slice(0, 80),
        placeholder: el.getAttribute('placeholder') || '',
        ariaLabel: el.getAttribute('aria-label') || '',
        type: el.getAttribute('type') || '',
        className: (el.className || '').toString().slice(0, 120),
        href: el.getAttribute('href') || ''
      }));
  });
}

async function probe(page, outDir, label) {
  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, `probe-${label}.json`);
  const data = {
    url: page.url(),
    title: await page.title(),
    capturedAt: new Date().toISOString(),
    elements: await interactiveElements(page)
  };
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
  await page.screenshot({ path: path.join(outDir, `probe-${label}.png`), fullPage: true });
  console.log(`[probe] ${data.url}`);
  console.log(`[probe] ${data.elements.length} interactive elements -> ${file}`);
  return data;
}

module.exports = { probe, interactiveElements };
