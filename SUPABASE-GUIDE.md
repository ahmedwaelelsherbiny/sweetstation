# Sweet Station – Supabase setup

**Deployment state:** The initial schema is followed by `supabase/migrations/202612200001_order_limits.sql` and `202612200002_enable_customer_orders.sql` and `202612200003_order_tracking.sql`; the second enables public order creation and the third adds limited order tracking and `orderingEnabled` is true. The Sweet Station Supabase project has these migrations applied. Prices for the seven displayed cart items were confirmed by the owner. The unpictured individual leopard option is disabled; other inquiry items do not enter the cart. Existing Google Sheets orders are not migrated. `kitchen-demo.html` is fictional local-only data, not the real dashboard.

The database has a basic ten-minute volume cap (30 new orders overall and 3 per normalized phone), but phones are unverified and attackers can exhaust the shared cap; it is not CAPTCHA, identity verification or complete anti-bot protection. Monitor orders and contact customers before fulfillment. A real browser-to-kitchen end-to-end test and further security, spam and availability measures remain important.

## Set up (project owner)

1. Create a Supabase project, select the appropriate region and securely store its database password yourself. Enable the Data API and email/password authentication.
2. Open the project SQL Editor and execute `supabase/schema.sql` in full. The SQL creates a private `sweetstation` schema and public RPC functions. Apply all migrations in order; the second migration enables public order creation and the third adds customer tracking. `ss_create_order` validates orders and calculates prices server-side. Staff RPCs require the current authenticated user's ID in `sweetstation.staff`. The schema uses its own dedicated objects and initial sample catalog.
3. In Authentication settings, **disable public signups**. In Authentication → Users create an email/password account for each trusted employee and complete any necessary email confirmation. Use a strong unique password; do not put passwords in files or messages. In SQL Editor, as the project owner, add each account to staff:

   ```sql
   insert into sweetstation.staff (user_id)
   select id from auth.users where email = 'EMPLOYEE_EMAIL_HERE'
   on conflict (user_id) do nothing;
   ```

   Replace the example locally with the actual email. Verify a row was added. Do not share database-owner access with staff. All staff in this version can view customer information and update order/payment status; there are no separate kitchen/manager roles.
4. From the Supabase project settings obtain the **Project URL** and **publishable key** (or legacy **anon** key). Put only those public values into `supabase-config.js`, then publish the site. **Never place a secret key, `service_role` key, DB password, user password, or access token in the repository or frontend.** The public key is not an authorization mechanism; the database security controls are essential.
5. The ten currently orderable product prices were confirmed by the owner; the individual leopard item remains unavailable. When changing prices, update both `sweetstation.menu` and `index.html`. The server rejects orders when the customer's displayed subtotal differs from the server catalog.
6. Verify end-to-end with synthetic data: order as an unauthenticated visitor and confirm the exact subtotal/delivery fee and unique order ID; sign in at `kitchen.html` with an authorized staff account, move status and verify from another signed-in session; test stale conflicting changes; verify an unlisted account and an anonymous client cannot list/update orders; verify transfer status is not automatically confirmed. Do not use real customer data in tests.

## Important limitations / production readiness

* Public order creation can still be abused despite the basic database cap. Add stronger bot prevention and monitoring (for example a protected Edge Function and gateway), review security/RLS and quotas, and complete a real browser-to-kitchen test. The shared cap can temporarily block genuine customers during a flood.
* The GitHub Pages frontend must use HTTPS. Orders are created server-side only after confirmation; if the network fails the cart stays intact and the browser reuses the same request ID during retry when session storage is available. A lost response may still mean the order was recorded; customers should contact the shop before retrying with different details. Idempotency is only per pending request ID, not a complete durable queue. If session storage is unavailable and the page is closed, retries can duplicate orders.
* The server rejects stale status changes using an integer `version`. The kitchen polls every 15 seconds while open, not in real time; it displays at most the latest 200 orders. Network failures leave stale data on screen and actions disabled until a successful refresh. Staff sessions live only in memory, expire, and require sign-in again; no automatic token refresh is implemented.
* All staff can view names, phones, addresses and update payment statuses. Payment by InstaPay/wallet is manual, not connected to a payment gateway; marking paid is a manual action. Backups, retention/privacy policy, incident response, separate roles, audit trail and operational monitoring need additional work.
* Do not delete `sweetstation.staff`, `menu` or `orders` to rerun the schema. Menu seed insertion preserves existing rows. Review the SQL before applying it to an existing Supabase project; backups are recommended.

