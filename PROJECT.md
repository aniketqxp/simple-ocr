# OCR

A web page that turns images into text, in the browser. Text mode is for prose, code mode is for screenshots of code.

## Run and check

- Run: `npm install`, then `npm run dev`. The first start downloads the 4 MB language file.
- Check: `node scripts/check.mjs`. It builds the app, runs the tests, and reads two images in a real browser. Work joins only if nothing here that passes today stops passing.

## Where things live

- Current version: this public repo. Every task starts from it, and finished work goes straight into it.
- Old unsorted changes: kept privately by the owner, not in this repo.
- Data: no stored data. Secrets stay in `.env`, which is never committed.

## Decisions

- 2026-12-31: Code mode cleans up text on this computer only. The optional Hugging Face AI formatting was removed, so no text leaves the browser.

## Tried, not kept
