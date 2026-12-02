// Kiểm thủ công giao diện bằng Playwright. Chạy: taki-converter gui --no-window --port 8765, rồi: node tests/e2e/ui_smoke.js <thư mục chứa demo/>
const { chromium } = require('playwright');
(async () => {
  const S = process.argv[2];
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('http://127.0.0.1:8765/');
  await p.waitForTimeout(1200);
  await p.click('.modal button.primary');
  await p.keyboard.press('Control+o');
  await p.waitForTimeout(600);
  await p.fill('#fs-path', S + '/demo');
  await p.click('#fs-go'); await p.waitForTimeout(600);
  // pick specific files
  for (const n of ['Báo cáo khóa học.docx','Danh sách học viên.xlsx','Bài giảng.pptx','Tệp hỏng.docx','Tài liệu khóa (mk taki123).pdf']) {
    await p.click(`#fs-list [data-p$="${n}"]`);
  }
  await p.click('.modal button.primary'); await p.waitForTimeout(3000);
  await p.selectOption('[data-op="0:0"]', 'auto.to_pdf'); await p.waitForTimeout(300);
  await p.selectOption('#o-mode', 'folder'); 
  await p.fill('#o-dir', S + '/ui-out'); await p.dispatchEvent('#o-dir', 'change');
  await p.click('#btn-run'); await p.waitForTimeout(15000);
  await p.screenshot({ path: S + '/ui-job.png', fullPage: false });
  // enter password for locked
  const pwb = await p.$('[data-jpw]');
  if (pwb) { await pwb.click(); await p.fill('#pb', 'taki123'); await p.click('.modal button.primary'); await p.waitForTimeout(6000); }
  await p.screenshot({ path: S + '/ui-job2.png' });
  // OCR flow
  await p.goto('http://127.0.0.1:8765/#/workspace'); await p.waitForTimeout(800);
  await p.keyboard.press('Control+o'); await p.waitForTimeout(600);
  await p.fill('#fs-path', S + '/demo'); await p.click('#fs-go'); await p.waitForTimeout(600);
  await p.click('#fs-list [data-p$="Biên bản scan.pdf"]'); await p.click('#fs-list [data-p$="Bảng điểm.pdf"]');
  await p.click('.modal button.primary'); await p.waitForTimeout(2500);
  await p.goto('http://127.0.0.1:8765/#/ocr'); await p.waitForTimeout(1200);
  await p.selectOption('#ocr-file', { label: 'Biên bản scan.pdf' }); await p.waitForTimeout(1500);
  await p.click('#ocr-run'); await p.waitForTimeout(9000);
  await p.screenshot({ path: S + '/ui-ocr-review.png' });
  // click a line
  const line = await p.$('#ocr-text .ocr-line input');
  if (line) { await line.click(); await line.fill('CÔNG TY TNHH MẪU TAKI ĐÃ SỬA'); await line.press('Tab'); await p.waitForTimeout(800); }
  await p.screenshot({ path: S + '/ui-ocr-edit.png' });
  // tables
  await p.goto('http://127.0.0.1:8765/#/tables'); await p.waitForTimeout(1200);
  await p.selectOption('#t-file', { label: 'Bảng điểm.pdf' }); await p.waitForTimeout(800);
  await p.click('#t-detect'); await p.waitForTimeout(2500);
  await p.screenshot({ path: S + '/ui-tables.png' });
  await p.setViewportSize({ width: 900, height: 800 });
  await p.goto('http://127.0.0.1:8765/#/workspace'); await p.waitForTimeout(1500);
  await p.screenshot({ path: S + '/ui-narrow.png' });
  console.log('ERRORS', JSON.stringify(errs, null, 1));
  await b.close();
})();
