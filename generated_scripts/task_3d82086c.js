const { chromium } = require('playwright');

(async () => {
  let browser;
  try {
    // Launch the browser in non-headless mode with slow motion
    browser = await chromium.launch({ headless: false, slowMo: 100 });
    
    // Create a new browser context with a specified viewport and user agent
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
    });
    
    // Create a new page in the browser context
    const page = await context.newPage();
    
    // Navigate to the LeetCode website
    console.log('Navigating to LeetCode website...');
    await page.goto('https://leetcode.com/');
    
    // Wait for the daily question to load
    console.log('Waiting for daily question to load...');
    await page.waitForSelector('#question-title', { timeout: 10000 });
    
    // Wait for 1 second to ensure the page is fully loaded
    console.log('Waiting for page to fully load...');
    await page.waitForTimeout(1000);
    
    // Take a screenshot of the daily question
    console.log('Taking screenshot of daily question...');
    await page.screenshot({ path: 'leetcode_daily_question.png', fullPage: true });
    
    console.log('✅ Task completed successfully!');
  } catch (error) {
    console.error('❌ Error:', error.message);
    throw error;
  } finally {
    if (browser) await browser.close();
  }
})();