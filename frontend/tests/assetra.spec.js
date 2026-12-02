import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'test-screenshots');

test.beforeAll(() => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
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
  await expect(page.getByRole('heading', { name: 'Executive Financial Dashboard' })).toBeVisible();
}

test.describe('Assetra Full Multi-Asset & UI E2E Suite', () => {
  test('1. Advisory Consent gate, Dark Green/Emerald/Royal Purple theme & Login flow', async ({ page }) => {
    await acceptAdvisoryConsent(page);

    // Check dark green #07110D body background (rgb(7, 17, 13))
    const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bodyBg).toBe('rgb(7, 17, 13)');

    // Verify finance emerald & royal purple AI controls exist
    await expect(page.getByRole('button', { name: 'Open Simulator' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Ask AI/i })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02-dashboard-theme.png'), fullPage: false });

    // Login flow via header Sign In button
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

  test('2. All 10 sidebar items, collapse/expand tooltip & navigation', async ({ page }) => {
    await acceptAdvisoryConsent(page);

    const desktopSidebar = page.getByTestId('desktop-sidebar');
    await expect(desktopSidebar).toBeVisible();

    // Collapse & tooltip check
    await desktopSidebar.getByRole('button', { name: 'Collapse sidebar' }).click();
    await expect(desktopSidebar.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
    await desktopSidebar.locator('nav a[aria-label="Time ROI"]').hover();
    await expect(desktopSidebar.locator('[role="tooltip"]', { hasText: 'Time ROI' })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-sidebar-collapsed-tooltip.png'), fullPage: false });

    // Expand again
    await desktopSidebar.getByRole('button', { name: 'Expand sidebar' }).click();
    await expect(desktopSidebar.getByRole('button', { name: 'Collapse sidebar' })).toBeVisible();

    const sidebarRoutes = [
      { label: 'Dashboard', url: /\/dashboard$/, heading: 'Executive Financial Dashboard' },
      { label: 'Explore Assets', url: /\/assets$/, heading: 'Multi-Asset Information Hub' },
      { label: 'Portfolio Simulator', url: /\/simulator$/, heading: 'Unified Portfolio Simulator' },
      { label: 'Risk Analysis', url: /\/risk$/, heading: 'Quantitative Risk Analysis' },
      { label: 'Scenario Comparison', url: /\/scenarios$/, heading: 'What-If Scenario Comparison' },
      { label: 'Time ROI', url: /\/time-roi$/, heading: 'Time ROI & Compounding', shot: '05-time-roi.png' },
      { label: 'Productivity', url: /\/productivity$/, heading: 'Productivity Dashboard', shot: '06-productivity.png' },
      { label: 'AI Assistant', url: /\/assistant$/, heading: 'AI Financial Assistant & Tutor', shot: '07-ai-assistant.png' },
      { label: 'Financial Learning', url: /\/learning$/, heading: 'Financial Learning Center' },
      { label: 'Settings', url: /\/settings$/, heading: 'Platform Settings & Preferences' },
    ];

    for (const item of sidebarRoutes) {
      await desktopSidebar.getByRole('link', { name: item.label, exact: true }).click();
      await expect(page).toHaveURL(item.url);
      await expect(page.locator('header h1')).toHaveText(item.heading);
      if (item.shot) {
        await page.waitForTimeout(700);
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, item.shot), fullPage: false });
      }
    }
  });

  test('3. Explore one asset per asset class (all 6 classes) + Gold 24K benchmark label', async ({ page }) => {
    await acceptAdvisoryConsent(page);
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'Explore Assets', exact: true }).click();
    await expect(page).toHaveURL(/\/assets$/);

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

  test('4. Portfolio Simulator save, load, ₹ direct-amount mode & USD base currency', async ({ page }) => {
    await acceptAdvisoryConsent(page);
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'Portfolio Simulator', exact: true }).click();
    await expect(page).toHaveURL(/\/simulator$/);

    // Switch Base Currency to USD, then test direct amount mode, then switch to INR and save
    const currencySelect = page.locator('select').filter({ hasText: 'INR (₹)' }).first();
    await currencySelect.selectOption('USD');
    await expect(page.getByRole('button', { name: '$ Amount' })).toBeVisible();

    await currencySelect.selectOption('INR');
    await page.getByRole('button', { name: '₹ Amount' }).click();
    await expect(page.getByText('Total Capital:')).toBeVisible();

    // Switch back to % Weight for exact 100% weight check and save
    await page.getByRole('button', { name: '% Weight' }).click();

    const uniqueName = `E2E Multi-Asset ${Date.now()}`;
    const nameInput = page.locator('label:has-text("Portfolio Name") + input');
    await nameInput.fill(uniqueName);

    await page.getByRole('button', { name: /Simulate & Save/i }).click();
    await expect(page.getByText(new RegExp(`Saved '${uniqueName}'`))).toBeVisible();

    // Verify saved portfolio appears in Saved Multi-Asset Portfolios & persists across reload
    await expect(page.getByRole('button', { name: new RegExp(uniqueName) })).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL(/\/simulator$/);

    const savedBtn = page.getByRole('button', { name: new RegExp(uniqueName) });
    await expect(savedBtn).toBeVisible();
    await savedBtn.click();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '10-portfolio-save-load.png'), fullPage: false });

    // Clean up temporary E2E portfolio so user DB remains clean
    const savedCard = savedBtn.locator('..');
    const deleteBtn = savedCard.getByRole('button', { name: 'Delete saved portfolio' });
    if (await deleteBtn.isVisible()) {
      await deleteBtn.click();
      await expect(savedBtn).toBeHidden();
    }
  });

  test('5. Phone drawer (<768px) hamburger open, screenshot & mobile navigation', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await acceptAdvisoryConsent(page);

    // Desktop sidebar is hidden on phone screens
    await expect(page.getByTestId('desktop-sidebar')).toBeHidden();

    const hamburger = page.getByRole('button', { name: 'Open navigation menu' });
    await expect(hamburger).toBeVisible();
    await hamburger.click();

    const mobileSidebar = page.getByTestId('mobile-sidebar');
    await expect(mobileSidebar).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '11-mobile-drawer.png'), fullPage: false });

    await mobileSidebar.getByRole('link', { name: 'Time ROI', exact: true }).click();
    await expect(page).toHaveURL(/\/time-roi$/);
    await expect(page.locator('header h1')).toHaveText('Time ROI & Compounding');
  });
});
