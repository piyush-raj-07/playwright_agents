const { chromium } = require('playwright');

(async () => {
  let browser;
  try {
    // Launch the browser in non-headless mode with slow motion for visibility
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
    
    // Wait for the page to load completely
    console.log('Waiting for the page to load...');
    await page.waitForLoadState('networkidle');
    
    // Take a screenshot of the page
    console.log('Taking a screenshot...');
    await page.screenshot({ path: 'leetcode_screenshot.png', fullPage: true });
    
    // Wait for a short duration before closing the browser
    console.log('Waiting for 2 seconds before closing the browser...');
    await page.waitForTimeout(2000);
    
    console.log('✅ Task completed successfully!');
  } catch (error) {
    console.error('❌ Error:', error.message);
    throw error;
  } finally {
    if (browser) await browser.close();
  }
})();