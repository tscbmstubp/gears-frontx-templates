import { test, expect, type Page } from '@playwright/test';
import { menuItemTestId, BLANK_HOME_EXTENSION_ID, HELLO_WORLD_EXTENSION_ID } from './extensionIds.mjs';
import { SHELL_PORT } from './ports.mjs';
import { waitForRevealedScreen } from './mountedScreen';

/**
 * Prototype check of microfrontend telemetry in a composed build served through
 * E2E_SERVE_ROOT. E2E_TELEMETRY says what the served tree holds: `absent` (shell
 * and microfrontends) or `present` (the telemetry setup as well). Unset: skipped.
 */
const mode = process.env.E2E_TELEMETRY;

type Rec = Record<string, unknown> & { name: string; data?: Record<string, unknown> };
type Context = { generation: number; page: string | null };
type SetupHandle = {
  client: { resetIdentity(): void; reportContext(): Context };
  stop(): void;
};
type Handles = { __telemetryRecords?: Rec[]; __telemetrySetup?: SetupHandle };

const records = (page: Page) => page.evaluate(() => (globalThis as Handles).__telemetryRecords ?? []);
const context = (page: Page) => page.evaluate(() => (globalThis as Handles).__telemetrySetup!.client.reportContext());

async function open(page: Page, extensionId: string) {
  await page.getByTestId(menuItemTestId(extensionId)).click();
  await waitForRevealedScreen(page, extensionId);
}
async function boot(page: Page) {
  await page.goto(`http://localhost:${SHELL_PORT}/`);
  await expect(page.locator('#root')).not.toBeEmpty({ timeout: 60_000 });
}

test.describe('without a telemetry setup', () => {
  test.skip(mode !== 'absent', 'needs a composed tree without the telemetry setup');

  test('the instrumented microfrontend works, reports nothing and prints nothing', async ({ page }) => {
    const printed: string[] = [];
    page.on('console', (message) => printed.push(`${message.type()}: ${message.text()}`));
    page.on('pageerror', (error) => printed.push(`pageerror: ${String(error)}`));
    const requests: string[] = [];
    await boot(page);
    await open(page, HELLO_WORLD_EXTENSION_ID);
    // The first visit of the screen is its load; the console and requests are watched from there on.
    printed.length = 0;
    await open(page, BLANK_HOME_EXTENSION_ID);
    // The screen's own dictionary arrives after the reveal; watch from its rendered content on.
    await page.getByTestId('screen-refresh').waitFor();
    await page.waitForLoadState('networkidle');
    // Module units load from blob: addresses; only requests that leave the page count.
    page.on('request', (request) => {
      if (!request.url().startsWith('blob:')) requests.push(request.url());
    });
    await page.getByTestId('screen-refresh').click();
    await page.waitForTimeout(1500);
    const afterRecords = [...requests];
    await open(page, HELLO_WORLD_EXTENSION_ID);

    console.log('console lines from the mount on:', JSON.stringify(printed));
    // The runtime prints one load line per microfrontend, instrumented or not; nothing else may appear.
    expect(printed.filter((line) => !line.includes('[MfeHandlerMF] shared-dependency diagnostics'))).toEqual([]);
    console.log('requests after the click:', JSON.stringify(afterRecords));
    expect(afterRecords).toEqual([]);
    expect(await page.evaluate(() => '__telemetryRecords' in globalThis)).toBe(false);
  });
});

