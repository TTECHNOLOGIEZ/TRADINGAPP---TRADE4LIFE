// Vercel runs the tests while building, with real Production keys in the environment.
// Tests must never see them: a real key changes which providers exist, and could spend money.
const REAL = /^(GEMINI|GROQ|OPENAI|OPENROUTER|FINNHUB|TWELVEDATA|FRED|UPSTASH|KV|SUPABASE|NEXT_PUBLIC_SUPABASE|COMPOSIO|TAVILY|ELEVENLABS|ALPACA|SENTRY)_|^(CRON_SECRET|SITE_ACCESS_CODE|AI_DAILY_LIMIT|LIVE_TRADING_ENABLED)$/;

for (const name of Object.keys(process.env)) if (REAL.test(name)) delete process.env[name];