## Customer tracking and staff dashboard

* After a successful order, the browser saves the most recent random order UUID as `ss_last_order_id` in local storage, and displays it. It is a bearer capability: anyone who has it can see that order's status and creation time via the public tracking RPC. Do not put the UUID in a URL or share it publicly; the public RPC must never return customer, address, payment or item details. The tracking page polls every 15 seconds only while open. Customers who clear browser storage or change devices need to keep their number to look it up.
* Staff can filter and search the latest 200 orders only. Counts and search are derived from those loaded records, not a historical or storewide report. Access remains limited to authorized staff, all of whom can see full customer details. The page refreshes every 15 seconds while open, not push notifications, and should not be relied on for out-of-browser alerts.
* Functionality was tested with a rolled-back synthetic order against the project's database and automated UI tests. The actual browser-to-Supabase flow still needs a real-world synthetic test; do not interpret database tests as proof of browser networking, CORS or real payments.

### جدولة التسليم

الهجرة `supabase/migrations/202612200026_order_schedule.sql` تضيف `delivery_date` و`delivery_time` كحقول nullable للطلبات القديمة. الطلبات الجديدة لازم ترسل `deliveryDate` و`deliveryTime`، والوقت بين 12:00 ظهرًا و24:00 (منتصف الليل) بتوقيت `Africa/Cairo`؛ `00:00` تُحوّل إلى نهاية اليوم `24:00`. في يوم التسليم نفسه يقفل استقبال طلبات جديدة للتوصيل والاستلام عند 12:00 ظهرًا، لكن إعادة إرسال نفس `request_id` وبيانات الطلب الأصلية ترجع الإيصال قبل تطبيق القفل. الطلبات القديمة بغیر موعد تفضل `NULL` وتظل قابلة للعرض والتتبع وإعادة المحاولة. الموظف يرى الموعد في المطبخ والمبيعات والفاتورة والتتبع، وليس لديه حقل لتعديله. انشر واجهة Checkout الجديدة قبل تطبيق الهجرة على المشروع الحي حتى لا تُرفض الطلبات من الواجهة القديمة.

### تعديل الطلب من المبيعات

الموظف المصرّح له يستطيع تعديل بيانات العميل وكميات الأصناف وأسعارها من آخر 200 طلب في صفحة المبيعات. السعر المعدّل يخص الطلب فقط ولا يغيّر أسعار المنيو. يحسب الخادم الإجمالي مع رسوم التوصيل الموجودة، ويتحقق من رقم نسخة الطلب لتجنب الكتابة فوق تعديل آخر. لو تغيرت الأصناف أو الأسعار في طلب مؤكد الدفع، ترجع حالة الدفع إلى «بانتظار المراجعة» لتأكيدها من جديد. تُحفظ نسخة قبل وبعد التعديل في سجل خاص غير متاح للوصول المباشر من حسابات الموقع؛ السجل يحتوي بيانات الطلب الشخصية ويجب التعامل معه وفق سياسة الاحتفاظ بالبيانات.

### الإلغاء والطباعة

بناءً على اختيار صاحب المحل، إلغاء الطلب يحذفه فورًا ونهائيًا من الطلبات، والتتبع، والتقارير، وسجل تعديلاته؛ اطبع الفاتورة قبل الإلغاء إن احتجتها وسوِّ أي مبالغ مدفوعة أولًا. يبقى رقم UUID فقط في قائمة محمية لمنع إعادة إنشاء نفس الطلب من محاولة شبكة قديمة. في المطبخ يوجد زر طباعة لكل طلب، وفي المبيعات زر لطباعة التقرير المعروض للفترة المختارة. يمكن اختيار الحفظ PDF من نافذة الطباعة إذا دعمه المتصفح.