test.describe('with the telemetry setup', () => {
  test.skip(mode !== 'present', 'needs a composed tree with the telemetry setup');

  test('records reach the connector with namespace and page; a flush at unmount delivers the rest', async ({ page }) => {
    await boot(page);
    await open(page, HELLO_WORLD_EXTENSION_ID);
    await open(page, BLANK_HOME_EXTENSION_ID);
    await page.waitForTimeout(100);
    const onBlank = await context(page);
    await page.getByTestId('screen-refresh').click();
    await expect.poll(async () => (await records(page)).filter((r) => r.name === 'frontx.action_performed').length).toBe(1);

    const seen = await records(page);
    const byName = (name: string) => seen.filter((r) => r.name === name);
    expect(byName('blank.home_viewed')).toHaveLength(1);
    expect(byName('blank.home_viewed')[0]).toMatchObject({ context_mfe_namespace: 'blank' });
    expect(byName('frontx.action_performed')[0]).toMatchObject({
      data: { action_id: 'home.refresh', action_kind: 'primary' },
      context_mfe_namespace: 'blank',
      caused_by_id: onBlank.page,
    });

    // Pending at unmount: the click and the switch happen inside the reporter's one-second batch.
    await page.getByTestId('screen-refresh').click();
    await open(page, HELLO_WORLD_EXTENSION_ID);
    const after = await records(page);
    expect(after.filter((r) => r.name === 'frontx.action_performed')).toHaveLength(2);
    expect(after.filter((r) => r.name === 'blank.home_left')).toHaveLength(1);

    console.log(
      'timeline:',
      JSON.stringify(
        after.map((r) => ({ name: r.name, id: r.record_id ?? r.id, caused_by: r.caused_by_id, path: r.context_page_path ?? r.context_url, ns: r.context_mfe_namespace })),
        null,
        1,
      ),
    );
    console.log('one record:', JSON.stringify(after.find((r) => r.name === 'blank.home_viewed')));
  });

  test('switching screens makes a page view through the page key; a path change does too, and the next record names it', async ({ page }) => {
    await boot(page);
    await open(page, HELLO_WORLD_EXTENSION_ID);
    const urlOnHello = page.url();
    const onHello = await context(page);
    const viewsOnHello = (await records(page)).filter((r) => r.name === 'page_view').length;
    await open(page, BLANK_HOME_EXTENSION_ID);
    await page.waitForTimeout(200);
    console.log('addresses:', urlOnHello, page.url());
    expect(new URL(page.url()).search).not.toBe(new URL(urlOnHello).search);
    // The router keeps the screen in the query; the setup's page key counts the screen parameter.
    const first = await context(page);
    expect(first.page).not.toBe(onHello.page);
    const views = (await records(page)).filter((r) => r.name === 'page_view');
    console.log('page views:', JSON.stringify(views.map((r) => (r as { data?: { url?: string } }).data?.url)));
    expect(views.length).toBe(viewsOnHello + 1);

    const second = await page.evaluate(() => {
      history.pushState(history.state, '', `/spike-path${location.search}`);
      return (globalThis as Handles).__telemetrySetup!.client.reportContext();
    });
    expect(second.page).not.toBe(first.page);
    expect(second.generation).toBe(first.generation);
    await page.getByTestId('screen-refresh').click();
    await expect.poll(async () => (await records(page)).filter((r) => r.name === 'frontx.action_performed').length).toBe(1);
    const action = (await records(page)).find((r) => r.name === 'frontx.action_performed')!;
    expect(action).toMatchObject({ caused_by_id: second.page });
  });

  test('a reset changes the context at once and drops the records made before it', async ({ page }) => {
    await boot(page);
    await open(page, BLANK_HOME_EXTENSION_ID);
    await expect.poll(async () => (await records(page)).filter((r) => r.name === 'blank.home_viewed').length).toBe(1);

    await page.getByTestId('screen-refresh').click();
    const [before, after] = await page.evaluate(() => {
      const { client } = (globalThis as Handles).__telemetrySetup!;
      const was = client.reportContext().generation;
      client.resetIdentity();
      return [was, client.reportContext().generation];
    });
    expect(after).not.toBe(before);
    await page.waitForTimeout(1300);
    expect((await records(page)).filter((r) => r.name === 'frontx.action_performed')).toHaveLength(0);

    await page.getByTestId('screen-refresh').click();
    await expect.poll(async () => (await records(page)).filter((r) => r.name === 'frontx.action_performed').length).toBe(1);
  });

  test('nothing arrives after the setup is stopped', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()); });
    await boot(page);
    await open(page, BLANK_HOME_EXTENSION_ID);
    await expect.poll(async () => (await records(page)).filter((r) => r.name === 'blank.home_viewed').length).toBe(1);
    await page.evaluate(() => (globalThis as Handles).__telemetrySetup!.stop());
    const count = (await records(page)).length;
    await page.getByTestId('screen-refresh').click();
    await page.waitForTimeout(1300);
    expect(await records(page)).toHaveLength(count);
    expect(errors.filter((text) => /telemetry/i.test(text))).toEqual([]);
  });
});
