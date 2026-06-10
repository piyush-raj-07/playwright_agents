const { chromium } = require('playwright');

(async () => {
  let browser;
  try {
    // Launch the browser in non-headless mode
    browser = await chromium.launch({ headless: false, slowMo: 100 });
    // Create a new browser context
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
    });
    // Create a new page
    const page = await context.newPage();
    
    // Navigate to the LeetCode website with waitUntil option
    console.log('Navigating to LeetCode website...');
    await page.goto('https://leetcode.com/', { waitUntil: 'networkidle0' });
    
    // Wait for the daily question to load with increased timeout
    console.log('Waiting for daily question to load...');
    await page.waitForLoadState('networkidle0');
    await page.waitForSelector('.DailyCodingChallenge-card', { timeout: 60000 });
    
    // Take a screenshot of the daily question
    console.log('Taking screenshot of daily question...');
    await page.screenshot({ path: 'daily_question.png', fullPage: true });
    
    // Wait for 1 second to ensure the screenshot is taken
    await page.waitForTimeout(1000);
    
    console.log('✅ Task completed successfully!');
  } catch (error) {
    console.error('❌ Error:', error.message);
    throw error;
  } finally {
    if (browser) await browser.close();
  }
})();