### Security hardening and limitations

* Kitchen and sales pages use a restrictive Content Security Policy and disallow native form submissions. The client refuses backend requests from HTTP pages; always open the HTTPS site. This is defense in depth, not a substitute for server-side HTTPS enforcement or security headers. In GitHub Pages settings enable **Enforce HTTPS** after DNS and certificate checks succeed.
* The dashboard clears its in-memory session and displayed order data after 30 minutes without pointer or keyboard activity. This is a local screen lock, not server-side token revocation: an already issued access token may remain valid until it expires. It does not replace device locking. Automatic refresh and alerts do not count as activity.
* Public signup is disabled and staff-only functions check membership server-side. The public anon key is intentionally public. Never embed service credentials or share passwords. The order tracking UUID is sensitive.
* MFA for the store staff login is not implemented. Configure strong unique passwords, enable MFA for the GitHub/Supabase *owner accounts*, and add staff MFA only together with an enrollment and recovery flow. Public ordering still lacks strong bot protection: basic shared/phone rate limits can be exhausted, so CAPTCHA/gateway protections, alerting, verified backups and an incident response process remain necessary.

### حساب المبيعات والشحن

تقرير المبيعات (بما فيه المدفوع، غير المدفوع، الأيام وطرق الدفع) يحسب قيمة المنتجات فقط دون رسوم التوصيل، بناءً على تاريخ إنشاء الطلب بتوقيت القاهرة. الدفع مؤكد يدويًا ويعني جزء المنتجات من الطلبات التي وُسمت مدفوعة، وليس حركة نقدية منفصلة. يظل الشحن مضافًا لإجمالي طلب العميل وفاتورة المطبخ؛ الطلبات الملغاة تُحذف ولا تظهر في التقرير.

### تنبيه تليجرام للطلبات الجديدة

بعد نشر الوظيفة ثم تطبيق الهجرة `20261227120000_order_alert_invoice.sql`، ترسل عند إدراج طلب جديد بيانات الطلب إلى وظيفة `order-alert` عبر سر التحقق. تبني الوظيفة فاتورة PDF عربية على الخادم وتشمل بيانات العميل والأصناف والأسعار والموعد وحالة الدفع، ثم ترسلها إلى تيليجرام باستخدام `sendDocument` مع ملخص مختصر. تُرسل بيانات العميل داخل PDF فقط إلى `TELEGRAM_CHAT_ID` المحدد، ولا تضعها في صفحة العميل أو في سجلات الأخطاء. تستخدم الفاتورة تسميات عربية وأرقامًا لاتينية واضحة في قيم التاريخ والوقت والمبالغ.

تحتاج الوظيفة إلى الأسرار `TELEGRAM_BOT_TOKEN` و`TELEGRAM_CHAT_ID` و`ORDER_ALERT_WEBHOOK_SECRET` في Edge Functions، ونفس سر التحقق في Vault بالاسم `order_alert_webhook_secret`. الخط العربي واللاتيني المشتق من IBM Plex Sans Arabic ومسمى `Sweet Station Invoice` مضمّن داخل مصدر الوظيفة بصيغة WOFF؛ احتفظ بكل الرموز وخرائط الحروف وحذف فقط تعليمات الطباعة، ورخصته في `FONT-LICENSE.txt`. لا تحتاج الوظيفة إلى تنزيل ملف خط أو قراءة ملفات من القرص. تُحمّل حزم PDF وترتيب النص ثنائي الاتجاه عبر npm عند التشغيل. تستخدم الفاتورة دوال `time-format.js` نفسها الخاصة بالواجهة؛ عند تعديلها شغّل `python3 scripts/build-order-alert.py` وأعد نشر الوظيفة. لا تضف قيم الأسرار إلى المستودع أو تشاركها. يجب أن يكون صاحب الحساب قد بدأ المحادثة مع البوت.

