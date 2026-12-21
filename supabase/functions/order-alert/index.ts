// The database invokes this endpoint using a separate shared secret in Vault.
// No order or customer information is sent to Telegram.
Deno.serve(async (request: Request) => {
  const secret = Deno.env.get('ORDER_ALERT_WEBHOOK_SECRET');
  if (request.method !== 'POST' || !secret || request.headers.get('x-order-alert-secret') !== secret) {
    return new Response('Unauthorized', { status: 401 });
  }
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN');
  const chatId = Deno.env.get('TELEGRAM_CHAT_ID');
  if (!token || !chatId) return new Response('Alert not configured', { status: 503 });
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: '🔔 فيه طلب جديد على Sweet Station. افتح صفحة المطبخ للتفاصيل.' }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return new Response('Alert delivery failed', { status: 502 });
    return new Response('OK');
  } catch {
    return new Response('Alert delivery failed', { status: 502 });
  }
});
