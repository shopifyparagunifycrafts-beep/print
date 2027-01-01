# Label Studio

Label designer and PO-wise label preparation. Runs on one PC (http://127.0.0.1:3200) or hosted on Vercel.

## Start
Double-click `start.bat`. Keep its window open while using the app. Needs Node 22.

After changing the code, delete the `.next` folder (or run `npm run build`) before starting.

## Use
1. **SKU master**: import the "FNSKU & MRP" sheet (download it from Google Sheets as .xlsx).
2. **Purchase orders**: choose the channel, upload the PO (.xlsx or .csv), check the columns, save.
3. Open the PO: pick a template, check each line, preview the labels.
4. **Templates**: design labels. Fields: `{sku} {name} {code} {mrp} {channel} {po} {qty} {monthyear}`;
   `{name?}` prints nothing when empty. `{code}` is the FNSKU for Amazon and the UPC for Blinkit.

`samples/` holds made-up test files.

## Hosted (Vercel)
Set these in the Vercel project (Settings, Environment Variables), then redeploy:

- `APP_PASSWORD`: the sign-in password, at least 10 characters. Without it the hosted app refuses every request.
- `DATABASE_URL`: a Postgres connection string (Supabase: Connect, Transaction pooler). Tables are created
  on first use, prefixed `ls_`, with row level security on.
- `DATABASE_CA` (optional): the database's CA certificate, to verify the server as well as encrypt.

The hosted data is separate from `data/labels.db` on the PC; import the SKU sheets once on the hosted app.

## Data and backup
On a PC everything is stored in `data/labels.db`. "Download backup" saves templates and SKUs as JSON
(there is no restore button yet; copying the `data` folder while the app is closed is a full backup).

## Not built yet
Printing to the DCode printer (queue, pause/cancel, history, reprint), login and staff roles,
dashboard.

## Checks
`npm test` renders labels and decodes their barcodes in software. It does not replace scanning a printed label.
