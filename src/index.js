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
  console.log(`Discovered unique books: ${uniqueBooks.length}`);

  let validRecords = [];
  let errorRecords = [];

  for (const book of uniqueBooks) {
    const urlParts = book.product_url.split('/');
    const safeFilename = urlParts[urlParts.length - 2] + '.html';

    const { html, cached } = await fetchPolitely(book.product_url, 'books', safeFilename);
    if (!html) continue;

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

  console.log(`Valid records stored: ${validRecords.length}`);
  console.log(`Error records stored: ${errorRecords.length}`);
}

scrapePipeline();