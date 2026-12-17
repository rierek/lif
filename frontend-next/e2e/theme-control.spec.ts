import { test, expect } from './app';

test.describe('theme control look', () => {
  test('the chosen option is a neutral tint with bold text, every option has an icon, and it fits the sidebar', async ({ page, app }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'the sidebar starts at 768 px');
    await app.goto('/items');
    await app.theme.choose('System'); // the longest word turns bold
    const labels = app.theme.group().locator('label');
    const checked = labels.filter({ has: page.getByRole('radio', { name: 'System' }) });
    const other = labels.filter({ has: page.getByRole('radio', { name: 'Light' }) });
    const style = (label: typeof checked) => label.evaluate((el) => ({ weight: getComputedStyle(el).fontWeight, color: getComputedStyle(el).color, fill: getComputedStyle(el).backgroundColor }));
    const [on, off] = [await style(checked), await style(other)];
    expect(on.weight).toBe('600');
    expect(on.fill).not.toBe('rgba(0, 0, 0, 0)');
    expect(on.color).toBe(off.color); // the text keeps its colour: no brand fill with inverted text
    await expect(labels.locator('svg')).toHaveCount(3);
    const group = (await app.theme.group().boundingBox())!;
    const side = (await app.shell.sidebar().boundingBox())!;
    expect(group.x + group.width).toBeLessThanOrEqual(side.x + side.width);
    for (const label of await labels.all()) expect(await label.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });
});
