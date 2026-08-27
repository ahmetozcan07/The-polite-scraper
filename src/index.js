const fs = require('fs/promises');
const path = require('path');
const cheerio = require('cheerio');

const CACHE_DIR = path.join(__dirname, '../cache');
const START_URL = 'https://books.toscrape.com/catalogue/page-1.html';
const USER_AGENT = 'FlyRankInternship-A9/1.0 (+https://github.com/ahmetozcan07/The-polite-scraper)';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchPolitely(url, filename) {
  await fs.mkdir(CACHE_DIR, { recursive: true });
  const cachePath = path.join(CACHE_DIR, filename);

  try {
    const cachedHtml = await fs.readFile(cachePath, 'utf-8');
    return { html: cachedHtml, cached: true };
  } catch (error) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (response.status !== 200) {
        throw new Error(`Failed to fetch: Status ${response.status}`);
      }

      const html = await response.text();
      await fs.writeFile(cachePath, html, 'utf-8');
      return { html, cached: false };
    } catch (fetchError) {
      console.error(`Fetch failed for ${url}: ${fetchError.message}`);
      return { html: null, cached: false };
    }
  }
}

async function scrapeCatalogue() {
  let currentPageUrl = START_URL;
  let pagesScraped = 0;
  let allBookLinks = [];

  while (currentPageUrl && pagesScraped < 3) {
    pagesScraped++;
    const filename = `catalogue-page-${pagesScraped}.html`;
    
    const { html, cached } = await fetchPolitely(currentPageUrl, filename);
    if (!html) break;

    const $ = cheerio.load(html);

    $('h3 a').each((_, element) => {
      const relativeUrl = $(element).attr('href');
      const absoluteUrl = new URL(relativeUrl, currentPageUrl).href;
      allBookLinks.push(absoluteUrl);
    });

    const nextButton = $('.next a');
    if (nextButton.length > 0) {
      const nextRelative = nextButton.attr('href');
      currentPageUrl = new URL(nextRelative, currentPageUrl).href;
      
      if (!cached) {
        await delay(500);
      }
    } else {
      currentPageUrl = null;
    }
  }

  const uniqueUrls = [...new Set(allBookLinks)];

  console.log(`catalogue_pages = ${pagesScraped}`);
  console.log(`discovered = ${allBookLinks.length}`);
  console.log(`unique_urls = ${uniqueUrls.length}`);
}

scrapeCatalogue();