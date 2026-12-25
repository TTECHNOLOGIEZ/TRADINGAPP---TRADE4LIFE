import { DataError, errorResponse } from '@/lib/data';
import { gradeFromStart } from '@/lib/grading';
import { parseCalls } from '@/lib/validate';

export const maxDuration = 60;

/** Grades the calls a browser holds. Results depend only on market data, never on who asks. */
export async function POST(req: Request) {
  try {
    const calls = parseCalls(await req.json().catch(() => null));
    if (!calls) throw new DataError('Invalid request.', 400, 'bad-request');
    const budget = { pages: 60 };
    const statuses: Record<string, string> = {};
    for (const call of calls) {
      try {
        statuses[call.id] = await gradeFromStart(call, budget);
      } catch {
        // Left out: the browser keeps the old status and tries again later.
      }
    }
    return Response.json({ statuses });
  } catch (e) {
    return errorResponse(e);
  }
}
