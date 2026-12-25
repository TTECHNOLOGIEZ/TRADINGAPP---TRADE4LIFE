import { gradeOpenCalls } from '@/lib/calls';
import { redisConfig } from '@/lib/redis';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

/** Run by the host's scheduler, which sends CRON_SECRET as a bearer token. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return Response.json({ error: 'Not allowed.' }, { status: 401 });
  if (!redisConfig()) return Response.json({ skipped: 'Redis is not configured.' });
  try {
    const result = await gradeOpenCalls();
    console.log('Scheduled grading', result);
    return Response.json(result);
  } catch (e) {
    console.error('Scheduled grading failed', e instanceof Error ? e.message : e);
    return Response.json({ error: 'Grading failed.' }, { status: 502 });
  }
}
