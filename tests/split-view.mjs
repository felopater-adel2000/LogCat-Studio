import assert from 'node:assert/strict';
import { _electron as electron } from '@playwright/test';

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const app = await electron.launch({
  ...(env.LOGCAT_STUDIO_EXE ? { executablePath: env.LOGCAT_STUDIO_EXE, args: [] } : { args: ['out/main/index.js'] }),
  env
});
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(5000);
  const divider = page.getByRole('separator', { name: 'Request list width' });
  const list = page.locator('.request-pane');
  const details = page.getByLabel('Request inspector');
  const tabs = details.getByRole('tab');
  const panel = details.getByRole('tabpanel');
  const checkTabRow = async () => {
    assert.deepEqual(await tabs.allTextContents(), ['Request Header', 'Request Body', 'Response Header', 'Response Body']);
    assert.ok(await details.getByRole('tablist').evaluate(row => {
      const buttons = [...row.children];
      return row.scrollWidth <= row.clientWidth && buttons.every(button =>
        button.offsetTop === buttons[0].offsetTop && button.scrollWidth <= button.clientWidth);
    }), 'All four tabs should fit on one row');
  };
  const width = async pane => (await pane.boundingBox()).width;
  const drag = async dx => {
    const { x, y, width, height } = await divider.boundingBox();
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x + width / 2 + dx, y + height / 2, { steps: 5 });
    await page.mouse.up();
  };

  await page.getByRole('button', { name: 'Explore demo capture' }).click();
  await page.getByRole('listbox', { name: 'Captured requests' }).getByRole('option', { name: /POST .*\/v1\/orders/ }).first().click();
  await panel.waitFor();
  await checkTabRow();
  await panel.getByText('ord_1042', { exact: false }).waitFor();
  await tabs.nth(0).click();
  await panel.getByText('Authorization', { exact: true }).waitFor();
  assert.equal(await panel.locator('pre').count(), 0);
  await tabs.nth(0).press('ArrowRight');
  await panel.getByText('prod_42', { exact: false }).waitFor();
  assert.doesNotMatch(await panel.innerText(), /ord_1042|Authorization/);
  await panel.getByRole('button', { name: 'Raw' }).click();
  assert.deepEqual(JSON.parse(await panel.locator('code').innerText()), { product_id: 'prod_42', quantity: 1 });
  await panel.getByRole('button', { name: 'Pretty' }).click();
  await panel.locator('.json-key').first().waitFor();
  await tabs.nth(2).click();
  await panel.getByText('X-Request-Id', { exact: true }).waitFor();
  assert.equal(await panel.locator('pre').count(), 0);
  await details.screenshot({ path: 'artifacts/inspector-headers.png' });
  await tabs.nth(3).click();
  await panel.getByText('ord_1042', { exact: false }).waitFor();
  await divider.waitFor();
  const initial = await width(list);
  const total = initial + await width(details);
  assert.ok(Math.abs(initial - total * 0.57) < 1);
  await drag(-total * 0.17);
  await page.mouse.move(100, 100);
  assert.ok(await width(details) > await width(list));
  assert.ok(Math.abs(await width(list) - total * 0.4) < 2);
  assert.equal(await details.getByRole('tab', { selected: true }).innerText(), 'Response Body');
  await checkTabRow();
  await panel.locator('.json-key').first().waitFor();
  await details.screenshot({ path: 'artifacts/inspector-tabs.png' });
  await page.screenshot({ path: 'artifacts/logcat-studio-resized.png' });
  await drag(2000);
  assert.ok(await width(list) > initial);
  assert.ok(Math.abs(await width(details) - 360) < 1);
  await checkTabRow();
  await details.screenshot({ path: 'artifacts/inspector-narrow.png' });
  await divider.press('Home');
  assert.ok(Math.abs(await width(list) - 360) < 1);
  await divider.press('ArrowRight');
  assert.ok(await width(list) > 360);
  await divider.press('ArrowLeft');
  assert.ok(Math.abs(await width(list) - 360) < 1);
  await divider.press('End');
  assert.ok(Math.abs(await width(details) - 360) < 1);
  await divider.dblclick();
  assert.ok(Math.abs(await width(list) - initial) < 1);

  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(960, 640));
  await page.waitForFunction(() => innerWidth <= 960);
  assert.equal(await divider.isVisible(), false);
  assert.equal(await list.isVisible(), false);
  assert.equal(await details.isVisible(), true);
  await checkTabRow();
  await page.getByLabel('Close inspector').click();
  assert.equal(await list.isVisible(), true);
  console.log('Split view passed');
} finally {
  await app.close();
}