الإرسال غير متزامن وبأفضل جهد: تعطل تليجرام أو الشبكة قد يمنع وصول التنبيه والفاتورة، ولا توجد إعادة محاولة تلقائية أو إشعارات لتغييرات الحالة. إعادة إرسال نفس `request_id` للطلب نفسه لا تُنشئ صفًا جديدًا، لكن إعادة محاولة شبكة مستقلة قد تُرسل تنبيهًا مرة أخرى. لا يمنع فشل التنبيه إنشاء الطلب؛ راجع المطبخ باستمرار. طلبات الاختبار الوهمية ترسل تنبيهًا وفاتورة حقيقية أيضًا، لذا استخدم بيانات وهمية فقط وتحقق من المرفق نفسه. اختبار `tests/manual/order-alert-invoice.ts` يستخدم Telegram mocked ولا يرسل شيئًا. دوران سر التحقق يستلزم تحديث نسختيه في Vault وEdge Functions معًا. أثناء النشر حدّث الوظيفة أولًا مع الاحتفاظ بـ`verify_jwt=false` ودعم Payload القديم `{}` برسالة عامة مؤقتًا، ثم طبّق الهجرة؛ لا تغيّر مفاتيح الأسرار أو مستلم `TELEGRAM_CHAT_ID`.

لإعادة النشر عبر أداة Supabase connector المستخدمة في هذا المشروع، استخدم محتوى `supabase/functions/order-alert/hosted.ts` كملف بدء صغير. يحمّل `handler.ts` من commit مثبت في `HANDLER_REF` عبر GitHub API ثم يستورده كوحدة `data:` عند الطلب؛ لا تستبدله باستيراد HTTPS ثابت لأن بعض مسارات النشر تفشل في Boot. يحمّل Bootstrap نفسه حزم PDF npm ويمررها إلى handler عبر `loadDependencies` كسولًا؛ لا تضع imports npm داخل وحدة `data:` لأن Supabase لا يضمّها إلى dependency graph. حدّث `HANDLER_REF` إلى commit يحتوي على handler المطلوب عند تغيير التنفيذ، ودفع التغييرات، ثم حدّث الوظيفة واختبر رفض سر غير صحيح قبل تطبيق الهجرة. `index.ts` يبقى النسخة الذاتية الكاملة لنشر Supabase CLI التقليدي. لا يعني نجاح نشر الوظيفة أو توليد PDF تجريبيًا أنه تم إرسال تنبيه حقيقي إلى تليجرام.

### رقم الطلب ورابط التتبع

لكل طلب رقم ظاهر من 6 أرقام للمطبخ والعميل، لكنه ليس وسيلة للوصول إلى بيانات التتبع. يظل رابط التتبع الخاص هو وسيلة الوصول؛ يجب على العميل الاحتفاظ به وعدم مشاركته. الأرقام لا يعاد استخدامها بعد إلغاء الطلب، والطلبات القديمة تحتفظ برابط UUID السابق. التسلسل يتوقف قبل تجاوز 999999 ويجب التخطيط لتوسيعه قبل نفاده. لا يعد احتفاظ المتصفح بالرابط بديلًا عن نسخه وحفظه.

### إدارة المنيو

صفحة `/menu-admin.html` للموظفين المصرّح لهم فقط: تعديل الاسم بالعربي والإنجليزي، الوصف، السعر، الصورة وحالة التوفر لكل حجم من الأصناف الحالية. لا تضيف الصفحة أصنافًا جديدة. الصور المرفوعة عامة للزوار، وتقبل JPG وPNG وWebP حتى 2 ميجابايت للصورة. قد تبقى الصور القديمة أو الصور المرفوعة قبل فشل الحفظ في التخزين؛ راقب الاستهلاك ونظّفها بحذر بعد التأكد أنها غير مستخدمة. الطلبات السابقة تحتفظ بأسماء الأصناف والأسعار المسجلة عند الطلب، وحتى عند تعديل بيانات الطلب يبقى اسم الصنف الأصلي إن كان موجودًا فيه.

