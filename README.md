# NoticeBridge

School notices are often long, formal and hard to read. NoticeBridge reads a photo of one and pulls out the dates, fees, times and instructions, **with the exact sentence each one came from**.

**[Try it online](https://ontaditya-code.github.io/noticebridge/)**

![The NoticeBridge home page](docs/home.png)

- **Reads photos** (JPG, PNG, WEBP) on your own device. The notice is never uploaded.
- **Shows its evidence.** Every detail links back to the original words.
- **Flags doubt instead of guessing**, such as a missing year, an unclear date like 5/6/2027 or a blurry photo.
- **Plain words, a checklist and a calendar file** for the dates that are certain.
- **Made to be accessible:** read aloud, larger text, more spacing, high contrast and a dyslexia-friendly font.

## Try it

Open the [website](https://ontaditya-code.github.io/noticebridge/), or `index.html` on your computer, and choose **Try sample notice**. Reading photos needs an internet connection, because the text reader (Tesseract.js), its language data and the fonts are downloaded.

## Why rules instead of AI?

A wrong exam date is worse than no date. `analyze.js` uses fixed rules, so it can only repeat what the notice says and always shows where it came from. The cost is that unusual wording can be missed.

## Limits

- English notices only.
- Handwriting and poor photos are often misread. Low confidence is shown as a warning.
- It has not been tested on a large set of real notices yet. That is the next step.

## Tests

`npm test` (Node.js 20 or newer, nothing to install)

## Credits

Made by Aditya Kumar. The rewrite of the reading rules, the tests and this README were made with help from an AI assistant (Claude Code). Text reading by [Tesseract.js](https://github.com/naptha/tesseract.js).
