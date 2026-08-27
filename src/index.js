const fs = require('fs/promises');
const path = require('path');
const cheerio = require('cheerio');

const CACHE_DIR = path.join(__dirname, '../cache');
const BOOKS_CACHE_DIR = path.join(CACHE_DIR, 'books');
const START_URL = 'https://books.toscrape.com/catalogue/page-1.html';
const USER_AGENT = 'FlyRankInternship-A9/1.0 (+https://github.com/ahmetozcan07/The-polite-scraper)';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchPolitely(url, customCacheDir, filename) {
  const targetDir = path.join(CACHE_DIR, customCacheDir);
  await fs.mkdir(targetDir, { recursive: true });
  const cachePath = path.join(targetDir, filename);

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

async function scrapePipeline() {
  let currentPageUrl = START_URL;
  let pagesScraped = 0;
  let bookMetaList = []; 

  while (currentPageUrl && pagesScraped < 3) {
    pagesScraped++;
    const filename = `catalogue-page-${pagesScraped}.html`;
    
    const { html, cached } = await fetchPolitely(currentPageUrl, '', filename);
    if (!html) break;

    const $ = cheerio.load(html);

    $('h3 a').each((_, element) => {
      const relativeUrl = $(element).attr('href');
      const absoluteUrl = new URL(relativeUrl, currentPageUrl).href;
      bookMetaList.push({
        product_url: absoluteUrl,
        source_page: currentPageUrl
      });
    });

    const nextButton = $('.next a');
    if (nextButton.length > 0) {
      const nextRelative = nextButton.attr('href');
      currentPageUrl = new URL(nextRelative, currentPageUrl).href;
      if (!cached) await delay(500);
    } else {
      currentPageUrl = null;
    }
  }

  const uniqueBooks = Array.from(new Map(bookMetaList.map(item => [item.product_url, item])).values());
  console.log(`\nDiscovered unique books: ${uniqueBooks.length}`);

  let rawRecords = [];
  let fetchedCount = 0;

  for (const book of uniqueBooks) {
    const urlParts = book.product_url.split('/');
    const safeFilename = urlParts[urlParts.length - 2] + '.html';

    const { html, cached } = await fetchPolitely(book.product_url, 'books', safeFilename);
    fetchedCount++;

    if (!html) continue;

    const $ = cheerio.load(html);

    const title = $('article.product_page h1').text().trim();
    const price_text = $('article.product_page .price_color').text().trim();
    const availability_text = $('article.product_page .availability').text().trim();
    
    const starClass = $('article.product_page .star-rating').attr('class') || '';
    const ratingParts = starClass.split(' ');
    const rating_text = ratingParts.length > 1 ? ratingParts[1] : null;

    const descElement = $('#product_description').next('p');
    const description = descElement.length > 0 ? descElement.text().trim() : null;

    const rawRecord = {
      title,
      product_url: book.product_url,
      price_text,
      availability_text,
      rating_text,
      description,
      source_page: book.source_page,
      fetched_at: new Date().toISOString()
    };

    rawRecords.push(rawRecord);

    if (!cached) {
      await delay(500);
    }
  }

  console.log(`detail_pages = ${rawRecords.length}`);
  console.log("\n--- Örnek Ham Kayıt (Raw Record) ---");
  console.log(JSON.stringify(rawRecords[0], null, 2));
}

scrapePipeline();