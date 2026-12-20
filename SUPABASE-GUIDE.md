# Sweet Station – Supabase setup

**Ordering is paused for public preview:** the SQL revokes anonymous/authenticated execution of `ss_create_order`, and `orderingEnabled` is false in `supabase-config.js`. Do not enable either without implementing anti-abuse controls, confirming prices and testing end-to-end. The staff dashboard remains available to authorized users.

This branch prepares a new backend; it does **not** create or configure a hosted Supabase project. It replaces the storefront's Google Sheets order submission with a validated Supabase RPC when deployed. Existing Google Sheets orders are **not migrated** and need a separate migration if required. The demo page `kitchen-demo.html` remains local-only and should never be mistaken for the real dashboard `kitchen.html`.

## Set up (project owner)

1. Create a Supabase project, select the appropriate region and securely store its database password yourself. Enable the Data API and email/password authentication.
2. Open the project SQL Editor and execute `supabase/schema.sql` in full. The SQL creates a private `sweetstation` schema and public RPC functions. `ss_create_order` validates orders and calculates prices server-side, but its public execution is currently revoked for preview. Staff RPCs require the current authenticated user's ID in `sweetstation.staff`. The schema uses its own dedicated objects and initial sample catalog.
3. In Authentication settings, **disable public signups**. In Authentication → Users create an email/password account for each trusted employee and complete any necessary email confirmation. Use a strong unique password; do not put passwords in files or messages. In SQL Editor, as the project owner, add each account to staff:

   ```sql
   insert into sweetstation.staff (user_id)
   select id from auth.users where email = 'EMPLOYEE_EMAIL_HERE'
   on conflict (user_id) do nothing;
   ```

   Replace the example locally with the actual email. Verify a row was added. Do not share database-owner access with staff. All staff in this version can view customer information and update order/payment status; there are no separate kitchen/manager roles.
4. From the Supabase project settings obtain the **Project URL** and **publishable key** (or legacy **anon** key). Put only those public values into `supabase-config.js`, then publish the site. **Never place a secret key, `service_role` key, DB password, user password, or access token in the repository or frontend.** The public key is not an authorization mechanism; the database security controls are essential.
5. The initial menu prices in `sweetstation.menu` and the eight prices in `index.html` are examples. Set the real prices in both places before accepting orders. The server rejects orders when the customer's displayed subtotal differs from the server catalog. The mini-cookie assortment is inquiry-only and does not enter the cart.
6. Verify end-to-end with synthetic data: order as an unauthenticated visitor and confirm the exact subtotal/delivery fee and unique order ID; sign in at `kitchen.html` with an authorized staff account, move status and verify from another signed-in session; test stale conflicting changes; verify an unlisted account and an anonymous client cannot list/update orders; verify transfer status is not automatically confirmed. Do not use real customer data in tests.

## Important limitations / production readiness

* This is **not yet production-ready**: public order creation can be abused or spammed. Add server-side rate limiting, bot prevention and monitoring (for example a properly protected Edge Function and gateway), review security/RLS with a Supabase project, and run end-to-end tests before accepting real customer data. No real Supabase deployment was available during implementation; SQL, policies, authentication, CORS, RPC return formats and quotas must be verified in your project.
* The GitHub Pages frontend must use HTTPS. Orders are created server-side only after confirmation; if the network fails the cart stays intact and the browser reuses the same request ID during retry when session storage is available. A lost response may still mean the order was recorded; customers should contact the shop before retrying with different details. Idempotency is only per pending request ID, not a complete durable queue. If session storage is unavailable and the page is closed, retries can duplicate orders.
* The server rejects stale status changes using an integer `version`. The kitchen polls every 15 seconds while open, not in real time; it displays at most the latest 200 orders. Network failures leave stale data on screen and actions disabled until a successful refresh. Staff sessions live only in memory, expire, and require sign-in again; no automatic token refresh is implemented.
* All staff can view names, phones, addresses and update payment statuses. Payment by InstaPay/wallet is manual, not connected to a payment gateway; marking paid is a manual action. Backups, retention/privacy policy, incident response, separate roles, audit trail and operational monitoring need additional work.
* Do not delete `sweetstation.staff`, `menu` or `orders` to rerun the schema. Menu seed insertion preserves existing rows. Review the SQL before applying it to an existing Supabase project; backups are recommended.