المنتج غير المتاح لا يقبله الخادم عند الطلب حتى من صفحة قديمة. الموقع يعطل الطلب عند تعذر تحميل المنيو ويطلب تحديث الصفحة، كما يتحقق الخادم من السعر. سعر قطعة الليوبارد غير مؤكد؛ لا يمكن إتاحتها قبل تأكيد السعر صراحة في صفحة الإدارة. فتح الصفحة في أكثر من جهاز يستخدم رقم إصدار لكل منتج لمنع الكتابة فوق تعديل أحدث.

### الوصفات وعنوان التوصيل

قبل نشر واجهة الوصفات، طبّق الهجرتين `202612200014_delivery_address.sql` ثم `202612200015_recipes.sql` على مشروع Supabase المناسب، بعد التحقق من توافق نسخة قاعدة البيانات. إدارة الوصفات متاحة للموظفين المصرّح لهم فقط؛ الحاسبة تغيّر كميات المكونات تناسبيًا ولا تخصم المخزون أو تحوّل الوحدات تلقائيًا. تعديل الوصفة المتزامن يستخدم رقم نسخة لمنع الكتابة فوق تعديل آخر.

عنوان التوصيل الجديد يخضع للتحقق في الواجهة والخادم: عشرة أحرف على الأقل، كلمتان وستة أحرف أو أرقام. يساعد ذلك على منع المدخلات القصيرة لكنه لا يضمن أن العنوان حقيقي أو قابل للتوصيل. إعادة المحاولة المطابقة لطلب قديم محفوظ تبقى ممكنة حتى لو كان عنوانه أقصر.

### المصروفات والنتيجة التقديرية

صفحة المصروفات من المبيعات تتطلب هجرة `202612200016_expenses.sql` وتستخدم نفس صلاحية الموظفين. كل مصروف يُسجَّل بتاريخ ونوع ثابت أو متغير وبند ومبلغ، مع سجل تدقيق للتعديلات والحذف ومنع الكتابة على نسخة قديمة. المصاريف الثابتة لا تتكرر تلقائيًا، ولا ترتبط بالمخزون. يعرض التقرير بحد أقصى 500 بند للفترة مع تنبيه إذا كان هناك أكثر؛ الإجماليات تشمل كل البنود، ويمكن تقليل الفترة لطباعة البقية.

النتيجة التقديرية = مبيعات المنتجات المطلوبة غير الملغاة، بما فيها غير المدفوع ودون التوصيل، حسب تاريخ إنشاء الطلب بتوقيت القاهرة، ناقص المصروفات المسجلة بتاريخها خلال نفس الفترة. ليست تدفقًا نقديًا أو صافي ربح محاسبيًا معتمدًا؛ دقتها تعتمد على تسجيل المصروفات وعدم تكرارها، ولا تُحسب تكلفة المخزون المستهلك أو الضرائب تلقائيًا. الإهلاك لا يُحسب من أصل أو عمر افتراضي؛ يُدخل الموظف قيمته وتاريخه يدويًا. تواريخ المصروفات تُدخل يدويًا، لذا ينبغي اتباع طريقة ثابتة لتسجيل الفواتير والمشتريات.

قسم الإهلاك في `sales.html` يتطلب هجرة `202612200028_depreciation.sql`. الدالة `ss_save_depreciation` تحفظ قيمة الإهلاك كصف `إهلاك` في دفتر المصروفات بنوع `fixed` وتصنيف `other`، مع سجل تدقيق وصلاحية الموظفين. الدالة `ss_depreciation_report` تعطي إجمالي الفترة وآخر 100 سجل. لأن الصف داخل `other_expenses` في `ss_paid_net_profit_report`، يخصم صافي الربح الإهلاك مرة واحدة فقط؛ لا حاجة لجدول أصول أو خصم إضافي.
