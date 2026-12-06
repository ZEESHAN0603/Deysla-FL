import { handleChatTurn } from '../../../src/server/ai/chatbotService.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const chatRateLimits = new Map<string, { count: number; resetAt: number }>();
const CHAT_RATE_LIMIT = 20;
const CHAT_WINDOW_MS = 60_000;

function checkChatRateLimit(ip: string): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  const entry = chatRateLimits.get(ip);
  if (!entry || now > entry.resetAt) {
    chatRateLimits.set(ip, { count: 1, resetAt: now + CHAT_WINDOW_MS });
    return { allowed: true };
  }
  if (entry.count >= CHAT_RATE_LIMIT) {
    return { allowed: false, retryAfterSeconds: Math.ceil((entry.resetAt - now) / 1000) };
  }
  entry.count += 1;
  return { allowed: true };
}

export async function POST(request: Request): Promise<Response> {
  try {
    const forwardedFor = request.headers.get('x-forwarded-for');
    const clientIp = forwardedFor ? forwardedFor.split(',')[0].trim() : '127.0.0.1';

    const rate = checkChatRateLimit(clientIp);
    if (!rate.allowed) {
      return Response.json(
        {
          success: false,
          error: `Too many chat messages. Please wait ${rate.retryAfterSeconds} seconds.`,
        },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return Response.json({ success: false, error: 'Invalid JSON request payload.' }, { status: 400 });
    }

    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message || message.length > 2000) {
      return Response.json(
        { success: false, error: 'Message is required (1 to 2000 characters).' },
        { status: 400 }
      );
    }

    const language = body.language === 'ar' ? 'ar' : 'en';
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId.slice(0, 100) : undefined;
    const history = Array.isArray(body.history)
      ? body.history
          .filter(
            (h: any) =>
              h &&
              (h.role === 'user' || h.role === 'assistant') &&
              typeof h.content === 'string'
          )
          .slice(-8)
      : [];

    const result = await handleChatTurn({ sessionId, message, language, history });
    return Response.json(result);
  } catch (err: any) {
    console.error('[DEYSLA /api/chat Error]', err);
    return Response.json(
      {
        success: false,
        error: err?.message || 'Chatbot service temporarily unavailable.',
      },
      { status: 500 }
    );
  }
}
