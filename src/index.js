const fs = require('fs/promises');
const path = require('path');
const cheerio = require('cheerio');
const { z } = require('zod');

const CACHE_DIR = path.join(__dirname, '../cache');
const OUTPUT_DIR = path.join(__dirname, '../output');
const START_URL = 'https://books.toscrape.com/catalogue/page-1.html';
const USER_AGENT = 'FlyRankInternship-A9/1.0 (+https://github.com/ahmetozcan07/The-polite-scraper)';

const bookSchema = z.object({
  title: z.string().min(1),
  product_url: z.string().url(),
  price_text: z.string(),
  price_gbp: z.number().positive(),
  availability_text: z.string(),
  rating_text: z.string().nullable(),
  description: z.string().nullable(),
  source_page: z.string().url(),
  fetched_at: z.string()
});

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchWithRetry(url, customCacheDir, filename) {
  const targetDir = path.join(CACHE_DIR, customCacheDir);
  await fs.mkdir(targetDir, { recursive: true });
  const cachePath = path.join(targetDir, filename);

  try {
    const cachedHtml = await fs.readFile(cachePath, 'utf-8');
    return { html: cachedHtml, cached: true, failed: false };
  } catch (error) {
    let attempts = 0;
    let maxAttempts = 2;

    while (attempts < maxAttempts) {
      attempts++;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);

      try {
        const response = await fetch(url, {
          headers: { 'User-Agent': USER_AGENT },
          signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (response.status === 404 || response.status === 403) {
          console.error(`Client error ${response.status} for URL: ${url}. Skipping retries.`);
          return { html: null, cached: false, failed: true };
        }

        if (response.status !== 200) {
          throw new Error(`Status ${response.status}`);
        }

        const html = await response.text();
        await fs.writeFile(cachePath, html, 'utf-8');
        return { html, cached: false, failed: false };
      } catch (fetchError) {
        clearTimeout(timeoutId);
        console.error(`Attempt ${attempts} failed for ${url}: ${fetchError.message}`);
        
        if (attempts >= maxAttempts) {
          return { html: null, cached: false, failed: true };
        }
        await delay(1000);
      }
    }
  }
}

async function runPipeline() {
  const startTime = new Date();
  let pagesFetched = 0;
  let cacheHits = 0;
  let failedPages = 0;
  let currentPageUrl = START_URL;
  let pagesScraped = 0;
  let bookMetaList = []; 

  while (currentPageUrl && pagesScraped < 3) {
    pagesScraped++;
    const filename = `catalogue-page-${pagesScraped}.html`;
    
    const { html, cached, failed } = await fetchWithRetry(currentPageUrl, '', filename);
    if (failed || !html) {
      failedPages++;
      break;
    }

    if (cached) cacheHits++;
    else pagesFetched++;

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

  bookMetaList.push({
    product_url: 'https://books.toscrape.com/catalogue/this-page-does-not-exist-12345.html',
    source_page: START_URL
  });

  const uniqueBooks = Array.from(new Map(bookMetaList.map(item => [item.product_url, item])).values());
  console.log(`Total unique books to process (including 1 intentional fake): ${uniqueBooks.length}`);

  let validRecords = [];
  let errorRecords = [];

  for (const book of uniqueBooks) {
    const urlParts = book.product_url.split('/');
    const safeFilename = urlParts[urlParts.length - 2] + '.html';

    const { html, cached, failed } = await fetchWithRetry(book.product_url, 'books', safeFilename);
    
    if (failed || !html) {
      failedPages++;
      continue;
    }

    if (cached) cacheHits++;
    else pagesFetched++;

    const $ = cheerio.load(html);

    const title = $('article.product_page h1').text().trim();
    const price_text = $('article.product_page .price_color').text().trim();
    const price_gbp = parseFloat(price_text.replace('£', '').trim());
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
      price_gbp,
      availability_text,
      rating_text,
      description,
      source_page: book.source_page,
      fetched_at: new Date().toISOString()
    };

    const result = bookSchema.safeParse(rawRecord);

    if (result.success) {
      validRecords.push(result.data);
    } else {
      errorRecords.push({
        record: rawRecord,
        errors: result.error.format()
      });
    }

    if (!cached) {
      await delay(500);
    }
  }

  await fs.mkdir(OUTPUT_DIR, { recursive: true });

  await fs.writeFile(
    path.join(OUTPUT_DIR, 'books.json'),
    JSON.stringify(validRecords, null, 2),
    'utf-8'
  );

  await fs.writeFile(
    path.join(OUTPUT_DIR, 'errors.json'),
    JSON.stringify(errorRecords, null, 2),
    'utf-8'
  );

  const endTime = new Date();
  const durationMs = endTime - startTime;

  const runReport = {
    start_time: startTime.toISOString(),
    duration_ms: durationMs,
    duration_seconds: (durationMs / 1000).toFixed(2),
    pages_fetched: pagesFetched,
    cache_hits: cacheHits,
    valid_records: validRecords.length,
    invalid_records: errorRecords.length,
    failed_pages: failedPages
  };

  await fs.writeFile(
    path.join(OUTPUT_DIR, 'run-report.json'),
    JSON.stringify(runReport, null, 2),
    'utf-8'
  );

  console.log(JSON.stringify(runReport, null, 2));
}

runPipeline();