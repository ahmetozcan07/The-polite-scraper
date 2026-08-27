const fs = require('fs/promises');
const path = require('path');

const CACHE_DIR = path.join(__dirname, '../cache');
const CACHE_FILE = path.join(CACHE_DIR, 'catalogue-page-1.html');
const TARGET_URL = 'https://books.toscrape.com/catalogue/page-1.html';

const USER_AGENT = 'FlyRankInternship-A9/1.0 (+https://github.com/ahmetozcan07/The-polite-scraper)';

async function fetchCataloguePage() {
  await fs.mkdir(CACHE_DIR, { recursive: true });

  try {
    const cachedHtml = await fs.readFile(CACHE_FILE, 'utf-8');
    console.log('CACHE HIT');
    console.log(`Response size: ${cachedHtml.length} bytes`);
    return cachedHtml;
    
  } catch (error) {
    console.log('FETCH');
    
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    try {
      const response = await fetch(TARGET_URL, {
        headers: { 'User-Agent': USER_AGENT },
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (response.status !== 200) {
        throw new Error(`Failed to fetch: Status ${response.status}`);
      }

      const html = await response.text();
      
      await fs.writeFile(CACHE_FILE, html, 'utf-8');
      console.log(`Response size: ${html.length} bytes`);
      
      return html;
    } catch (fetchError) {
      console.error(`Fetch failed: ${fetchError.message}`);
      process.exit(1);
    }
  }
}

fetchCataloguePage();