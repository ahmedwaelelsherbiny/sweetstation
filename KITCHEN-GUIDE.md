# GitHub Pages kitchen dashboard

`kitchen.html` is a static staff dashboard. It signs staff in with Google Identity Services and uses Google Sheets API directly, without changing the existing public Apps Script order intake. The browser keeps the OAuth access token only in memory. It stores the public OAuth client ID in localStorage per browser; never put a client secret or access token in the repository. Signing out clears the page's token/data but does not sign out of Google or revoke its consent.

## One-time Google Cloud setup

1. Create/select a Google Cloud project and enable Google Sheets API.
2. Configure the OAuth consent screen; add staff as test users if in testing. Google may require verification or impose restrictions before broad use.
3. Create an OAuth **Web application** client ID. Add `https://ahmedwaelelsherbiny.github.io` as an authorized JavaScript origin (no path or trailing slash). For a preview, the exact preview origin must also be authorized; localhost is not the browser origin in the sandbox preview.
4. Share the order spreadsheet with each trusted employee as Editor. Every editor has access to the whole sheet. Add the employees to test users as needed.
5. Open the published `kitchen.html`, enter the public client ID, sign in as a permitted editor, consent to the Sheets scope, and verify that orders appear. Test with an unauthorized account too. Refresh and test status changes using a clearly labeled test order, checking the actual sheet afterwards.

The requested `spreadsheets` scope authorizes access to Google Sheets accessible to the signed-in account, not just the configured spreadsheet. The app queries only the configured sheet but Google consent is broader. Staff should use dedicated, trusted Google accounts. Sign-in fails closed when the account has no access, Google consent is unavailable, Sheets API is disabled, the token expires, or the header row is unexpected.

## Operational limitations

* The dashboard is **not** a production-grade transactional system. It reads the row again to detect stale data before a write, but the check and update are separate requests: simultaneous edits or sorting/inserting/deleting rows can still overwrite a newer state or update the wrong row. Do not reorder/delete rows during operation. For dependable multi-user operations, use a transactional backend and audit log instead.
* Direct editors may alter the entire spreadsheet, not just statuses. There is no role-based access or audit history in the app. No credentials or client secret should be committed.
* Auto refresh is every 20 seconds only while the page is open and visible. If refresh fails, displayed orders may be stale; check the sheet and WhatsApp.
* Payment is manual; confirmation requires explicit staff action and does not verify a transfer. Public order intake still uses no-cors and cannot confirm receipt; WhatsApp remains necessary.
* OAuth client configuration and a real Google login cannot be validated with unit tests or without a configured user account. Complete the end-to-end tests above before use. Review Google OAuth consent and privacy requirements before launch.
