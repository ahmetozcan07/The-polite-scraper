# The Polite Scraper

A polite scraping pipeline built with Node.js that fetches, extracts, normalizes, and validates book data.

## Target Classification

* **Site:** [Books to Scrape](https://books.toscrape.com/) - A public sandbox built explicitly for scraping practice.
* **Scope:** The first 3 catalogue pages only, and the detail pages of the 60 books found on those pages.
* **Data Collected:** Book title, product URL, price, availability, rating, and description. 
* **Robots.txt Result:** No robots file found at `/robots.txt`.
* **Appropriateness:** Because this is a dedicated sandbox, practicing polite scraping techniques here is safe and permitted.

**I will not reuse this code on another site without checking its rules and terms first.**

## Installation & Running

1. Clone the repository and install dependencies:
```bash
npm install
node src/index.js
```

 ## Politeness Rules
User-Agent: Identifies the project clearly with contact/repo links.

Timeout: Requests abort after 5 seconds to prevent hanging.

Delay: Waits 500ms between real live requests.

Caching: Saves fetched HTML locally into a cache/ directory to prevent hammering the server on reruns.

Record Schema (Zod)
Every record is validated against a strict Zod schema before storage. Invalid records are filtered into output/errors.json.

 ## Sample Run Report (output/run-report.json)
{
  "start_time": "2026-08-27T03:26:39.282Z",
  "duration_ms": 959,
  "duration_seconds": "0.96",
  "pages_fetched": 0,
  "cache_hits": 63,
  "valid_records": 60,
  "invalid_records": 0,
  "failed_pages": 1
}

This assignment needed no browser because the data is already in the HTML the server sends, so a browser would only add unnecessary cost and overhead.

Always prioritize official APIs whenever they are available. Never try to brute-force your way past logins, paywalls, or rate-limiting blocks, and make it a rule to extract strictly what is necessary for the job.