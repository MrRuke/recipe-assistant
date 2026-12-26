---
name: add-cookbook
description: Use when adding or replacing a PDF cookbook, re-ingesting, changing chunking or the embedding model, updating the recipe catalog, or when recipes ignore the book or retrieval returns poor matches.
---

# Add or re-ingest a cookbook

Ingestion writes to the real Chroma database and makes one paid embedding call per chunk (48 for the current book).

## Steps

1. **Check the PDF has text.** Scanned books extract as nothing and need OCR first.

   ```bash
   PYTHONIOENCODING=utf-8 .venv/Scripts/python -c "
   import sys; from pypdf import PdfReader
   p=[x.extract_text() or '' for x in PdfReader(sys.argv[1]).pages]
   print(len(p),'pages,',sum(len(t)<50 for t in p),'nearly empty')
   for i,t in enumerate(p[:12]): print(i,repr(t[:80]))" data/NAME.pdf
   ```

   The numbers printed are the 0-based page indexes needed in step 4. Note which ones are the table of contents.

2. **Keep the PDF out of git.** The repo is public and `*.pdf` is not ignored. Add the file to `.gitignore`.

3. **Back up, then ingest.** Stop the backend, run `cp -r data/chroma_db data/chroma_db.bak` (ignored by git), then set `BOOKS` in `scripts/ingest.py` to **only the new file** and run:

   ```bash
   PYTHONIOENCODING=utf-8 .venv/Scripts/python scripts/ingest.py
   ```

   The script embeds the whole book before storing anything, so if it fails the database is unchanged and you can run it again.

4. **Update the catalog.** Add the new book to `BOOKS_TOC` in `scripts/extract_catalog.py` and keep the existing entries, because the output replaces the whole catalog.

   ```bash
   PYTHONIOENCODING=utf-8 .venv/Scripts/python scripts/extract_catalog.py
   ```

   It writes `data/catalog.json`, which the app reads. If any book fails, the old catalog is kept.

5. **Verify** with one query for a recipe that exists only in the new book, using `run-app`.

## Re-ingesting a book that is already in

Run ingest with that file in `BOOKS`. It replaces all of that book's chunks and leaves other books alone. Chunks are matched by file name, so a renamed PDF is treated as a new book.

If the **embedding model** changes, delete the whole collection and re-ingest every book. The model is `EMBEDDING_MODEL` in `app/config.py`. Vectors from different models cannot be compared.

## Poor matches

Chunks follow PDF pages, not recipes, and `/generate` reads only the top 2. Splitting on recipe titles (`1.4 Салат из…`) is the likely fix for the current book. Look at the retrieved chunks before changing the prompt.
