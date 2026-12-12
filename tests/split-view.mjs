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
  const width = async pane => (await pane.boundingBox()).width;
  const drag = async dx => {
    const { x, y, width, height } = await divider.boundingBox();
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x + width / 2 + dx, y + height / 2, { steps: 5 });
    await page.mouse.up();
  };

  await page.getByRole('button', { name: 'Explore demo capture' }).click();
  await page.getByRole('listbox', { name: 'Captured requests' }).getByRole('option').first().click();
  await details.getByRole('tab', { name: 'Request', exact: true }).click();
  await divider.waitFor();
  const initial = await width(list);
  const total = initial + await width(details);
  assert.ok(Math.abs(initial - total * 0.57) < 1);
  await drag(-total * 0.17);
  await page.mouse.move(100, 100);
  assert.ok(await width(details) > await width(list));
  assert.ok(Math.abs(await width(list) - total * 0.4) < 2);
  assert.equal(await details.getByRole('tab', { selected: true }).innerText(), 'Request');
  await page.screenshot({ path: 'artifacts/logcat-studio-resized.png' });
  await drag(2000);
  assert.ok(await width(list) > initial);
  assert.ok(Math.abs(await width(details) - 360) < 1);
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
  await page.getByLabel('Close inspector').click();
  assert.equal(await list.isVisible(), true);
  console.log('Split view passed');
} finally {
  await app.close();
}
