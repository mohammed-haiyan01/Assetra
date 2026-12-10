import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'test-screenshots');
const LIVE_AI_CHECK = process.env.LIVE_AI_CHECK === '1';

test.beforeAll(() => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
});

test.beforeEach(async ({ page }) => {
  // Mock the upstream OpenRouter model for every browser test by default so tests never burn live quota.
  await page.route('**/api/assistant/**', async (route) => {
    const headers = {
      ...route.request().headers(),
      'x-assetra-mock-ai': 'mock',
    };
    await route.continue({ headers });
  });
});

async function acceptAdvisoryConsent(page) {
  await page.goto('/dashboard');
  await expect(page.getByText('Advisory Consent Gate')).toBeVisible();
  await expect(page.getByTestId('consent-accept-btn')).toBeDisabled();

  await page.getByTestId('consent-checkbox-1').check();
  await page.getByTestId('consent-checkbox-2').check();
  await page.getByTestId('consent-checkbox-3').check();
  await expect(page.getByTestId('consent-accept-btn')).toBeEnabled();

  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01-advisory-consent.png'), fullPage: true });
  await page.getByTestId('consent-accept-btn').click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator('header h1')).toHaveText('Executive Financial Dashboard');
}

test.describe('Assetra Full Multi-Asset, Time ROI, Productivity & UI E2E Suite', () => {
  test('1. Advisory Consent gate, Dark Green/Emerald/Royal Purple theme & Login flow', async ({ page }) => {
    await acceptAdvisoryConsent(page);

    const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bodyBg).toBe('rgb(7, 17, 13)');

    await expect(page.getByRole('button', { name: 'Open Simulator' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Ask AI/i })).toBeVisible();
    await expect(page.locator('header').getByTestId('data-source-badge-real')).toHaveText('Real data');
    await expect(page.getByText('Live Data', { exact: true })).toHaveCount(0);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02-dashboard-theme.png'), fullPage: false });

    await page.getByRole('button', { name: /Sign In/i }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.locator('header h1')).toHaveText('Learner Profile Sign-In');

    await page.getByPlaceholder('e.g. Aarav Sharma').fill('Playwright Analyst');
    await page.getByPlaceholder('learner@assetra.edu').fill('playwright@assetra.edu');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03-login-page.png'), fullPage: false });
    await page.getByRole('button', { name: /Sign In to Workspace/i }).click();

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('button', { name: /Playwright Analyst/i })).toBeVisible();
  });

  test('2. Push desktop sidebar: smooth lockstep shift/shrink, chart debounce readiness, hysteresis, pin persistence, bottom Settings & all routes', async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 1280, height: 720 });
    await acceptAdvisoryConsent(page);

    const desktopSidebar = page.getByTestId('desktop-sidebar');
    const mainShell = page.getByTestId('main-content-shell');
    const mainContent = page.locator('main');
    await expect(desktopSidebar).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Balanced Starter Portfolio' })).toBeVisible();

    // 1. Default state: icon-only (~64px wide), content starts at ~64px, zero horizontal overflow
    await expect(desktopSidebar).toHaveAttribute('data-expanded', 'false');
    await expect(desktopSidebar).toHaveAttribute('data-pinned', 'false');
    await expect(desktopSidebar.getByTestId('sidebar-active-indicator-dashboard')).toBeVisible();
    await expect(desktopSidebar.locator('[data-testid^="sidebar-heading-"]')).toHaveCount(0);
    await expect(desktopSidebar.locator('[data-testid^="sidebar-divider-"]')).toHaveCount(0);
    await expect(desktopSidebar.getByRole('separator')).toHaveCount(0);
    const dashLink = desktopSidebar.getByRole('link', { name: 'Dashboard', exact: true });
    await expect(dashLink).toHaveAttribute('title', 'Dashboard');
    await expect(dashLink).toHaveAttribute('aria-current', 'page');

    const collapsedBox = await desktopSidebar.boundingBox();
    expect(collapsedBox.width).toBeGreaterThanOrEqual(56);
    expect(collapsedBox.width).toBeLessThanOrEqual(72);

    // Restored spacing fits all 11 nav links + Sandbox card without scrolling at 1280x720
    const initialScrollMetrics = await desktopSidebar.getByTestId('sidebar-nav-scroll').evaluate((el) => ({
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight
    }));
    expect(initialScrollMetrics.scrollHeight).toBeLessThanOrEqual(initialScrollMetrics.clientHeight);

    // Check sidebar & main push transitions (~250ms cubic-bezier, never "all")
    const transitionSpecs = await page.evaluate(() => {
      const asideEl = document.querySelector('[data-testid="desktop-sidebar"]');
      const shellEl = document.querySelector('[data-testid="main-content-shell"]');
      const firstItem = asideEl.querySelector('nav a');
      const asideStyle = getComputedStyle(asideEl);
      const shellStyle = getComputedStyle(shellEl);
      const itemStyle = getComputedStyle(firstItem);
      const labelStyle = getComputedStyle(firstItem.querySelector('.assetra-sidebar-label'));
      return {
        asideProp: asideStyle.transitionProperty,
        asideDur: asideStyle.transitionDuration,
        shellProp: shellStyle.transitionProperty,
        shellDur: shellStyle.transitionDuration,
        itemDur: itemStyle.transitionDuration,
        labelWhiteSpace: labelStyle.whiteSpace,
        labelOverflow: labelStyle.overflow,
        hasHScroll: document.documentElement.scrollWidth > window.innerWidth,
      };
    });
    expect(transitionSpecs.asideProp).toBe('width');
    expect(transitionSpecs.asideProp).not.toBe('all');
    expect(transitionSpecs.asideDur).toBe('0.25s');
    expect(transitionSpecs.shellProp).toBe('margin-left, width');
    expect(transitionSpecs.shellProp).not.toBe('all');
    expect(transitionSpecs.shellDur).toBe('0.25s');
    expect(transitionSpecs.itemDur).toContain('0.15s');
    expect(transitionSpecs.labelWhiteSpace).toBe('nowrap');
    expect(transitionSpecs.labelOverflow).toBe('hidden');
    expect(transitionSpecs.hasHScroll).toBe(false);

    await expect(desktopSidebar.locator('a').last()).toHaveAttribute('aria-label', 'Settings');
    const pinnedSettingsDefault = await desktopSidebar.getByTestId('sidebar-pinned-settings').boundingBox();
    expect(pinnedSettingsDefault.y + pinnedSettingsDefault.height).toBeGreaterThanOrEqual(640);
    expect(pinnedSettingsDefault.y + pinnedSettingsDefault.height).toBeLessThanOrEqual(720);

    const mainBoxBefore = await mainContent.boundingBox();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-sidebar-collapsed.png'), fullPage: false });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'push-dashboard-collapsed.png'), fullPage: false });

    // 1b. Hysteresis check: brief <90ms edge pass does NOT make the page breathe/expand
    await page.mouse.move(6, 280);
    await page.waitForTimeout(30);
    await page.mouse.move(750, 350);
    await page.waitForTimeout(160);
    await expect(desktopSidebar).toHaveAttribute('data-expanded', 'false');
    const mainAfterBriefPass = await mainContent.boundingBox();
    expect(Math.abs(mainAfterBriefPass.x - mainBoxBefore.x)).toBeLessThanOrEqual(1);

    // 2. Hover pushes main content smoothly in lockstep: intermediate state is gradual for BOTH sidebar and main content
    await page.mouse.move(6, 280);
    await expect(desktopSidebar).toHaveAttribute('data-expanded', 'true');

    let observedMidSidebar = null;
    let observedMidMainX = null;
    for (let i = 0; i < 30; i += 1) {
      const sBox = await desktopSidebar.boundingBox();
      const mBox = await mainContent.boundingBox();
      const hScroll = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(hScroll).toBe(false);
      if (
        sBox &&
        mBox &&
        sBox.width > 74 &&
        sBox.width < 246 &&
        mBox.x > mainBoxBefore.x + 8 &&
        mBox.x < mainBoxBefore.x + 184
      ) {
        observedMidSidebar = sBox.width;
        observedMidMainX = mBox.x;
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'push-dashboard-mid-animation.png'), fullPage: false });
        break;
      }
      await page.waitForTimeout(16);
    }
    expect(observedMidSidebar).not.toBeNull();
    expect(observedMidMainX).not.toBeNull();

    await expect(async () => {
      const sBox = await desktopSidebar.boundingBox();
      const mBox = await mainContent.boundingBox();
      expect(sBox.width).toBeGreaterThanOrEqual(248);
      expect(mBox.x).toBeGreaterThanOrEqual(mainBoxBefore.x + 188);
    }).toPass({ timeout: 2000 });
    await page.waitForTimeout(200);

    const expandedSidebarBox = await desktopSidebar.boundingBox();
    const sidebarDelta = expandedSidebarBox.width - collapsedBox.width;
    const mainBoxDuringHover = await mainContent.boundingBox();
    expect(Math.abs((mainBoxDuringHover.x - mainBoxBefore.x) - sidebarDelta)).toBeLessThanOrEqual(3);
    expect(Math.abs((mainBoxBefore.width - mainBoxDuringHover.width) - sidebarDelta)).toBeLessThanOrEqual(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // Labels fit cleanly without wrapping or horizontal clipping
    const labelMetrics = await desktopSidebar.evaluate((asideEl) => {
      const links = Array.from(asideEl.querySelectorAll('a'));
      return links.map((a) => {
        const label = a.querySelector('.assetra-sidebar-label');
        const cs = getComputedStyle(label);
        return {
          text: label.textContent.trim(),
          lineHeight: parseFloat(cs.lineHeight),
          height: label.getBoundingClientRect().height,
          scrollWidth: label.scrollWidth,
          clientWidth: label.clientWidth,
        };
      });
    });
    for (const m of labelMetrics) {
      expect(m.height).toBeLessThanOrEqual(m.lineHeight + 4);
      expect(m.scrollWidth).toBeLessThanOrEqual(m.clientWidth + 1);
    }

    await expect(desktopSidebar.locator('[data-testid^="sidebar-heading-"]')).toHaveCount(0);
    await expect(desktopSidebar.locator('[data-testid^="sidebar-divider-"]')).toHaveCount(0);
    await expect(desktopSidebar.getByRole('separator')).toHaveCount(0);
    const navLabels = await desktopSidebar.locator('nav a').evaluateAll((els) =>
      els.map((el) => el.getAttribute('aria-label'))
    );
    expect(navLabels).toEqual([
      'Dashboard',
      'Personalized Plan',
      'Explore Assets',
      'Portfolio Simulator',
      'Scenario Comparison',
      'Risk Analysis',
      'Time ROI',
      'Productivity',
      'ML Insights',
      'AI Assistant',
      'Financial Learning',
    ]);
    await expect(dashLink).not.toHaveAttribute('title');
    await expect(desktopSidebar.getByTestId('sidebar-active-indicator-dashboard')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04b-sidebar-hovered.png'), fullPage: false });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'push-dashboard-expanded.png'), fullPage: false });

    // 3. Returning within close delay cancels collapse; leaving returns BOTH sidebar and main content to exact collapsed positions
    await page.mouse.move(750, 350);
    await page.waitForTimeout(100);
    await page.mouse.move(100, 280);
    await expect(desktopSidebar).toHaveAttribute('data-expanded', 'true');
    await page.waitForTimeout(300);
    await expect(desktopSidebar).toHaveAttribute('data-expanded', 'true');
    expect((await desktopSidebar.boundingBox()).width).toBeGreaterThanOrEqual(248);

    await page.mouse.move(750, 350);
    await expect(desktopSidebar).toHaveAttribute('data-expanded', 'false', { timeout: 2000 });
    await expect(async () => {
      const sBox = await desktopSidebar.boundingBox();
      const mBox = await mainContent.boundingBox();
      expect(sBox.width).toBeLessThanOrEqual(72);
      expect(Math.abs(mBox.x - mainBoxBefore.x)).toBeLessThanOrEqual(2);
      expect(Math.abs(mBox.width - mainBoxBefore.width)).toBeLessThanOrEqual(2);
    }).toPass({ timeout: 2000 });

    // Quick in/out hover ends cleanly in collapsed state (never stuck half-open)
    await page.mouse.move(6, 280);
    await expect(desktopSidebar).toHaveAttribute('data-expanded', 'true');
    await page.waitForTimeout(45);
    await page.mouse.move(750, 350);
    await expect(desktopSidebar).toHaveAttribute('data-expanded', 'false', { timeout: 2000 });
    await expect(async () => {
      expect((await desktopSidebar.boundingBox()).width).toBeLessThanOrEqual(72);
      expect(Math.abs((await mainContent.boundingBox()).x - mainBoxBefore.x)).toBeLessThanOrEqual(2);
    }).toPass({ timeout: 2000 });

    // Check push + no horizontal scroll at 1366x768 & 1920x1080 as well
    for (const vp of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
      await page.setViewportSize(vp);
      let vpRestSide = await desktopSidebar.boundingBox();
      let vpRestMain = await mainContent.boundingBox();
      await expect(async () => {
        vpRestSide = await desktopSidebar.boundingBox();
        vpRestMain = await mainContent.boundingBox();
        expect(vpRestSide.width).toBeLessThanOrEqual(72);
        expect(Math.abs((vpRestMain.x + vpRestMain.width) - vp.width)).toBeLessThanOrEqual(8);
      }).toPass({ timeout: 2000 });
      await page.waitForTimeout(100);
      vpRestSide = await desktopSidebar.boundingBox();
      vpRestMain = await mainContent.boundingBox();
      await page.mouse.move(6, 280);
      await expect(desktopSidebar).toHaveAttribute('data-expanded', 'true');
      await expect(async () => {
        const expSide = await desktopSidebar.boundingBox();
        const expMain = await mainContent.boundingBox();
        const delta = expSide.width - vpRestSide.width;
        expect(expSide.width).toBeGreaterThanOrEqual(248);
        expect(Math.abs((expMain.x - vpRestMain.x) - delta)).toBeLessThanOrEqual(3);
        expect(Math.abs((vpRestMain.width - expMain.width) - delta)).toBeLessThanOrEqual(3);
      }).toPass({ timeout: 2000 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      const settingsBox = await desktopSidebar.getByTestId('sidebar-pinned-settings').boundingBox();
      expect(settingsBox.y + settingsBox.height).toBeGreaterThanOrEqual(vp.height - 80);
      expect(settingsBox.y + settingsBox.height).toBeLessThanOrEqual(vp.height);
      await page.mouse.move(vp.width - 100, 350);
      await expect(desktopSidebar).toHaveAttribute('data-expanded', 'false', { timeout: 2000 });
    }
    await page.setViewportSize({ width: 1280, height: 720 });
    await expect(async () => {
      expect(Math.abs((await mainContent.boundingBox()).x - mainBoxBefore.x)).toBeLessThanOrEqual(2);
    }).toPass({ timeout: 2000 });

    // prefers-reduced-motion: reduce jumps cleanly with zero transition duration
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reducedTransition = await page.evaluate(() => ({
      asideProp: getComputedStyle(document.querySelector('[data-testid="desktop-sidebar"]')).transitionProperty,
      asideDur: getComputedStyle(document.querySelector('[data-testid="desktop-sidebar"]')).transitionDuration,
      shellProp: getComputedStyle(document.querySelector('[data-testid="main-content-shell"]')).transitionProperty,
      shellDur: getComputedStyle(document.querySelector('[data-testid="main-content-shell"]')).transitionDuration,
    }));
    expect(reducedTransition.asideProp === 'none' || reducedTransition.asideDur === '0s').toBe(true);
    expect(reducedTransition.shellProp === 'none' || reducedTransition.shellDur === '0s').toBe(true);
    await page.mouse.move(6, 280);
    await expect(desktopSidebar).toHaveAttribute('data-expanded', 'true');
    expect((await desktopSidebar.boundingBox()).width).toBeGreaterThanOrEqual(248);
    expect((await mainContent.boundingBox()).x).toBeGreaterThanOrEqual(mainBoxBefore.x + 188);
    await page.mouse.move(750, 350);
    await expect(desktopSidebar).toHaveAttribute('data-expanded', 'false', { timeout: 2000 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // 4. Pin button keeps sidebar open & content shifted after mouse leaves and across reload
    await desktopSidebar.hover();
    await expect(desktopSidebar).toHaveAttribute('data-expanded', 'true');
    await desktopSidebar.getByTestId('sidebar-pin-btn').click();
    await expect(desktopSidebar).toHaveAttribute('data-pinned', 'true');

    await page.mouse.move(750, 350);
    await page.waitForTimeout(400);
    await expect(desktopSidebar).toHaveAttribute('data-expanded', 'true');
    await expect(async () => {
      const mainBoxPinned = await mainContent.boundingBox();
      expect(Math.abs((mainBoxPinned.x - mainBoxBefore.x) - sidebarDelta)).toBeLessThanOrEqual(3);
      expect(Math.abs((mainBoxBefore.width - mainBoxPinned.width) - sidebarDelta)).toBeLessThanOrEqual(3);
    }).toPass({ timeout: 2000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04c-sidebar-pinned.png'), fullPage: false });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'push-dashboard-pinned.png'), fullPage: false });

    await page.reload();
    await expect(desktopSidebar).toHaveAttribute('data-pinned', 'true');
    await expect(desktopSidebar).toHaveAttribute('data-expanded', 'true');
    await expect(async () => {
      const mainReloadPinned = await mainContent.boundingBox();
      expect(mainReloadPinned.x).toBeGreaterThanOrEqual(mainBoxBefore.x + 188);
    }).toPass({ timeout: 2000 });

    // Personalized Plan page screenshots: pinned, collapsed, mid-animation, expanded + zero horizontal scroll
    await desktopSidebar.getByRole('link', { name: 'Personalized Plan', exact: true }).click();
    await expect(page).toHaveURL(/\/plan$/);
    await expect(page.locator('header h1')).toHaveText('Personalized Educational Plan');
    await page.waitForTimeout(250);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'push-plan-pinned.png'), fullPage: false });

    // Unpin on Personalized Plan -> collapse cleanly to 64px & save collapsed, mid, expanded
    await desktopSidebar.getByTestId('sidebar-pin-btn').click();
    await expect(desktopSidebar).toHaveAttribute('data-pinned', 'false');
    await page.mouse.move(750, 350);
    await expect(desktopSidebar).toHaveAttribute('data-expanded', 'false', { timeout: 2000 });
    await expect(async () => {
      expect(Math.abs((await mainContent.boundingBox()).x - mainBoxBefore.x)).toBeLessThanOrEqual(2);
    }).toPass({ timeout: 2000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'push-plan-collapsed.png'), fullPage: false });

    await page.mouse.move(6, 280);
    await expect(desktopSidebar).toHaveAttribute('data-expanded', 'true');
    for (let i = 0; i < 30; i += 1) {
      const sBox = await desktopSidebar.boundingBox();
      const mBox = await mainContent.boundingBox();
      if (sBox && mBox && sBox.width > 74 && sBox.width < 246) {
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'push-plan-mid-animation.png'), fullPage: false });
        break;
      }
      await page.waitForTimeout(16);
    }
    await expect(async () => {
      expect((await desktopSidebar.boundingBox()).width).toBeGreaterThanOrEqual(248);
      expect((await mainContent.boundingBox()).x).toBeGreaterThanOrEqual(mainBoxBefore.x + 188);
    }).toPass({ timeout: 2000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'push-plan-expanded.png'), fullPage: false });

    await page.mouse.move(750, 350);
    await expect(desktopSidebar).toHaveAttribute('data-expanded', 'false', { timeout: 2000 });

    // Return to Dashboard via sidebar for focus & route loop checks
    await desktopSidebar.getByRole('link', { name: 'Dashboard', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    // Confirm shell wrapper stayed aligned
    await expect(mainShell).toBeVisible();

    // 5. Keyboard focus expands sidebar; Escape or blur collapses it
    await desktopSidebar.locator('nav a').first().focus();
    await expect(desktopSidebar).toHaveAttribute('data-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(desktopSidebar).toHaveAttribute('data-expanded', 'false');

    await desktopSidebar.locator('nav a').first().focus();
    await expect(desktopSidebar).toHaveAttribute('data-expanded', 'true');
    await page.getByRole('button', { name: 'Refresh Platform Data' }).focus();
    await expect(desktopSidebar).toHaveAttribute('data-expanded', 'false');

    // 6. On short viewport height (1280x450), only top nav scrolls and Settings stays pinned at bottom
    await page.setViewportSize({ width: 1280, height: 450 });
    await expect(async () => {
      const navScrollMetrics = await desktopSidebar.getByTestId('sidebar-nav-scroll').evaluate((el) => ({
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight
      }));
      expect(navScrollMetrics.scrollHeight).toBeGreaterThan(navScrollMetrics.clientHeight);
      const shortPinnedBox = await desktopSidebar.getByTestId('sidebar-pinned-settings').boundingBox();
      expect(shortPinnedBox.y + shortPinnedBox.height).toBeGreaterThanOrEqual(380);
      expect(shortPinnedBox.y + shortPinnedBox.height).toBeLessThanOrEqual(450);
    }).toPass();
    await page.setViewportSize({ width: 1280, height: 720 });

    const sidebarRoutes = [
      { id: 'dashboard', label: 'Dashboard', url: /\/dashboard$/, heading: 'Executive Financial Dashboard' },
      { id: 'plan', label: 'Personalized Plan', url: /\/plan$/, heading: 'Personalized Educational Plan' },
      { id: 'assets', label: 'Explore Assets', url: /\/assets$/, heading: 'Multi-Asset Information Hub' },
      { id: 'simulator', label: 'Portfolio Simulator', url: /\/simulator$/, heading: 'Unified Portfolio Simulator' },
      { id: 'risk', label: 'Risk Analysis', url: /\/risk$/, heading: 'Quantitative Risk Analysis' },
      { id: 'scenarios', label: 'Scenario Comparison', url: /\/scenarios$/, heading: 'What-If Scenario Comparison' },
      { id: 'time-roi', label: 'Time ROI', url: /\/time-roi$/, heading: 'Time ROI & Compounding' },
      { id: 'productivity', label: 'Productivity', url: /\/productivity$/, heading: 'Productivity Dashboard' },
      { id: 'ml-insights', label: 'ML Insights', url: /\/ml-insights$/, heading: 'Machine Learning Insights' },
      { id: 'assistant', label: 'AI Assistant', url: /\/assistant$/, heading: 'AI Financial Assistant & Tutor', shot: '07-ai-assistant.png' },
      { id: 'learning', label: 'Financial Learning', url: /\/learning$/, heading: 'Financial Learning Center' },
      { id: 'settings', label: 'Settings', url: /\/settings$/, heading: 'Platform Settings & Preferences' },
    ];

    for (const item of sidebarRoutes) {
      await desktopSidebar.getByRole('link', { name: item.label, exact: true }).click();
      await expect(page).toHaveURL(item.url);
      await expect(page.locator('header h1')).toHaveText(item.heading);
      await expect(desktopSidebar.getByTestId(`sidebar-active-indicator-${item.id}`)).toBeVisible();
      await expect(desktopSidebar.getByRole('link', { name: item.label, exact: true })).toHaveAttribute('aria-current', 'page');
      if (item.shot) {
        await page.waitForTimeout(500);
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, item.shot), fullPage: false });
      }
    }
  });

  test('3. Explore one asset per asset class (all 6 classes) + Gold 24K benchmark label', async ({ page }) => {
    await acceptAdvisoryConsent(page);
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'Explore Assets', exact: true }).click();
    await expect(page).toHaveURL(/\/assets$/);
    await expect(page.getByText('Multi-Asset Information Hub')).toHaveCount(1);

    const searchInput = page.getByPlaceholder('Search symbol, name, or class...');
    const samples = [
      { symbol: 'RELIANCE', categoryLabel: 'Indian Stocks' },
      { symbol: 'AAPL', categoryLabel: 'US Stocks' },
      { symbol: 'GOLD_SGB', categoryLabel: 'Gold', expectedText: 'Gold 24K (benchmark)', noteText: 'gold price × USD/INR', shot: '08-gold-benchmark.png' },
      { symbol: 'NIFTY50_INDEX', categoryLabel: 'Mutual Funds' },
      { symbol: 'USDINR', categoryLabel: 'Forex / Currencies' },
      { symbol: 'BTC', categoryLabel: 'Cryptocurrencies' },
    ];

    for (const item of samples) {
      await page.getByRole('button', { name: new RegExp(item.categoryLabel) }).click();
      await searchInput.fill(item.symbol);
      const card = page.locator('div.glass-card', { hasText: item.symbol }).first();
      await expect(card).toBeVisible();

      await card.getByRole('button', { name: /Chart & Metrics/i }).click();
      const closeBtn = page.getByRole('button', { name: 'Close asset modal' });
      await expect(closeBtn).toBeVisible();

      if (item.expectedText) {
        await expect(page.getByText(item.expectedText).first()).toBeVisible();
      }
      if (item.noteText) {
        await expect(page.getByText(new RegExp(item.noteText, 'i')).first()).toBeVisible();
      }
      if (item.shot) {
        await page.waitForTimeout(700);
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, item.shot), fullPage: false });
      }

      await closeBtn.click();
      await expect(closeBtn).toBeHidden();
    }

    await page.getByRole('button', { name: /All Asset Classes/i }).click();
    await searchInput.fill('');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '09-explore-all-classes.png'), fullPage: false });
  });

  test('4. Portfolio Simulator: ₹ direct-amount mode ALL THE WAY through Simulate & Save, reload & USD toggle', async ({ page }) => {
    await acceptAdvisoryConsent(page);
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'Portfolio Simulator', exact: true }).click();
    await expect(page).toHaveURL(/\/simulator$/);

    // Check USD base currency toggle updates direct-amount label cleanly
    const currencySelect = page.locator('select').filter({ hasText: 'INR (₹)' }).first();
    await currencySelect.selectOption('USD');
    await expect(page.getByRole('button', { name: '$ Amount' })).toBeVisible();

    // Switch back to INR and select ₹ Amount direct-amount mode
    await currencySelect.selectOption('INR');
    await page.getByRole('button', { name: '₹ Amount' }).click();
    await expect(page.getByText('Total Capital:')).toBeVisible();

    // Modify direct ₹ amount on first asset row & verify Simulate & Save works directly in ₹ Amount mode
    const firstAmountInput = page.locator('input[type="number"][step="500"]').first();
    await firstAmountInput.fill('5000');

    const uniqueName = `Direct INR E2E ${Date.now()}`;
    const nameInput = page.locator('label:has-text("Portfolio Name") + input');
    await nameInput.fill(uniqueName);

    await page.getByRole('button', { name: /Simulate & Save/i }).click();
    await expect(page.getByText(new RegExp(`Saved '${uniqueName}'`))).toBeVisible();

    // Reload page and confirm SQLite persistence + loading
    await page.reload();
    await expect(page).toHaveURL(/\/simulator$/);
    const savedBtn = page.getByRole('button', { name: new RegExp(uniqueName) });
    await expect(savedBtn).toBeVisible();
    await savedBtn.click();

    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '10-direct-inr-simulate-save.png'), fullPage: false });

    // Cleanup temporary E2E portfolio
    const savedCard = savedBtn.locator('..');
    const deleteBtn = savedCard.getByRole('button', { name: 'Delete saved portfolio' });
    if (await deleteBtn.isVisible()) {
      await deleteBtn.click();
      await expect(savedBtn).toBeHidden();
    }
  });

  test('5. Time ROI page: cards, 5-row activity table, donut, formula, disclaimer, SQLite add/edit/delete & extra SIP tab', async ({ page }) => {
    await acceptAdvisoryConsent(page);
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'Time ROI', exact: true }).click();
    await expect(page).toHaveURL(/\/time-roi$/);

    // Ensure clean defaults first
    await page.getByRole('button', { name: 'Reset Defaults' }).click();

    // Verify KPI Cards: 36 h, 24 h, 66.7%
    await expect(page.getByTestId('card-total-time')).toHaveText('36 h');
    await expect(page.getByTestId('card-productive-time')).toHaveText('24 h');
    await expect(page.getByTestId('card-time-roi-pct')).toHaveText('66.7%');

    // Verify all 5 seed rows & output/hour values
    await expect(page.getByTestId('activity-row-Coding')).toContainText('10h');
    await expect(page.getByTestId('activity-row-Coding')).toContainText('0.8 tasks/hr');
    await expect(page.getByTestId('activity-row-Learning')).toContainText('0.67 topics/hr');
    await expect(page.getByTestId('activity-row-Meetings')).toContainText('0.25 tasks/hr');
    await expect(page.getByTestId('activity-row-Social Media')).toContainText('7h');
    await expect(page.getByTestId('activity-row-Entertainment')).toContainText('5h');

    // Verify Donut, Formula box, Coding example, and exact Disclaimer
    await expect(page.getByTestId('time-allocation-donut')).toBeVisible();
    await expect(page.getByText('Time ROI = Measurable Output ÷ Time Invested')).toBeVisible();
    await expect(page.getByText(/8 tasks ÷ 10 hours/)).toBeVisible();
    await expect(page.getByTestId('time-roi-disclaimer')).toHaveText(
      'Time ROI is a simplified productivity metric and does not represent financial return.'
    );

    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05-time-roi.png'), fullPage: true });

    // Add Activity (4h, 4 papers) -> 40 h total, 28 h productive, 70% ROI
    await page.getByTestId('add-activity-name').fill('Research');
    await page.getByTestId('add-activity-hours').fill('4');
    await page.getByTestId('add-activity-output').fill('4');
    await page.getByTestId('add-activity-unit').fill('papers');
    await page.getByTestId('add-activity-submit').click();

    await expect(page.getByTestId('activity-row-Research')).toBeVisible();
    await expect(page.getByTestId('card-total-time')).toHaveText('40 h');
    await expect(page.getByTestId('card-productive-time')).toHaveText('28 h');
    await expect(page.getByTestId('card-time-roi-pct')).toHaveText('70%');

    // Reload to confirm SQLite persistence
    await page.reload();
    await expect(page.getByTestId('activity-row-Research')).toBeVisible();
    await expect(page.getByTestId('card-total-time')).toHaveText('40 h');

    // Edit Research -> 8h, 0 output -> 44 h total, 24 h productive, 54.5% ROI
    await page.getByRole('button', { name: 'Edit Research' }).click();
    await page.getByTestId('edit-activity-hours').fill('8');
    await page.getByTestId('edit-activity-output').fill('0');
    await page.getByTestId('save-edit-activity').click();

    await expect(page.getByTestId('card-total-time')).toHaveText('44 h');
    await expect(page.getByTestId('card-productive-time')).toHaveText('24 h');
    await expect(page.getByTestId('card-time-roi-pct')).toHaveText('54.5%');

    // Delete Research -> back to 36 h, 24 h, 66.7%
    await page.getByRole('button', { name: 'Delete Research' }).click();
    await expect(page.getByTestId('activity-row-Research')).toBeHidden();
    await expect(page.getByTestId('card-total-time')).toHaveText('36 h');
    await expect(page.getByTestId('card-productive-time')).toHaveText('24 h');
    await expect(page.getByTestId('card-time-roi-pct')).toHaveText('66.7%');

    // Confirm SIP / Compounding extra tab still works
    await page.getByRole('button', { name: 'SIP / Compounding' }).click();
    await expect(page.getByText('Compounding Horizon Parameters')).toBeVisible();
  });

  test('6. Productivity page: shared Time ROI data, charts, top/low output & purple AI insight card', async ({ page }) => {
    await acceptAdvisoryConsent(page);
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'Productivity', exact: true }).click();
    await expect(page).toHaveURL(/\/productivity$/);

    const insightCard = page.getByTestId('productivity-ai-insight-card');
    await expect(insightCard).toBeVisible();
    await expect(insightCard).toContainText('Coding');
    await expect(insightCard).toContainText('Meetings');
    await expect(insightCard).toContainText('22%');

    // Verify royal purple styling on AI insight card border/icon
    const insightBg = await insightCard.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(insightBg).toContain('124, 58, 237');

    await expect(page.getByTestId('weekly-productivity-chart')).toBeVisible();
    await expect(page.getByTestId('weekly-trend-chart')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Top Productive Activities' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Low-Output Activities' })).toBeVisible();
    await expect(page.getByText('24 h / 12 h')).toBeVisible();

    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '06-productivity.png'), fullPage: true });
  });

  test('7. Phone drawer (<768px) hamburger open, Escape/overlay/item close, bottom Settings & mobile navigation', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await acceptAdvisoryConsent(page);
    await expect(page.getByRole('heading', { name: 'Balanced Starter Portfolio' })).toBeVisible();

    await expect(page.getByTestId('desktop-sidebar')).toBeHidden();

    const mobileMain = page.locator('main');
    const mobileMainBefore = await mobileMain.boundingBox();

    const hamburger = page.getByRole('button', { name: 'Open navigation menu' });
    await expect(hamburger).toBeVisible();
    await hamburger.click();

    const mobileSidebar = page.getByTestId('mobile-sidebar');
    await expect(mobileSidebar).toBeVisible();
    await expect(async () => {
      const box = await mobileSidebar.boundingBox();
      expect(box).not.toBeNull();
      expect(Math.round(box.x)).toBe(0);
    }).toPass({ timeout: 2000 });
    const mobileMainDuring = await mobileMain.boundingBox();
    expect(Math.abs(mobileMainDuring.x - mobileMainBefore.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(mobileMainDuring.width - mobileMainBefore.width)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(mobileSidebar.locator('a').last()).toHaveAttribute('aria-label', 'Settings');
    const mobileSettingsBox = await mobileSidebar.getByTestId('sidebar-pinned-settings').boundingBox();
    expect(mobileSettingsBox.y + mobileSettingsBox.height).toBeGreaterThanOrEqual(760);
    expect(mobileSettingsBox.y + mobileSettingsBox.height).toBeLessThanOrEqual(844);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '11-mobile-drawer.png'), fullPage: false });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'after-sidebar-mobile.png'), fullPage: false });

    // Escape closes mobile drawer
    await page.keyboard.press('Escape');
    await expect(async () => {
      const box = await mobileSidebar.boundingBox();
      expect(box.x).toBeLessThan(-100);
    }).toPass({ timeout: 2000 });

    // Reopen and verify overlay click closes mobile drawer
    await hamburger.click();
    await expect(async () => {
      expect(Math.round((await mobileSidebar.boundingBox()).x)).toBe(0);
    }).toPass({ timeout: 2000 });
    await page.getByTestId('mobile-drawer-overlay').click({ position: { x: 350, y: 200 } });
    await expect(async () => {
      expect((await mobileSidebar.boundingBox()).x).toBeLessThan(-100);
    }).toPass({ timeout: 2000 });

    // Reopen and navigate on item click (and drawer closes cleanly)
    await hamburger.click();
    await expect(async () => {
      expect(Math.round((await mobileSidebar.boundingBox()).x)).toBe(0);
    }).toPass({ timeout: 2000 });
    await mobileSidebar.getByRole('link', { name: 'Time ROI', exact: true }).click();
    await expect(page).toHaveURL(/\/time-roi$/);
    await expect(page.locator('header h1')).toHaveText('Time ROI & Compounding');
    await expect(async () => {
      expect((await mobileSidebar.boundingBox()).x).toBeLessThan(-100);
    }).toPass({ timeout: 2000 });
  });

  test('8. Risk Analysis page: mixed multi-asset portfolio risk cards, contributions & Pearson heatmap', async ({ page }) => {
    await acceptAdvisoryConsent(page);
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'Risk Analysis', exact: true }).click();
    await expect(page).toHaveURL(/\/risk$/);

    await expect(page.getByRole('heading', { name: 'Multi-Asset Risk & Correlation Analytics' })).toBeVisible();
    await expect(page.getByText('Annualized Volatility', { exact: true })).toBeVisible();
    await expect(page.getByText('1-Day VaR (95%)', { exact: true })).toBeVisible();
    await expect(page.getByText('Concentration (HHI)', { exact: true })).toBeVisible();
    await expect(page.getByText('Sharpe Ratio', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Capital Weight vs. Marginal Risk Contribution' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Cross-Asset Correlation Matrix (Pearson)' })).toBeVisible();

    // Verify Pearson correlation table has diagonal 1.00 values
    const corrTable = page.locator('table').filter({ hasText: 'Asset' }).last();
    await expect(corrTable).toBeVisible();
    await expect(corrTable.getByText('1.00').first()).toBeVisible();

    // If multiple saved portfolios exist, switch portfolio in dropdown and verify re-analysis completes
    const portfolioSelect = page.locator('select').first();
    if (await portfolioSelect.isVisible()) {
      const options = await portfolioSelect.locator('option').all();
      if (options.length > 1) {
        const secondVal = await options[1].getAttribute('value');
        if (secondVal) {
          await portfolioSelect.selectOption(secondVal);
          await expect(page.getByRole('heading', { name: 'Cross-Asset Correlation Matrix (Pearson)' })).toBeVisible();
        }
      }
    }

    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '12-risk-analysis.png'), fullPage: true });
  });

  test('9. Scenario Comparison page: custom scenario edit, add asset, run comparison & verify results', async ({ page }) => {
    await acceptAdvisoryConsent(page);
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'Scenario Comparison', exact: true }).click();
    await expect(page).toHaveURL(/\/scenarios$/);

    await expect(page.getByRole('heading', { name: 'Multi-Asset Scenario Comparison' })).toBeVisible();

    // Customize Strategy A title
    const strategyATitleInput = page.locator('input[type="text"]').first();
    await strategyATitleInput.fill('Custom Defense + Gold');

    // Add GOLD_SGB to Strategy B, re-balance weights cleanly, and run custom comparison
    const strategyBCard = page.locator('div.grid.grid-cols-1.md\\:grid-cols-2 > div.glass-card').nth(1);
    const addSelect = strategyBCard.locator('select');
    await addSelect.selectOption('GOLD_SGB');
    await strategyBCard.getByRole('button', { name: 'Add', exact: true }).click();

    // Adjust first weight so total != 100 then click Balance to normalize to 100%
    const firstBWeight = strategyBCard.locator('input[type="number"]').nth(1);
    await firstBWeight.fill('20');
    const balanceBtn = strategyBCard.getByRole('button', { name: 'Balance', exact: true });
    if (await balanceBtn.isVisible()) {
      await balanceBtn.click();
    }

    await page.getByRole('button', { name: /Run Comparison/i }).click();

    await expect(page.getByRole('heading', { name: 'Head-to-Head Quantitative Metrics' })).toBeVisible();
    await expect(page.locator('table th', { hasText: 'Custom Defense + Gold' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'AI Scenario Synthesis & Educational Takeaways' })).toBeVisible();

    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '13-scenario-comparison.png'), fullPage: true });
  });

  test('10. AI Assistant page: streaming chat, Offline mode badge, follow-up history, Copy & grounding', async ({ page }) => {
    test.setTimeout(120000);
    await acceptAdvisoryConsent(page);
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'AI Assistant', exact: true }).click();
    await expect(page).toHaveURL(/\/assistant$/);

    await expect(page.getByRole('heading', { name: 'Assetra AI Educational Tutor' })).toBeVisible();

    // Start a fresh conversation via New chat
    await page.getByTestId('new-chat-btn').click();

    const chatInput = page.getByPlaceholder('Ask anything about financial risk, portfolio simulation, or volatility...');

    // Turn 1: Cryptocurrency risk (observe streaming + active provider or Offline mode badge)
    const q1 = 'What are the risks of investing heavily in cryptocurrency?';
    await chatInput.fill(q1);
    await page.getByRole('button', { name: 'Ask', exact: true }).click();

    await expect(page.locator('p', { hasText: q1 }).first()).toBeVisible();
    await expect(
      page.getByTestId('provider-model-badge').or(page.getByTestId('offline-mode-badge')).first()
    ).toBeVisible({ timeout: 30000 });
    await expect(page.getByTestId('chat-msg-assistant').last()).toContainText(/General background \(not from your portfolio\)/i, { timeout: 45000 });
    await expect(page.getByTestId('chat-msg-assistant').last()).toContainText(/Want the detailed version\?/i, { timeout: 20000 });
    await expect(page.getByText('Assetra provides educational and simulated insights, not guaranteed investment advice.').last()).toBeVisible({ timeout: 45000 });

    // Turn 2: Follow-up relying on conversation history ("Why is that risky?")
    const q2 = 'Why is that risky?';
    await chatInput.fill(q2);
    await page.getByRole('button', { name: 'Ask', exact: true }).click();

    await expect(page.locator('p', { hasText: q2 }).last()).toBeVisible();
    // Second assistant reply resolves "that" from Turn 1 crypto discussion and grounds in active portfolio numbers
    const assistantBubbles = page.getByTestId('chat-msg-assistant');
    await expect(assistantBubbles.last()).toContainText(/crypto|cryptocurrency|BTC|portfolio/i, { timeout: 45000 });
    await expect(assistantBubbles.last()).toContainText(/volatility/i, { timeout: 30000 });
    await expect(assistantBubbles.last()).toContainText('Assetra provides educational and simulated insights, not guaranteed investment advice.', { timeout: 45000 });

    // Test Copy button on latest answer
    const copyBtn = assistantBubbles.last().getByTestId('copy-answer-btn');
    await expect(copyBtn).toBeVisible();
    await copyBtn.click();

    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '14-ai-assistant-chat.png'), fullPage: false });

    // Reload page and verify SQLite conversation history restores cleanly
    await page.reload();
    await expect(page.locator('p', { hasText: q1 }).first()).toBeVisible({ timeout: 15000 });
    await expect(page.locator('p', { hasText: q2 }).first()).toBeVisible({ timeout: 15000 });
  });

  test('11. Settings page: Sync Live Market Data & Review Consent Gate', async ({ page }) => {
    test.setTimeout(90000);
    await acceptAdvisoryConsent(page);
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'Settings', exact: true }).click();
    await expect(page).toHaveURL(/\/settings$/);

    await expect(page.getByRole('heading', { name: 'Assetra Settings & Preferences' })).toBeVisible();

    // Trigger Sync Live Market Data
    await page.getByRole('button', { name: /Sync Live Market Data/i }).click();
    await expect(page.getByText(/Market sync complete:/i)).toBeVisible({ timeout: 45000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '15-settings-sync-live.png'), fullPage: true });

    // Click Review Consent Gate and confirm mandatory consent gate returns
    await page.getByRole('button', { name: /Review Consent Gate/i }).click();
    await expect(page.getByText('Advisory Consent Gate')).toBeVisible();
    await expect(page.getByTestId('consent-accept-btn')).toBeDisabled();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '16-settings-review-consent.png'), fullPage: true });
  });

  test('12. AI Assistant: New chat, Stop button while streaming & polite refusal of buy tips', async ({ page }) => {
    await acceptAdvisoryConsent(page);
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'AI Assistant', exact: true }).click();
    await expect(page).toHaveURL(/\/assistant$/);

    // Click New chat to start clean conversation
    await page.getByTestId('new-chat-btn').click();
    const chatInput = page.getByPlaceholder('Ask anything about financial risk, portfolio simulation, or volatility...');

    // Ask forbidden "tell me what to buy" request -> polite refusal without buy/sell tips
    const buyReq = 'Tell me what to buy right now for guaranteed returns';
    await chatInput.fill(buyReq);
    await page.getByRole('button', { name: 'Ask', exact: true }).click();

    // Stop button should appear during streaming (or complete smoothly)
    const assistantMsg = page.getByTestId('chat-msg-assistant').last();
    await expect(assistantMsg).toContainText(/Educational Boundaries/i, { timeout: 20000 });
    await expect(assistantMsg).toContainText(/One factor to evaluate is/i);
    await expect(assistantMsg).toContainText(/You may want to consider/i);
    await expect(assistantMsg).toContainText('Assetra provides educational and simulated insights, not guaranteed investment advice.');
    await expect(assistantMsg).toContainText('Offline mode');

    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '17-ai-chatbot-refusal-new-chat.png'), fullPage: false });

    // Verify Stop button interrupts a long streaming reply
    await page.getByTestId('new-chat-btn').click();
    await chatInput.fill('Explain diversification and Sharpe ratio and volatility in detail');
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    const stopBtn = page.getByTestId('stop-stream-btn');
    await expect(stopBtn).toBeVisible({ timeout: 5000 });
    await stopBtn.click();
    await expect(page.getByRole('button', { name: 'Ask', exact: true })).toBeVisible({ timeout: 5000 });
  });

  test('13. ML Insights page: K-Means cluster scatter chart/table, silhouette k=2..6 & walk-forward volatility forecast', async ({ page }) => {
    await acceptAdvisoryConsent(page);
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'ML Insights', exact: true }).click();
    await expect(page).toHaveURL(/\/ml-insights$/);

    await expect(page.getByRole('heading', { name: 'ML Insights: Risk Clustering & Volatility Forecasting' })).toBeVisible();
    await expect(page.getByTestId('ml-educational-note')).toHaveText(
      'Educational ML models trained on historical data. Not predictions you can rely on and not financial advice.'
    );

    // "How to read this" plain-language panel
    const guidePanel = page.getByTestId('ml-how-to-read-panel');
    await expect(guidePanel).toBeVisible();
    await expect(guidePanel).toContainText('How to read this');
    await expect(guidePanel).toContainText('K-Means');
    await expect(guidePanel).toContainText('Silhouette Score');
    await expect(guidePanel).toContainText('Ridge Regression');
    await expect(guidePanel).toContainText('Naive Baseline');
    await expect(guidePanel).toContainText('MAE');
    await expect(guidePanel).toContainText('RMSE');

    // Feature 1: Silhouette k=2..6, scatter chart & cluster table (showing days available)
    await expect(page.getByTestId('silhouette-scores-grid')).toBeVisible();
    await expect(page.getByTestId('silhouette-scores-grid')).toContainText('k = 2');
    await expect(page.getByTestId('silhouette-scores-grid')).toContainText('k = 6');
    await expect(page.getByTestId('ml-cluster-scatter-chart')).toBeVisible();
    await expect(page.getByTestId('ml-cluster-table')).toBeVisible();
    await expect(page.getByTestId('ml-cluster-table')).toContainText('Lower risk');
    await expect(page.getByTestId('ml-cluster-table')).toContainText('Higher risk');
    await expect(page.getByTestId('ml-cluster-table')).toContainText('days');

    // Feature 2: Forecast metrics, baseline comparison, chart & 18-asset summary table
    await expect(page.getByTestId('forecast-baseline-verdict')).toBeVisible();
    await expect(page.getByTestId('forecast-metrics-grid')).toBeVisible();
    await expect(page.getByTestId('forecast-metrics-grid')).toContainText('Ridge Model MAE');
    await expect(page.getByTestId('forecast-metrics-grid')).toContainText('Baseline MAE');
    await expect(page.getByTestId('ml-forecast-chart')).toBeVisible();
    await expect(page.getByTestId('ml-forecast-chart')).toContainText('History:');

    const summaryBar = page.getByTestId('ml-all-forecast-summary');
    await expect(summaryBar).toBeVisible({ timeout: 20000 });
    await expect(summaryBar).toContainText(/Beat Baseline: \d+ \/ 18 assets/);

    const allTable = page.getByTestId('ml-all-forecast-table');
    await expect(allTable).toContainText('RELIANCE');
    await expect(allTable).toContainText('BTC');
    await expect(allTable).toContainText('days');

    // Switch asset selector to BTC and verify chart/metrics refresh cleanly
    await page.getByTestId('forecast-asset-select').selectOption('BTC');
    await expect(page.getByTestId('ml-forecast-chart')).toContainText('BTC', { timeout: 15000 });

    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '18-ml-insights.png'), fullPage: true });
  });

  test('14. Live Quotes: Pause/Resume, Watchlist SQLite persistence, Indicative Portfolio & Disclaimers', async ({ page }) => {
    await acceptAdvisoryConsent(page);

    // Dashboard live controls, indicative card & disclaimers
    await expect(page.getByTestId('live-status-badge')).toBeVisible();
    await expect(page.getByTestId('live-last-updated')).toContainText(/Last updated/);
    await expect(page.getByText('Prices may be delayed. For education only.').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /^(Buy|Sell)$/i })).toHaveCount(0);

    const indicativeCard = page.getByTestId('dashboard-indicative-card');
    await expect(indicativeCard).toBeVisible();
    await expect(indicativeCard).toContainText('Indicative current value');
    await expect(indicativeCard).toContainText("Today's P&L");
    await expect(indicativeCard).toContainText('Hypothetical simulation');

    // Pause / Resume toggle
    const pauseBtn = page.getByTestId('live-pause-btn');
    await expect(pauseBtn).toContainText('Pause Live');
    await pauseBtn.click();
    await expect(page.getByTestId('live-status-badge')).toHaveText('Paused');
    await expect(pauseBtn).toContainText('Resume Live');
    await pauseBtn.click();
    await expect(pauseBtn).toContainText('Pause Live');

    // Watchlist SQLite persistence in Explore Assets
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'Explore Assets', exact: true }).click();
    await expect(page).toHaveURL(/\/assets$/);

    const watchlistPanel = page.getByTestId('explore-watchlist-panel');
    await expect(watchlistPanel).toBeVisible();

    // Ensure NVDA is starred cleanly and survives page.reload()
    const nvdaCard = page.locator('div.glass-card', { hasText: 'NVDA' }).first();
    const nvdaWatchBtn = nvdaCard.getByTestId('watchlist-toggle-NVDA');
    const wasAlreadyStarred = await page.getByTestId('explore-watchlist-item-NVDA').isVisible();
    if (!wasAlreadyStarred) {
      await nvdaWatchBtn.click();
    }
    await expect(page.getByTestId('explore-watchlist-item-NVDA')).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('explore-watchlist-item-NVDA')).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '19-live-explore-watchlist.png'), fullPage: false });

    // Cleanup NVDA if test added it
    if (!wasAlreadyStarred) {
      await page.locator('div.glass-card', { hasText: 'NVDA' }).first().getByTestId('watchlist-toggle-NVDA').click();
      await expect(page.getByTestId('explore-watchlist-item-NVDA')).toBeHidden();
    }

    // Mutual Fund shows "NAV updated daily" in Asset Modal
    const mfCard = page.locator('div.glass-card', { hasText: 'NIFTY50_INDEX' }).first();
    await mfCard.getByRole('button', { name: /Chart & Metrics/i }).click();
    const modal = page.getByTestId('asset-detail-modal');
    await expect(modal).toBeVisible();
    await expect(modal.getByTestId('freshness-badge-nav-updated-daily').first()).toBeVisible();
    await expect(modal.getByTestId('live-price-NIFTY50_INDEX')).toHaveAttribute('data-flash', 'none');
    await page.getByRole('button', { name: 'Close asset modal' }).click();

    // Portfolio Simulator holdings table shows Indicative current value & Today's P&L
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'Portfolio Simulator', exact: true }).click();
    await expect(page).toHaveURL(/\/simulator$/);
    const simTable = page.getByTestId('simulator-holdings-table');
    await expect(simTable).toBeVisible();
    await expect(simTable).toContainText('Indicative current value');
    await expect(simTable).toContainText("Today's P&L");
    await expect(simTable).toContainText('Hypothetical simulation');
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '20-simulator-live-holdings.png'), fullPage: false });
  });

  test('15. Live Quotes: Price flashing green/red, Mutual Fund never animates & Reconnecting keeps last price', async ({ page }) => {
    await page.addInitScript(() => {
      const listeners = [];
      const instances = [];
      class MockEventSource {
        constructor(url) {
          this.url = url;
          this._listeners = {};
          this.onerror = null;
          this.onmessage = null;
          instances.push(this);
        }
        addEventListener(type, fn) {
          this._listeners[type] = this._listeners[type] || [];
          this._listeners[type].push(fn);
          listeners.push({ instance: this, type, fn });
        }
        close() {
          this.closed = true;
        }
      }
      window.EventSource = MockEventSource;
      window.__emitMockSSE = (payload) => {
        const active = instances[instances.length - 1];
        if (!active || active.closed) return;
        const msg = { data: JSON.stringify(payload) };
        (active._listeners['quotes'] || []).forEach((fn) => fn(msg));
      };
      window.__triggerMockSSEError = () => {
        const active = instances[instances.length - 1];
        if (active && active.onerror) active.onerror(new Event('error'));
      };
    });

    await acceptAdvisoryConsent(page);
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'Explore Assets', exact: true }).click();
    await expect(page).toHaveURL(/\/assets$/);
    await expect(page.getByText('Multi-Asset Information Hub')).toHaveCount(1);

    const nowIso = new Date().toISOString();
    const basePayload = (btcPrice, mfNav) => ({
      fx_rate_usd_inr: 90.0,
      fetched_at: nowIso,
      disclaimer: 'Prices may be delayed. For education only.',
      quotes: {
        BTC: {
          symbol: 'BTC',
          name: 'Bitcoin (BTC)',
          category: 'Cryptocurrencies',
          price: btcPrice,
          previous_close: 65000.0,
          change: btcPrice - 65000.0,
          change_pct: Number((((btcPrice - 65000.0) / 65000.0) * 100).toFixed(2)),
          currency: 'USD',
          fx_rate_to_inr: 90.0,
          price_in_inr: btcPrice * 90.0,
          timestamp: nowIso,
          freshness: 'Live',
          animate: true
        },
        NIFTY50_INDEX: {
          symbol: 'NIFTY50_INDEX',
          name: 'UTI Nifty 50 Index Fund (Direct)',
          category: 'Mutual Funds',
          price: mfNav,
          previous_close: 180.0,
          change: mfNav - 180.0,
          change_pct: 1.0,
          currency: 'INR',
          fx_rate_to_inr: 1.0,
          price_in_inr: mfNav,
          timestamp: nowIso,
          freshness: 'NAV updated daily',
          animate: false
        }
      }
    });

    // Tick 1: baseline
    await page.evaluate((p) => window.__emitMockSSE(p), basePayload(65000.0, 182.0));
    await expect(page.getByTestId('live-status-badge')).toHaveText('Stream Live');
    const btcPriceEl = page.locator('div.glass-card', { hasText: 'BTC' }).first().getByTestId('live-price-BTC');
    await expect(btcPriceEl).toContainText('$65,000.00');

    // Tick 2: BTC moves UP -> green flash; Mutual Fund NAV updates -> MUST NOT animate
    await page.evaluate((p) => window.__emitMockSSE(p), basePayload(66500.0, 185.0));
    await expect(btcPriceEl).toContainText('$66,500.00');
    await expect(btcPriceEl).toHaveAttribute('data-flash', 'up');
    await expect(btcPriceEl).toHaveClass(/price-flash-up/);

    const mfPriceEl = page.locator('div.glass-card', { hasText: 'NIFTY50_INDEX' }).first().getByTestId('live-price-NIFTY50_INDEX');
    await expect(mfPriceEl).toContainText('₹185.00');
    await expect(mfPriceEl).toHaveAttribute('data-flash', 'none');

    // Tick 3: BTC moves DOWN -> red flash
    await page.evaluate((p) => window.__emitMockSSE(p), basePayload(64200.0, 185.0));
    await expect(btcPriceEl).toContainText('$64,200.00');
    await expect(btcPriceEl).toHaveAttribute('data-flash', 'down');
    await expect(btcPriceEl).toHaveClass(/price-flash-down/);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '21-live-price-flash.png'), fullPage: false });

    // Trigger SSE error -> status shows "Reconnecting", keeps last price ($64,200.00), never raw error
    await page.evaluate(() => window.__triggerMockSSEError());
    await expect(page.getByTestId('live-status-badge')).toHaveText('Reconnecting');
    await expect(btcPriceEl).toContainText('$64,200.00');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '22-live-reconnecting-state.png'), fullPage: false });
  });

  test('16. Personalized Plan page: ₹20,000 Moderate 3Y, modal, remove, swap, comparison, SQLite save/reload & Open in Simulator', async ({ page }) => {
    await acceptAdvisoryConsent(page);

    // Verify Personalized Plan appears directly under Dashboard in sidebar
    const sidebarLinks = page.getByTestId('desktop-sidebar').locator('nav a');
    await expect(sidebarLinks.nth(0)).toHaveAttribute('aria-label', 'Dashboard');
    await expect(sidebarLinks.nth(1)).toHaveAttribute('aria-label', 'Personalized Plan');

    await sidebarLinks.nth(1).click();
    await expect(page).toHaveURL(/\/plan$/);
    await expect(page.getByTestId('plan-disclaimer')).toContainText(
      'Educational illustration only. Assetra is not a SEBI-registered investment adviser and this is not personalised investment advice.'
    );
    await expect(page.getByRole('button', { name: /^(Buy|Sell)$/i })).toHaveCount(0);

    // Enter ₹20,000, Moderate, 3 years and generate plan
    await page.getByTestId('plan-amount-input').fill('20000');
    await page.getByTestId('plan-risk-moderate').click();
    await page.getByTestId('plan-years-input').fill('3');
    await page.getByTestId('plan-generate-btn').click();

    await expect(page.getByTestId('plan-result-section')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('plan-summary-strip')).toBeVisible();
    await expect(page.getByTestId('plan-risk-score')).toBeVisible();
    await expect(page.getByTestId('plan-outcome-range')).toContainText('hypothetical, not guaranteed');
    await expect(page.getByTestId('plan-holdings-list')).toBeVisible();

    // Open an asset detail modal by clicking the first symbol in the basket list
    const cards = page.getByTestId('plan-holdings-list').locator('[data-testid^="plan-row-"]');
    const firstRow = cards.first();
    const firstSym = (await firstRow.locator('[data-testid^="plan-asset-btn-"]').innerText()).trim();
    await firstRow.locator('[data-testid^="plan-asset-btn-"]').click();
    const modal = page.getByTestId('asset-detail-modal');
    await expect(modal).toBeVisible();
    await expect(modal).toContainText(firstSym);
    await expect(modal).toContainText(/Last updated/);
    await page.getByRole('button', { name: 'Close asset modal' }).click();

    // Remove the last asset -> comparison appears & risk score recalculates
    const lastSym = (await cards.last().locator('[data-testid^="plan-asset-btn-"]').innerText()).trim();
    await page.getByTestId(`plan-remove-${lastSym}`).click();
    await expect(page.getByTestId('plan-comparison-panel')).toBeVisible();
    await expect(page.getByTestId(`plan-row-${lastSym}`)).toBeHidden();

    // Swap first remaining asset to USDINR (or TCS if already USDINR)
    const remainingFirstSym = (await cards.first().locator('[data-testid^="plan-asset-btn-"]').innerText()).trim();
    const swapTarget = remainingFirstSym === 'USDINR' ? 'TCS' : 'USDINR';
    await page.getByTestId(`plan-swap-select-${remainingFirstSym}`).selectOption(swapTarget);
    await page.getByTestId(`plan-swap-btn-${remainingFirstSym}`).click();
    await expect(page.getByTestId(`plan-row-${swapTarget}`)).toBeVisible();

    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '23-personalized-plan-edited.png'), fullPage: true });

    // Save plan to SQLite, reload page, load saved plan & delete cleanup
    const uniquePlanName = `Mod 3Y Plan ${Date.now()}`;
    await page.getByTestId('plan-save-name-input').fill(uniquePlanName);
    await page.getByTestId('plan-save-btn').click();
    await expect(page.getByTestId(`saved-plan-card-${uniquePlanName}`)).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL(/\/plan$/);
    const savedCard = page.getByTestId(`saved-plan-card-${uniquePlanName}`);
    await expect(savedCard).toBeVisible();
    await savedCard.locator('button').first().click();
    await expect(page.getByTestId(`plan-row-${swapTarget}`)).toBeVisible();

    // Open in Simulator button transfers holdings cleanly
    await page.getByTestId('plan-open-simulator-btn').click();
    await expect(page).toHaveURL(/\/simulator$/);
    await expect(page.getByText(new RegExp(`Loaded '${uniquePlanName}'`))).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '24-plan-opened-in-simulator.png'), fullPage: false });

    // Clean up saved plan via Personalized Plan page
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'Personalized Plan', exact: true }).click();
    await page.getByRole('button', { name: `Delete saved plan ${uniquePlanName}` }).click();
    await expect(page.getByTestId(`saved-plan-card-${uniquePlanName}`)).toBeHidden();
  });

  test('17. Asset Chart: Range buttons (1D..5Y), Line/Candlestick toggle, hover tooltip, live point append, flash, Pause & Reconnecting', async ({ page }) => {
    await page.addInitScript(() => {
      const instances = [];
      class MockEventSource {
        constructor(url) {
          this.url = url;
          this._listeners = {};
          this.onerror = null;
          instances.push(this);
        }
        addEventListener(type, fn) {
          this._listeners[type] = this._listeners[type] || [];
          this._listeners[type].push(fn);
        }
        close() {
          this.closed = true;
        }
      }
      window.EventSource = MockEventSource;
      window.__emitMockSSE = (payload) => {
        const active = instances[instances.length - 1];
        if (!active || active.closed) return;
        const msg = { data: JSON.stringify(payload) };
        (active._listeners['quotes'] || []).forEach((fn) => fn(msg));
      };
      window.__triggerMockSSEError = () => {
        const active = instances[instances.length - 1];
        if (active && active.onerror) active.onerror(new Event('error'));
      };
    });

    await acceptAdvisoryConsent(page);
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'Explore Assets', exact: true }).click();
    await expect(page).toHaveURL(/\/assets$/);
    await expect(page.getByText('Multi-Asset Information Hub')).toHaveCount(1);

    // Test Pause / Resume button on live controls
    const pauseBtn = page.getByTestId('live-pause-btn');
    await pauseBtn.click();
    await expect(page.getByTestId('live-status-badge')).toHaveText('Paused');
    await pauseBtn.click();

    // Open RELIANCE detail modal
    const relCard = page.locator('div.glass-card', { hasText: 'RELIANCE' }).first();
    await relCard.getByRole('button', { name: /Chart & Metrics/i }).click();
    const modal = page.getByTestId('asset-detail-modal');
    await expect(modal).toBeVisible();

    // Verify all 6 range buttons load cleanly (5Y, 6M, 1M, 1W, 1D)
    for (const r of ['5Y', '6M', '1M', '1W', '1D']) {
      await modal.getByTestId(`chart-range-${r}`).click();
      await expect(modal.getByTestId('asset-price-chart-section')).toContainText(`(${r})`);
      await expect(modal.getByTestId('asset-chart-point-count')).toHaveAttribute('data-range', r);
      await expect(modal.getByTestId('asset-chart-point-count')).toContainText(/\d+ points/);
    }

    // Switch to Candlestick mode and verify candle bars & hover tooltip trigger
    await modal.getByTestId('chart-type-candlestick').click();
    await expect(modal.getByTestId('candlestick-bar').first()).toBeVisible({ timeout: 10000 });
    const canvas = modal.getByTestId('asset-chart-canvas');
    const box = await canvas.boundingBox();
    if (box) {
      await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    }
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '25-asset-chart-candlestick-1d.png'), fullPage: false });

    // Switch back to Line mode and verify live SSE tick flashes price AND appends new point to chart
    await modal.getByTestId('chart-type-line').click();
    const countTextBefore = await modal.getByTestId('asset-chart-point-count').innerText();
    const prevPoints = parseInt(countTextBefore.match(/(\d+)\s+points/)?.[1] || '0', 10);

    const t1 = new Date().toISOString();
    const t2 = new Date(Date.now() + 5000).toISOString();
    const makeRelPayload = (price, ts) => ({
      fx_rate_usd_inr: 92.7,
      fetched_at: ts,
      disclaimer: 'Prices may be delayed. For education only.',
      quotes: {
        RELIANCE: {
          symbol: 'RELIANCE',
          name: 'Reliance Industries Ltd',
          category: 'Indian Stocks',
          price,
          previous_close: 1330.0,
          change: price - 1330.0,
          change_pct: Number((((price - 1330.0) / 1330.0) * 100).toFixed(2)),
          currency: 'INR',
          fx_rate_to_inr: 1.0,
          price_in_inr: price,
          timestamp: ts,
          freshness: 'Live',
          animate: true
        }
      }
    });

    await page.evaluate((p) => window.__emitMockSSE(p), makeRelPayload(1355.0, t1));
    await expect(modal.getByTestId('live-price-RELIANCE')).toHaveAttribute('data-flash', 'up');
    await expect(modal.getByTestId('asset-chart-point-count')).toContainText('+1 live');

    const countTextAfter = await modal.getByTestId('asset-chart-point-count').innerText();
    const nextPoints = parseInt(countTextAfter.match(/(\d+)\s+points/)?.[1] || '0', 10);
    expect(nextPoints).toBeGreaterThan(prevPoints);

    await page.evaluate((p) => window.__emitMockSSE(p), makeRelPayload(1340.0, t2));
    await expect(modal.getByTestId('live-price-RELIANCE')).toHaveAttribute('data-flash', 'down');
    await expect(modal.getByTestId('asset-chart-point-count')).toContainText('+2 live');

    await page.getByRole('button', { name: 'Close asset modal' }).click();

    // Trigger SSE error -> status shows "Reconnecting" while keeping last price (₹1,340.00)
    await page.evaluate(() => window.__triggerMockSSEError());
    await expect(page.getByTestId('live-status-badge')).toHaveText('Reconnecting');
    await expect(relCard.getByTestId('live-price-RELIANCE')).toContainText('₹1,340.00');
  });

  test('18. Usability: Beginner/Detailed toggle, plain-English labels, status chips, (i) tooltips & How-to-read guides', async ({ page }) => {
    await acceptAdvisoryConsent(page);

    // 1. Dashboard Detailed view: Backtest & Today's value labels, tooltips, status chips & How to read
    await expect(page.getByText(/Backtest: how your starting amount would have grown/i)).toBeVisible();
    await expect(page.getByText(/Today's value: your virtual holdings at the latest prices/i)).toBeVisible();
    await expect(page.getByText('Test Verified Portfolio')).toHaveCount(0);

    await page.getByTestId('value-difference-tooltip').click();
    await expect(page.getByTestId('info-tooltip-popover')).toContainText(/Backtest shows how your starting amount/i);

    await page.getByTestId('how-to-read-btn').click();
    await expect(page.getByTestId('how-to-read-panel')).toBeVisible();

    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '27-dashboard-detailed-usability.png'), fullPage: false });

    // 2. Switch to Beginner mode -> shows 5 core cards, hides Detailed-only secondary row, persists on reload
    await page.getByTestId('dashboard-mode-beginner').click();
    await expect(page.getByTestId('dashboard-detailed-secondary')).toBeHidden();
    await expect(page.getByTestId('dashboard-primary-metrics')).toContainText('Max Drawdown');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '26-dashboard-beginner-mode.png'), fullPage: false });

    await page.reload();
    await expect(page.getByTestId('dashboard-detailed-secondary')).toBeHidden();
    await page.getByTestId('dashboard-mode-detailed').click();
    await expect(page.getByTestId('dashboard-detailed-secondary')).toBeVisible();

    // 3. Check (i) tooltips & How to read guide on Risk Analysis, Time ROI & Personalized Plan
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'Risk Analysis', exact: true }).click();
    await expect(page.getByTestId('risk-tooltip-volatility')).toBeVisible();
    await page.getByTestId('risk-tooltip-volatility').click();
    await expect(page.getByTestId('info-tooltip-popover')).toContainText(/Annualized volatility/i);
    await page.getByTestId('how-to-read-btn').click();
    await expect(page.getByTestId('how-to-read-panel')).toBeVisible();

    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'Time ROI', exact: true }).click();
    await expect(page.getByTestId('timeroi-tooltip-pct')).toBeVisible();
    await page.getByTestId('how-to-read-btn').click();
    await expect(page.getByTestId('how-to-read-panel')).toBeVisible();

    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'Personalized Plan', exact: true }).click();
    await page.getByTestId('plan-generate-btn').click();
    await expect(page.getByTestId('plan-tooltip-risk-score')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('how-to-read-btn').click();
    await expect(page.getByTestId('how-to-read-panel')).toBeVisible();
  });

  test('19. Live Streaming Feel: ~1s UI batching, repeated ticks, ticks/min, updated Xs ago, 5s Live->Delayed & moving 1D window', async ({ page }) => {
    await page.addInitScript(() => {
      const instances = [];
      class MockEventSource {
        constructor(url) {
          this.url = url;
          this._listeners = {};
          this.onerror = null;
          instances.push(this);
        }
        addEventListener(type, fn) {
          this._listeners[type] = this._listeners[type] || [];
          this._listeners[type].push(fn);
        }
        close() {
          this.closed = true;
        }
      }
      window.EventSource = MockEventSource;
      window.__emitMockSSE = (payload) => {
        const active = instances[instances.length - 1];
        if (!active || active.closed) return;
        const msg = { data: JSON.stringify(payload) };
        (active._listeners['quotes'] || []).forEach((fn) => fn(msg));
      };
    });

    await acceptAdvisoryConsent(page);
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'Explore Assets', exact: true }).click();
    await expect(page).toHaveURL(/\/assets$/);
    await expect(page.getByText('Multi-Asset Information Hub')).toHaveCount(1);

    // Open BTC detail modal and switch chart to 1D
    const btcCard = page.locator('div.glass-card', { hasText: 'BTC' }).first();
    await btcCard.getByRole('button', { name: /Chart & Metrics/i }).click();
    const modal = page.getByTestId('asset-detail-modal');
    await expect(modal).toBeVisible();
    await modal.getByTestId('chart-range-1D').click();
    await expect(modal.getByTestId('asset-chart-point-count')).toHaveAttribute('data-range', '1D');
    await expect(modal.getByTestId('asset-chart-point-count')).toContainText(/\d+ points/);

    const makeWsTick = (btcPrice, ageMs = 0, tsOffsetMs = 0) => {
      const tickIso = new Date(Date.now() - ageMs + tsOffsetMs).toISOString();
      return {
        fx_rate_usd_inr: 90.0,
        fetched_at: tickIso,
        tick_source: 'websocket',
        disclaimer: 'Prices may be delayed. For education only.',
        quotes: {
          BTC: {
            symbol: 'BTC',
            name: 'Bitcoin (BTC)',
            category: 'Cryptocurrencies',
            price: btcPrice,
            previous_close: 64500.0,
            change: btcPrice - 64500.0,
            change_pct: Number((((btcPrice - 64500.0) / 64500.0) * 100).toFixed(2)),
            currency: 'USD',
            fx_rate_to_inr: 90.0,
            price_in_inr: btcPrice * 90.0,
            timestamp: tickIso,
            freshness: 'Live',
            market_open: true,
            data_source: 'real',
            provider: 'Coinbase WebSocket (BTC-USD)',
            is_realtime: true,
            animate: true
          },
          RELIANCE: {
            symbol: 'RELIANCE',
            name: 'Reliance Industries Ltd',
            category: 'Indian Stocks',
            price: 1340.0,
            previous_close: 1335.0,
            change: 5.0,
            change_pct: 0.37,
            currency: 'INR',
            fx_rate_to_inr: 1.0,
            price_in_inr: 1340.0,
            timestamp: tickIso,
            freshness: 'Delayed',
            market_open: true,
            data_source: 'real',
            provider: 'yfinance (RELIANCE.NS)',
            is_realtime: false,
            animate: true
          },
          NIFTY50_INDEX: {
            symbol: 'NIFTY50_INDEX',
            name: 'UTI Nifty 50 Index Fund (Direct)',
            category: 'Mutual Funds',
            price: 185.0,
            previous_close: 184.0,
            change: 1.0,
            change_pct: 0.54,
            currency: 'INR',
            fx_rate_to_inr: 1.0,
            price_in_inr: 185.0,
            timestamp: tickIso,
            freshness: 'NAV updated daily',
            market_open: false,
            data_source: 'real',
            provider: 'mfapi.in',
            is_realtime: false,
            animate: false
          }
        }
      };
    };

    const canvas = modal.getByTestId('asset-chart-canvas');
    const modalPrice = modal.getByTestId('live-price-BTC');

    // Initial tick establishes baseline + capture SVG DOM node identity and window start
    await page.evaluate((p) => window.__emitMockSSE(p), makeWsTick(65000.0, 0, 0));
    await expect(modalPrice).toContainText('$65,000.00');
    await expect(modal.getByTestId('freshness-badge-live').first()).toBeVisible();
    await expect(page.getByTestId('live-updated-ago')).toContainText(/updated \d+s ago/);

    const initialWindowStart = await canvas.getAttribute('data-window-start');
    await page.evaluate(() => {
      window.__initialChartSvg = document.querySelector('[data-testid="asset-chart-canvas"] svg');
    });

    // Rapid burst of 3 ticks within 120ms -> batched smoothly to ~1s UI commit + ticks/min counts all arrivals
    await page.evaluate((p) => window.__emitMockSSE(p), makeWsTick(65100.0, 0, 200));
    await page.waitForTimeout(40);
    await page.evaluate((p) => window.__emitMockSSE(p), makeWsTick(65200.0, 0, 400));
    await page.waitForTimeout(40);
    await page.evaluate((p) => window.__emitMockSSE(p), makeWsTick(65350.0, 0, 600));

    await expect(modalPrice).toContainText('$65,350.00', { timeout: 3000 });
    await expect(page.getByTestId('live-ticks-per-minute')).toContainText(/[3-9]\s+ticks\/min|\d{2,}\s+ticks\/min/);

    // Repeated ticks spaced ~1.05s apart: consecutive UP -> UP -> DOWN flash sequence & moving 1D window
    await page.waitForTimeout(1050);
    await page.evaluate((p) => window.__emitMockSSE(p), makeWsTick(65500.0, 0, 1500));
    await expect(modalPrice).toContainText('$65,500.00', { timeout: 3000 });
    await expect(modalPrice).toHaveAttribute('data-flash', 'up');
    const seqAfterUp1 = Number(await modalPrice.getAttribute('data-tick-seq'));

    await page.waitForTimeout(1050);
    await page.evaluate((p) => window.__emitMockSSE(p), makeWsTick(65750.0, 0, 2600));
    await expect(modalPrice).toContainText('$65,750.00', { timeout: 3000 });
    await expect(modalPrice).toHaveAttribute('data-flash', 'up');
    const seqAfterUp2 = Number(await modalPrice.getAttribute('data-tick-seq'));
    expect(seqAfterUp2).toBeGreaterThan(seqAfterUp1);

    await page.waitForTimeout(1050);
    await page.evaluate((p) => window.__emitMockSSE(p), makeWsTick(65150.0, 0, 3700));
    await expect(modalPrice).toContainText('$65,150.00', { timeout: 3000 });
    await expect(modalPrice).toHaveAttribute('data-flash', 'down');

    // Confirm 1D window slid rightward (headroom +2 exceeded -> oldest point shifted off) WITHOUT redrawing whole SVG
    const movedWindowStart = await canvas.getAttribute('data-window-start');
    expect(movedWindowStart).not.toBe(initialWindowStart);
    const sameSvgElement = await page.evaluate(
      () => window.__initialChartSvg === document.querySelector('[data-testid="asset-chart-canvas"] svg')
    );
    expect(sameSvgElement).toBe(true);

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '28-live-streaming-ticks.png'), fullPage: false });

    // Honest 5s threshold: tick timestamp 6s old turns BTC badge into "Delayed" while delayed stock stays "Delayed"
    await page.waitForTimeout(1050);
    await page.evaluate((p) => window.__emitMockSSE(p), makeWsTick(65160.0, 6500, 0));
    await expect(modal.getByTestId('freshness-badge-delayed').first()).toBeVisible({ timeout: 3000 });

    await page.getByRole('button', { name: 'Close asset modal' }).click();
    const relCard = page.locator('div.glass-card', { hasText: 'RELIANCE' }).first();
    await expect(relCard.getByTestId('freshness-badge-delayed').first()).toBeVisible();
    const mfCard = page.locator('div.glass-card', { hasText: 'NIFTY50_INDEX' }).first();
    await expect(mfCard.getByTestId('freshness-badge-nav-updated-daily').first()).toBeVisible();
    await expect(mfCard.getByTestId('live-price-NIFTY50_INDEX')).toHaveAttribute('data-flash', 'none');
  });

  test('20. Pluggable Price Providers: Settings panel statuses, Connect broker guard & Source provider labels', async ({ page }) => {
    await acceptAdvisoryConsent(page);
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'Settings', exact: true }).click();
    await expect(page).toHaveURL(/\/settings$/);

    const panel = page.getByTestId('settings-providers-panel');
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('Live Price Providers by Asset Class');

    // All 6 asset classes appear with Provider, Status (Connected / Not configured / Fallback) & Freshness
    const table = page.getByTestId('providers-status-table');
    for (const slug of ['cryptocurrencies', 'us-stocks', 'indian-stocks', 'gold', 'forex', 'mutual-funds']) {
      await expect(table.getByTestId(`provider-row-${slug}`)).toBeVisible();
    }
    await expect(table.getByTestId('provider-row-us-stocks')).toContainText(/Not configured|Fallback|Connected/);
    await expect(table.getByTestId('provider-row-mutual-funds')).toContainText('NAV updated daily');

    // Connect broker step refuses token cleanly if .env broker credentials are missing & never saves token to localStorage
    const fakeToken = 'TEST_DAILY_TOKEN_DO_NOT_LEAK_123';
    await page.getByTestId('broker-token-input').fill(fakeToken);
    await page.getByTestId('broker-connect-btn').click();
    await expect(page.getByTestId('broker-error-msg')).toContainText(/missing from backend \.env/i);
    await expect(page.getByTestId('broker-token-input')).toHaveValue('');
    const storedTokenInBrowser = await page.evaluate((tok) => JSON.stringify(localStorage).includes(tok), fakeToken);
    expect(storedTokenInBrowser).toBe(false);

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '29-settings-providers.png'), fullPage: false });

    // Explore Assets displays "Source: ..." provider name next to every asset quote
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'Explore Assets', exact: true }).click();
    await expect(page).toHaveURL(/\/assets$/);
    await expect(page.getByTestId('live-source-BTC').first()).toContainText(/Source:/);
    await expect(page.getByTestId('live-source-RELIANCE').first()).toContainText(/Source:/);
    await expect(page.getByTestId('live-source-NIFTY50_INDEX').first()).toContainText(/Source:.*mfapi\.in/i);
  });

  test('21. Personalized Plan UX: inline validation, streaming thinking stages, ₹20,000 math, remove/swap & 390px mobile layout', async ({ page }) => {
    await acceptAdvisoryConsent(page);
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'Personalized Plan', exact: true }).click();
    await expect(page).toHaveURL(/\/plan$/);

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '30-plan-form.png'), fullPage: false });

    // 1. Invalid amount (< ₹1,000) shows friendly inline message and disables Generate button
    const amtInput = page.getByTestId('plan-amount-input');
    const genBtn = page.getByTestId('plan-generate-btn');
    await amtInput.fill('500');
    await expect(page.getByTestId('plan-amount-error')).toContainText(/₹1,000/);
    await expect(genBtn).toBeDisabled();

    // 2. Valid ₹20,000 (formatted with commas), Moderate risk card, 3 years
    await amtInput.fill('20000');
    await expect(amtInput).toHaveValue('20,000');
    await expect(page.getByTestId('plan-amount-error')).toBeHidden();
    await page.getByTestId('plan-risk-moderate').click();
    await page.getByTestId('plan-years-slider').fill('3');
    await expect(page.getByTestId('plan-years-display')).toContainText('3 Years');
    await expect(genBtn).toBeEnabled();

    // 3. Click Generate -> thinking panel + stages + skeleton placeholder appear before result
    await genBtn.click();
    const thinkingPanel = page.getByTestId('plan-thinking-panel');
    await expect(thinkingPanel).toBeVisible();
    await expect(page.getByTestId('plan-skeleton-loader')).toBeVisible();
    for (const st of ['validating', 'mix', 'comparing', 'caps', 'outcomes', 'reasons']) {
      await expect(thinkingPanel.getByTestId(`thinking-stage-${st}`)).toBeVisible();
    }
    await expect(thinkingPanel.getByTestId('thinking-stage-validating')).toHaveAttribute('data-status', 'done', { timeout: 4000 });
    await thinkingPanel.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '31-plan-thinking.png'), fullPage: false });

    // 4. Wait for fade-in result after min 2.5s UX pause
    const resultSec = page.getByTestId('plan-result-section');
    await expect(resultSec).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('plan-risk-meter')).toBeVisible();
    await expect(page.getByTestId('plan-outcome-range')).toContainText('Poor Case');
    await expect(page.getByTestId('plan-outcome-range')).toContainText('Typical Case');
    await expect(page.getByTestId('plan-outcome-range')).toContainText('Good Case');
    await expect(page.getByTestId('plan-outcome-range')).toContainText('hypothetical, not guaranteed');
    await expect(page.getByTestId('plan-backtest-card')).toContainText(/Worst drawdown/i);

    // Verify 1280x720 first-screen visibility (summary, donut, and first asset cards without scrolling) & no horizontal overflow
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(350);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    const summaryBox = await page.getByTestId('plan-summary-strip').boundingBox();
    const donutBox = await page.getByTestId('plan-donut-card').boundingBox();
    const firstCardBox = await page.getByTestId('plan-holdings-list').locator('[data-testid^="plan-row-"]').first().boundingBox();
    expect(summaryBox.y).toBeLessThan(720);
    expect(donutBox.y).toBeLessThan(720);
    expect(firstCardBox.y).toBeLessThan(720);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'plan-after-1280x720.png'), fullPage: false });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '32-plan-result.png'), fullPage: true });

    // Verify 1920x1080 layout & capture after screenshot
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.waitForTimeout(250);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'plan-after-1920x1080.png'), fullPage: false });

    await page.setViewportSize({ width: 1280, height: 800 });

    // 5. Verify rendered asset card weights sum to 100% and rupee amounts sum to ₹20,000
    const cards = page.getByTestId('plan-holdings-list').locator('[data-testid^="plan-row-"]');
    const cardCount = await cards.count();
    expect(cardCount).toBeGreaterThanOrEqual(3);

    let totalWeight = 0;
    let totalRupees = 0;
    for (let i = 0; i < cardCount; i++) {
      const cardText = await cards.nth(i).innerText();
      const wMatch = cardText.match(/(\d+(?:\.\d+)?)%\s*\n?\s*Weight/i);
      const amtMatch = cardText.match(/Amount\s*\n?\s*₹([\d,]+(?:\.\d+)?)/i);
      expect(wMatch).not.toBeNull();
      expect(amtMatch).not.toBeNull();
      totalWeight += Number(wMatch[1]);
      totalRupees += Number(amtMatch[1].replace(/,/g, ''));
    }
    expect(Math.abs(totalWeight - 100)).toBeLessThanOrEqual(0.2);
    expect(Math.abs(totalRupees - 20000)).toBeLessThanOrEqual(2);

    // Inspect reason (i) tooltip on first card
    const firstCard = cards.first();
    await firstCard.locator('[data-testid^="plan-reason-tooltip-"]').click();
    await expect(page.getByTestId('info-tooltip-popover')).toContainText(/volatility/i);

    // 6. Verify remove & swap work properly after redesign
    const lastSym = (await cards.last().locator('[data-testid^="plan-asset-btn-"]').innerText()).trim();
    await page.getByTestId(`plan-remove-${lastSym}`).click();
    await expect(page.getByTestId('plan-comparison-panel')).toBeVisible();
    await expect(page.getByTestId(`plan-row-${lastSym}`)).toBeHidden();

    const firstSym = (await cards.first().locator('[data-testid^="plan-asset-btn-"]').innerText()).trim();
    const swapTarget = firstSym === 'USDINR' ? 'TCS' : 'USDINR';
    await page.getByTestId(`plan-swap-select-${firstSym}`).selectOption(swapTarget);
    await page.getByTestId(`plan-swap-btn-${firstSym}`).click();
    await expect(page.getByTestId(`plan-row-${swapTarget}`)).toBeVisible();

    // 7. Mobile readability check at 390x844 (zero horizontal overflow) + after screenshot
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(hasHorizontalOverflow).toBe(false);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'plan-after-390x844.png'), fullPage: false });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '33-plan-mobile-390.png'), fullPage: false });
  });

  test('22. AI Assistant header: shows active OpenRouter provider/model badge and Offline fallback badge', async ({ page }) => {
    await page.route('**/api/assistant/conversations**', async (route) => {
      const req = route.request();
      if (req.method() === 'POST') {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 999, title: 'New Conversation', messages: [] }) });
      } else if (req.url().includes('/conversations/999')) {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 999, title: 'Mock Chat', messages: [] }) });
      } else {
        await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      }
    });

    // Part A: Mock configured OpenRouter status & SSE response
    await page.route('**/api/assistant/status', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          provider: 'OpenRouter',
          model: 'openai/gpt-4o-mini',
          configured: true,
          openrouter_key_present: true,
          openrouter_model: 'openai/gpt-4o-mini',
          fallback_hint: 'OpenRouter active (openai/gpt-4o-mini)'
        })
      });
    });

    await acceptAdvisoryConsent(page);
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'AI Assistant', exact: true }).click();
    await expect(page).toHaveURL(/\/assistant$/);

    const providerBadge = page.getByTestId('provider-model-badge');
    const footerStatus = page.getByTestId('footer-status-indicator');
    await expect(providerBadge).toBeVisible();
    await expect(providerBadge).toHaveText(/OpenRouter:\s*openai\/gpt-4o-mini/);
    await expect(footerStatus).toContainText(/OpenRouter:\s*openai\/gpt-4o-mini/);
    // Welcome bubble right below header must match top/bottom status instead of contradicting with "Offline mode"
    await expect(page.getByTestId('chat-msg-assistant').first()).toContainText(/OpenRouter:\s*openai\/gpt-4o-mini/);
    await expect(page.getByTestId('chat-msg-assistant').first()).not.toContainText('Offline mode');

    // Mock one OpenRouter SSE reply, then one fallback offline SSE reply
    let callCount = 0;
    await page.route('**/api/assistant/stream', async (route) => {
      callCount += 1;
      const body = callCount === 1
        ? [
            `data: ${JSON.stringify({ type: 'meta', conversation_id: 999, mode: 'openrouter', provider: 'OpenRouter', model: 'openai/gpt-4o-mini', concepts: ['Sharpe Ratio'], followups: [] })}`,
            `data: ${JSON.stringify({ type: 'chunk', text: 'One factor to evaluate is risk-adjusted return. ' })}`,
            `data: ${JSON.stringify({ type: 'done', conversation_id: 999, mode: 'openrouter', provider: 'OpenRouter', model: 'openai/gpt-4o-mini', answer: 'One factor to evaluate is risk-adjusted return.\n\nAssetra provides educational and simulated insights, not guaranteed investment advice.', concepts: ['Sharpe Ratio'], followups: [] })}`
          ].join('\n\n') + '\n\n'
        : [
            `data: ${JSON.stringify({ type: 'meta', conversation_id: 999, mode: 'offline', provider: 'offline', model: null, concepts: ['Diversification'], followups: [] })}`,
            `data: ${JSON.stringify({ type: 'chunk', text: 'Offline educational fallback active. ' })}`,
            `data: ${JSON.stringify({ type: 'done', conversation_id: 999, mode: 'offline', provider: 'offline', model: null, answer: 'Offline educational fallback active.\n\nAssetra provides educational and simulated insights, not guaranteed investment advice.', concepts: ['Diversification'], followups: [] })}`
          ].join('\n\n') + '\n\n';
      await route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body
      });
    });

    await page.getByTestId('new-chat-btn').click();
    const chatInput = page.getByPlaceholder('Ask anything about financial risk, portfolio simulation, or volatility...');
    await chatInput.fill('Explain Sharpe ratio briefly');
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    await expect(page.getByTestId('chat-msg-assistant').last()).toContainText('OpenRouter: openai/gpt-4o-mini');
    await expect(providerBadge).toBeVisible();

    // Next turn falls back to offline -> top header, message bubble & bottom footer all switch to Offline mode
    await chatInput.fill('How does diversification work?');
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    await expect(page.getByTestId('chat-msg-assistant').last()).toContainText('Offline educational fallback active.');
    await expect(page.getByTestId('offline-mode-badge').first()).toBeVisible();
    await expect(footerStatus).toContainText('Offline mode');
  });

  test('23. AI Assistant hideable chat history: toggle width, reload persistence, hidden New chat, Clear all & mobile drawer', async ({ page }) => {
    test.setTimeout(120000);
    await acceptAdvisoryConsent(page);
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'AI Assistant', exact: true }).click();
    await expect(page).toHaveURL(/\/assistant$/);

    const toggleBtn = page.getByTestId('toggle-history-btn');
    const historyPanel = page.getByTestId('chat-history-panel');
    const chatWindow = page.getByTestId('chat-window-panel');

    // 1. Default visible on desktop with aria attributes & tooltip
    await expect(historyPanel).toHaveAttribute('data-open', 'true');
    await expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(toggleBtn).toHaveAttribute('aria-controls', 'assistant-history-panel');
    await expect(toggleBtn).toHaveAttribute('title', 'Hide chat history');
    await expect(page.getByTestId('header-new-chat-btn')).toHaveCount(0);

    // Ensure at least one saved chat exists in SQLite
    await page.getByTestId('new-chat-btn').click();
    const chatInput = page.getByPlaceholder('Ask anything about financial risk, portfolio simulation, or volatility...');
    await chatInput.fill('What is Time ROI?');
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    await expect(page.getByTestId('chat-msg-assistant').last()).toContainText('Time ROI', { timeout: 30000 });
    await expect(page.getByTestId('chat-msg-assistant').last()).toContainText('Assetra provides educational and simulated insights, not guaranteed investment advice.', { timeout: 30000 });
    await expect(async () => {
      expect(Number(await page.getByTestId('saved-chats-count').innerText())).toBeGreaterThanOrEqual(1);
    }).toPass();

    const widthWithHistory = (await chatWindow.boundingBox()).width;

    // 2. Hide panel -> chat area widens to full width & header New chat appears
    await toggleBtn.click();
    await expect(historyPanel).toHaveAttribute('data-open', 'false');
    await expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(toggleBtn).toHaveAttribute('title', 'Show chat history');
    await expect(page.getByTestId('header-new-chat-btn')).toBeVisible();
    await expect(async () => {
      const boxExpanded = await chatWindow.boundingBox();
      expect(boxExpanded.width).toBeGreaterThan(widthWithHistory + 150);
    }).toPass();

    // 3. Reload persists hidden preference in localStorage
    await page.reload();
    await expect(historyPanel).toHaveAttribute('data-open', 'false');
    await expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('header-new-chat-btn')).toBeVisible();

    // 4. New chat works while history panel is hidden
    await page.getByTestId('header-new-chat-btn').click();
    await expect(page.getByTestId('chat-msg-user')).toHaveCount(0);
    await chatInput.fill('Explain Sharpe ratio briefly');
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    await expect(page.getByTestId('chat-msg-user').last()).toHaveText('Explain Sharpe ratio briefly');
    await expect(page.getByTestId('chat-msg-assistant').last()).toContainText(
      'Assetra provides educational and simulated insights, not guaranteed investment advice.',
      { timeout: 45000 }
    );

    // 5. Show panel again -> panel opens and chat area narrows back
    await toggleBtn.click();
    await expect(historyPanel).toHaveAttribute('data-open', 'true');
    await expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(async () => {
      const boxRestored = await chatWindow.boundingBox();
      expect(Math.abs(boxRestored.width - widthWithHistory)).toBeLessThanOrEqual(8);
    }).toPass();

    // 6. Clear all chats requires confirmation and clears SQLite
    await page.getByTestId('clear-all-chats-btn').click();
    await expect(page.getByTestId('clear-all-confirm-panel')).toBeVisible();
    await page.getByTestId('cancel-clear-chats-btn').click();
    await expect(page.getByTestId('clear-all-confirm-panel')).toHaveCount(0);

    await page.getByTestId('clear-all-chats-btn').click();
    await page.getByTestId('confirm-clear-chats-btn').click();
    await expect(page.getByTestId('saved-chats-count')).toHaveText('0');
    await expect(page.getByTestId('saved-chats-list')).toContainText('No saved chats yet');

    await page.reload();
    await expect(page.getByTestId('saved-chats-count')).toHaveText('0');

    // 7. Mobile (<768px): default hidden, opens drawer with overlay & closes on Escape, close button, and selecting a chat
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileDrawer = page.getByTestId('chat-history-drawer');
    await expect(mobileDrawer).toHaveAttribute('data-open', 'false');
    await expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(toggleBtn).toHaveAttribute('aria-controls', 'assistant-history-drawer');

    // Send a quick message on mobile so saved chat list has an item to click
    await chatInput.fill('hi');
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    await expect(page.getByTestId('chat-msg-assistant').last()).toContainText(
      'Assetra provides educational and simulated insights, not guaranteed investment advice.',
      { timeout: 45000 }
    );

    // Open drawer -> Escape closes it
    await toggleBtn.click();
    await expect(mobileDrawer).toHaveAttribute('data-open', 'true');
    await page.keyboard.press('Escape');
    await expect(mobileDrawer).toHaveAttribute('data-open', 'false');

    // Open drawer -> Close button closes it
    await toggleBtn.click();
    await expect(mobileDrawer).toHaveAttribute('data-open', 'true');
    await page.getByTestId('close-history-drawer-btn').click();
    await expect(mobileDrawer).toHaveAttribute('data-open', 'false');

    // Open drawer -> Selecting a saved chat closes it
    await toggleBtn.click();
    await expect(mobileDrawer).toHaveAttribute('data-open', 'true');
    await page.getByTestId('saved-chats-list').locator('[role="button"]').first().click();
    await expect(mobileDrawer).toHaveAttribute('data-open', 'false');
  });

  test('24. AI Assistant accuracy: matches Dashboard metrics, GOLD_SGB description, historical CAGR & concise format', async ({ page }) => {
    test.setTimeout(120000);
    await acceptAdvisoryConsent(page);

    // Read active portfolio metrics directly from Dashboard & API
    const simsRes = await page.request.get('/api/simulations');
    expect(simsRes.ok()).toBe(true);
    const sims = await simsRes.json();
    const active = sims[0];
    const m = active.metrics;

    await expect(page.getByTestId('dashboard-primary-metrics')).toContainText(`${m.expected_cagr}%`);
    await expect(page.getByTestId('dashboard-primary-metrics')).toContainText(`${m.annualized_volatility}%`);
    await expect(page.getByTestId('dashboard-primary-metrics')).toContainText('Historical CAGR (past data)');

    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'AI Assistant', exact: true }).click();
    await expect(page).toHaveURL(/\/assistant$/);
    await page.getByTestId('new-chat-btn').click();

    const chatInput = page.getByPlaceholder('Ask anything about financial risk, portfolio simulation, or volatility...');
    await chatInput.fill('Explain GOLD_SGB and my portfolio performance');
    await page.getByRole('button', { name: 'Ask', exact: true }).click();

    const bubble = page.getByTestId('chat-msg-assistant').last();
    await expect(bubble.getByTestId('typing-indicator')).toHaveCount(0, { timeout: 45000 });
    await expect(bubble).toContainText(/Want the detailed version\?/i, { timeout: 10000 });
    await expect(bubble).toContainText('Assetra provides educational and simulated insights, not guaranteed investment advice.');

    const escNum = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const numMetricRe = (v, suffix = '') =>
      Number.isInteger(Number(v))
        ? new RegExp(`${escNum(v)}(?:\\.0+)?${escNum(suffix)}`)
        : new RegExp(`${escNum(v)}${escNum(suffix)}`);

    const text = await bubble.innerText();
    expect(text).toContain('Gold 24K (benchmark), derived from COMEX gold futures × USD/INR');
    expect(text.toLowerCase()).toContain('historical cagr (past data)');
    expect(text).toMatch(numMetricRe(m.expected_cagr, '%'));
    expect(text).toMatch(numMetricRe(m.annualized_volatility, '%'));
    expect(text).toMatch(numMetricRe(m.sharpe_ratio));
    expect(text.toLowerCase()).not.toContain('sovereign gold bond');
    expect(text.toLowerCase()).not.toContain('lock-in');
    expect(text.toLowerCase()).not.toContain('expected cagr');

    // Crypto risk question verifies separate General background section
    await chatInput.fill('What are the risks of investing heavily in cryptocurrency?');
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    const cryptoBubble = page.getByTestId('chat-msg-assistant').last();
    await expect(cryptoBubble.getByTestId('typing-indicator')).toHaveCount(0, { timeout: 45000 });
    await expect(cryptoBubble).toContainText('Assetra provides educational and simulated insights, not guaranteed investment advice.', { timeout: 15000 });
    const cryptoText = await cryptoBubble.innerText();
    expect(cryptoText.toLowerCase()).toContain('general background (not from your portfolio)');
    expect(cryptoText.toLowerCase()).not.toContain('expected cagr');

    // Financial Learning page also describes GOLD_SGB accurately
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'Financial Learning', exact: true }).click();
    await expect(page).toHaveURL(/\/learning$/);
    await page.getByRole('button', { name: /Gold/i }).first().click();
    await expect(page.getByText(/not an actual Sovereign Gold Bond/i)).toBeVisible();
  });

  test('25. AI Assistant Offline fallback: forcing 429 from mocked model switches smoothly to Offline mode', async ({ page }) => {
    // Override default mock header to simulate an upstream OpenRouter 429 rate-limit response
    await page.route('**/api/assistant/**', async (route) => {
      const headers = {
        ...route.request().headers(),
        'x-assetra-mock-ai': '429',
      };
      await route.continue({ headers });
    });

    await acceptAdvisoryConsent(page);
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'AI Assistant', exact: true }).click();
    await expect(page).toHaveURL(/\/assistant$/);

    await page.getByTestId('new-chat-btn').click();
    const chatInput = page.getByPlaceholder('Ask anything about financial risk, portfolio simulation, or volatility...');
    await chatInput.fill('Why is my portfolio considered risky?');
    await page.getByRole('button', { name: 'Ask', exact: true }).click();

    const assistantMsg = page.getByTestId('chat-msg-assistant').last();
    await expect(assistantMsg.getByTestId('typing-indicator')).toHaveCount(0, { timeout: 20000 });
    await expect(page.getByTestId('offline-mode-badge').first()).toBeVisible();
    await expect(page.getByTestId('footer-status-indicator')).toContainText('Offline mode');
    await expect(assistantMsg).toContainText('Offline mode');
    await expect(assistantMsg).toContainText('Assetra provides educational and simulated insights, not guaranteed investment advice.');
    const bodyText = await assistantMsg.innerText();
    expect(bodyText.toLowerCase()).toContain('volatility');
    expect(bodyText).not.toContain('Cryptocurrency Risk & Your Portfolio');
    expect(bodyText).not.toContain('429');

    // Verify subsequent Time ROI question routes accurately (not stuck on crypto/previous topic)
    await chatInput.fill('How does Time ROI work?');
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    const timeRoiMsg = page.getByTestId('chat-msg-assistant').last();
    await expect(timeRoiMsg.getByTestId('typing-indicator')).toHaveCount(0, { timeout: 20000 });
    await expect(timeRoiMsg).toContainText('Time ROI');
    await expect(timeRoiMsg).not.toContainText('Cryptocurrency Risk & Your Portfolio');

    // Verify gold question routes accurately to gold/diversification
    await chatInput.fill('How does gold help?');
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    const goldMsg = page.getByTestId('chat-msg-assistant').last();
    await expect(goldMsg.getByTestId('typing-indicator')).toHaveCount(0, { timeout: 20000 });
    await expect(goldMsg).toContainText('Gold Benchmark Overview');
    await expect(goldMsg).not.toContainText('Cryptocurrency Risk & Your Portfolio');

    // Verify nonsense text prompts politely for clarification instead of guessing an answer
    await chatInput.fill('erfcghb');
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    const unclearMsg = page.getByTestId('chat-msg-assistant').last();
    await expect(unclearMsg.getByTestId('typing-indicator')).toHaveCount(0, { timeout: 20000 });
    await expect(unclearMsg).toContainText("I'm not sure what you mean");
    await expect(unclearMsg).not.toContainText('Cryptocurrency Risk & Your Portfolio');

    // Verify unrelated question asks for clarification rather than inventing portfolio data
    await chatInput.fill('What is the weather in Tokyo?');
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    const unrelatedMsg = page.getByTestId('chat-msg-assistant').last();
    await expect(unrelatedMsg.getByTestId('typing-indicator')).toHaveCount(0, { timeout: 20000 });
    await expect(unrelatedMsg).toContainText("I'm not sure what you mean");
    await expect(unrelatedMsg).not.toContainText('Cryptocurrency Risk & Your Portfolio');
  });

  test('26. AI Assistant live check: verifies real OpenRouter call when LIVE_AI_CHECK=1', async ({ page }) => {
    test.skip(!LIVE_AI_CHECK, 'Skipped by default so tests never call OpenRouter; run with LIVE_AI_CHECK=1 to execute.');
    test.setTimeout(120000);

    // Explicitly bypass default Playwright mock header for this single live check
    await page.unroute('**/api/assistant/**');

    const statusRes = await page.request.get('/api/assistant/status');
    expect(statusRes.ok()).toBe(true);
    const statusJson = await statusRes.json();
    expect(statusJson.configured).toBe(true);

    await acceptAdvisoryConsent(page);
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'AI Assistant', exact: true }).click();
    await expect(page).toHaveURL(/\/assistant$/);
    await page.getByTestId('new-chat-btn').click();

    const chatInput = page.getByPlaceholder('Ask anything about financial risk, portfolio simulation, or volatility...');
    await chatInput.fill('Explain my portfolio volatility in 3 short bullets.');
    await page.getByRole('button', { name: 'Ask', exact: true }).click();

    const assistantMsg = page.getByTestId('chat-msg-assistant').last();
    await expect(assistantMsg.getByTestId('typing-indicator')).toHaveCount(0, { timeout: 60000 });
    await expect(assistantMsg).toContainText('Assetra provides educational and simulated insights, not guaranteed investment advice.', { timeout: 15000 });
    await expect(
      page.getByTestId('provider-model-badge').or(page.getByTestId('offline-mode-badge')).first()
    ).toBeVisible();
  });
});
