FRESHMART POS

How to run:
1. Install Node.js 18 or newer.
2. Run `npm start` in this folder.
3. Open http://127.0.0.1:3000 in your browser.
4. Use the left sidebar to switch between the supplied screens.

Application data is stored as readable JSON in `data/freshmart.json`. Data saved
by the previous browser-only prototype is imported the first time the app runs
with an empty data file. Back up this file to preserve your data.
On static hosting such as GitHub Pages, the app uses browser storage instead;
run `npm start` to save data in the JSON file.

Included screens:
- Dashboard
- Billing
- Item Master
- Masters
- Rate Master
- Weight Master
- Receipt Preview
- Settings

Notes:
- This is a front-end HTML prototype assembled from the supplied Stitch HTML screens, with a local JSON-file persistence API.
- The original page designs and external image/font references are retained.
- Some controls in the original screens may be visual-only until connected to application logic.
- Internet access may be required for externally hosted fonts, Tailwind CDN, and images.
