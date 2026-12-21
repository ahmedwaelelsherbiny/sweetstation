# Sweet Station home-screen app

Sweet Station can be installed from its HTTPS website. It is the same site, not a separate App Store or Google Play listing.

- **iPhone/iPad:** open the site in Safari, tap Share, then Add to Home Screen. The app opens separately from Safari.
- **Android:** use the site's Add to home screen button when the install prompt is available, or the browser menu's Install app / Add to Home Screen option. Browser support and wording vary.
- **Staff:** open the installed app, use Staff login and sign in. The installed app may have a separate session from the browser, so signing in again can be necessary. On shared devices, sign out after use.

An internet connection is required to order, track an order, and use staff pages. When a navigation fails offline, the service worker displays only a generic offline message. It does not cache orders, staff pages, API responses, credentials, or tracking information. Reconnect and retry; the offline message is not confirmation that an order was placed. Existing checkout safeguards against duplicate submissions remain in place.

For changes to the offline notice, increment the `sweetstation-offline-v1` cache name in `service-worker.js`. Test changes on HTTPS (or localhost); service workers cannot register on ordinary insecure HTTP.
