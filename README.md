# PitchTable OCR — Simple Football Points Table Tracker

A clean, responsive Football Points Table Tracker built with **TypeScript**, **Next.js (App Router)**, **Tailwind CSS**, **Supabase (PostgreSQL & Storage)**, and **Server-Side OCR / Vision**.

Users upload either a **football match result screenshot** or an **existing points table screenshot** (`JPG`, `JPEG`, `PNG`, or `WebP`). The server reads the screenshot using a Vision/OCR engine, displays the extracted data for manual review and correction (never guessing unreadable values), and creates or updates the football standings table.

---

## Core Features

1. **Screenshot Upload (`/`)**
   - Supports `JPG`, `JPEG`, `PNG`, and `WebP` images up to 10MB via drag-and-drop or file picker.
   - Live screenshot preview before and during extraction.
   - Includes built-in **Try Sample Table PNG** and **Try Sample Match PNG** buttons that generate real PNG images so you can test OCR extraction immediately.

2. **Server-Side OCR & Vision Extraction (`/api/extract`)**
   - Supports **Google Gemini Vision** (`GEMINI_API_KEY`), **OpenAI Vision** (`OPENAI_API_KEY`), and built-in **Tesseract.js + Sharp Server-Side OCR** out of the box.
   - Automatically detects whether the screenshot is a **Match Score** (`match_result`) or an **Existing Points Table** (`points_table`).
   - Never guesses unreadable team names or numbers — unclear fields are left blank/`null` and highlighted for manual correction.

3. **Extracted Data Review (`/review`)**
   - Displays the uploaded screenshot side-by-side with editable extracted fields and raw OCR text.
   - Live preview of the resulting sorted Points Table before saving.
   - Prevents duplicate match counting (blocks confirming the same screenshot or identical match result twice).

4. **Points Table (`/table`)**
   - Columns: `Pos`, `Team`, `P` (Played), `W` (Won), `D` (Drawn), `L` (Lost), `GF` (Goals For), `GA` (Goals Against), `GD` (Goal Difference), `Pts` (Points).
   - Rules enforced automatically:
     - `Win = 3 points`, `Draw = 1 point`, `Loss = 0 points`
     - `GD = GF - GA`
     - `P = W + D + L`
   - Sorted by:
     1. **Points (`Pts`)**, highest first
     2. **Goal Difference (`GD`)**, highest first
     3. **Goals Scored (`GF`)**, highest first

---

## Local Setup Instructions

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

Fill in your credentials in `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
SUPABASE_STORAGE_BUCKET=screenshots

# Optional: Set GEMINI_API_KEY or OPENAI_API_KEY for cloud Vision extraction.
# When omitted, the server uses built-in Tesseract.js + Sharp OCR.
GEMINI_API_KEY=
OPENAI_API_KEY=
```

### 3. Initialize Supabase PostgreSQL & Storage

1. Create a new project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** in your Supabase Dashboard.
3. Paste and run the contents of [`supabase/schema.sql`](./supabase/schema.sql).
   - This creates the `points_table_entries`, `uploaded_screenshots`, and `match_results` tables, indexes, RLS policies, and the public `screenshots` Supabase Storage bucket.

### 4. Run the Development Server

```bash
npm run dev
```

Open `http://localhost:3000` in your browser.

### 5. Run the End-to-End OCR & Table Workflow Tests

```bash
npm test
```

---

## Deploying to Vercel

1. **Push the repository to GitHub / GitLab / Bitbucket.**
2. Go to [vercel.com/new](https://vercel.com/new) and import the repository.
3. Under **Environment Variables**, add:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `SUPABASE_STORAGE_BUCKET` (`screenshots`)
   - `GEMINI_API_KEY` (or `OPENAI_API_KEY`)
4. Click **Deploy**. Vercel will automatically build the Next.js TypeScript project and deploy both the frontend pages and server-side API routes.
