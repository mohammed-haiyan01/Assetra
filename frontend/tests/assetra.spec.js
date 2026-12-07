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
  await expect(page.locator('header h1')).toHaveText('Executive Financial Dashboard');
}

test.describe('Assetra Full Multi-Asset, Time ROI, Productivity & UI E2E Suite', () => {
  test('1. Advisory Consent gate, Dark Green/Emerald/Royal Purple theme & Login flow', async ({ page }) => {
    await acceptAdvisoryConsent(page);

    const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bodyBg).toBe('rgb(7, 17, 13)');

    await expect(page.getByRole('button', { name: 'Open Simulator' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Ask AI/i })).toBeVisible();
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

  test('2. All 10 sidebar items, collapse/expand tooltip & navigation', async ({ page }) => {
    await acceptAdvisoryConsent(page);

    const desktopSidebar = page.getByTestId('desktop-sidebar');
    await expect(desktopSidebar).toBeVisible();

    await desktopSidebar.getByRole('button', { name: 'Collapse sidebar' }).click();
    await expect(desktopSidebar.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
    await desktopSidebar.locator('nav a[aria-label="Time ROI"]').hover();
    await expect(desktopSidebar.locator('[role="tooltip"]', { hasText: 'Time ROI' })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-sidebar-collapsed-tooltip.png'), fullPage: false });

    await desktopSidebar.getByRole('button', { name: 'Expand sidebar' }).click();
    await expect(desktopSidebar.getByRole('button', { name: 'Collapse sidebar' })).toBeVisible();

    const sidebarRoutes = [
      { label: 'Dashboard', url: /\/dashboard$/, heading: 'Executive Financial Dashboard' },
      { label: 'Explore Assets', url: /\/assets$/, heading: 'Multi-Asset Information Hub' },
      { label: 'Portfolio Simulator', url: /\/simulator$/, heading: 'Unified Portfolio Simulator' },
      { label: 'Risk Analysis', url: /\/risk$/, heading: 'Quantitative Risk Analysis' },
      { label: 'Scenario Comparison', url: /\/scenarios$/, heading: 'What-If Scenario Comparison' },
      { label: 'Time ROI', url: /\/time-roi$/, heading: 'Time ROI & Compounding' },
      { label: 'Productivity', url: /\/productivity$/, heading: 'Productivity Dashboard' },
      { label: 'ML Insights', url: /\/ml-insights$/, heading: 'Machine Learning Insights' },
      { label: 'AI Assistant', url: /\/assistant$/, heading: 'AI Financial Assistant & Tutor', shot: '07-ai-assistant.png' },
      { label: 'Financial Learning', url: /\/learning$/, heading: 'Financial Learning Center' },
      { label: 'Settings', url: /\/settings$/, heading: 'Platform Settings & Preferences' },
    ];

    for (const item of sidebarRoutes) {
      await desktopSidebar.getByRole('link', { name: item.label, exact: true }).click();
      await expect(page).toHaveURL(item.url);
      await expect(page.locator('header h1')).toHaveText(item.heading);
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

  test('7. Phone drawer (<768px) hamburger open, screenshot & mobile navigation', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await acceptAdvisoryConsent(page);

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
    await acceptAdvisoryConsent(page);
    await page.getByTestId('desktop-sidebar').getByRole('link', { name: 'AI Assistant', exact: true }).click();
    await expect(page).toHaveURL(/\/assistant$/);

    await expect(page.getByRole('heading', { name: 'Assetra AI Educational Tutor' })).toBeVisible();

    // Start a fresh conversation via New chat
    await page.getByTestId('new-chat-btn').click();

    const chatInput = page.getByPlaceholder('Ask anything about financial risk, portfolio simulation, or volatility...');

    // Turn 1: Cryptocurrency risk (observe streaming + Stop button + Offline mode badge)
    const q1 = 'What are the risks of investing heavily in cryptocurrency?';
    await chatInput.fill(q1);
    await page.getByRole('button', { name: 'Ask', exact: true }).click();

    await expect(page.locator('p', { hasText: q1 }).first()).toBeVisible();
    // Stop button or typing indicator briefly renders during SSE streaming; wait for completion
    await expect(page.getByTestId('offline-mode-badge').first()).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(/365-Day Volatility Scaling/i).last()).toBeVisible({ timeout: 20000 });
    await expect(page.getByText('Assetra provides educational and simulated insights, not guaranteed investment advice.').last()).toBeVisible({ timeout: 20000 });

    // Turn 2: Follow-up relying on conversation history ("Why is that risky?")
    const q2 = 'Why is that risky?';
    await chatInput.fill(q2);
    await page.getByRole('button', { name: 'Ask', exact: true }).click();

    await expect(page.locator('p', { hasText: q2 }).last()).toBeVisible();
    // Second assistant reply resolves "that" from Turn 1 crypto discussion and grounds in active portfolio numbers
    const assistantBubbles = page.getByTestId('chat-msg-assistant');
    await expect(assistantBubbles.last()).toContainText(/Building on our earlier discussion|cryptocurrency/i, { timeout: 20000 });
    await expect(assistantBubbles.last()).toContainText(/Volatility:/i, { timeout: 20000 });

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
});
