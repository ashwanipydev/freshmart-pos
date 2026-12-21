FRESHMART POS

How to run:
1. Install Node.js 24 or newer.
2. Run `npm start` in this folder.
3. Open http://127.0.0.1:3000 in your browser.
4. Use the left sidebar to switch between the supplied screens.

Application data is stored in `data/freshmart.sqlite` using SQLite. Data saved
by the previous browser-only prototype is imported the first time the app runs
with an empty database. Back up the database file to preserve your data.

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
- This is a front-end HTML prototype assembled from the supplied Stitch HTML screens, with a local SQLite persistence API.
- The original page designs and external image/font references are retained.
- Some controls in the original screens may be visual-only until connected to application logic.
- Internet access may be required for externally hosted fonts, Tailwind CDN, and images.
