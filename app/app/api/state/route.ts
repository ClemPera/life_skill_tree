import { errorResponse } from '@/lib/assessment/http';
import { getState } from '@/lib/assessment/repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  try {
    return Response.json(await getState());
  } catch (error) {
    return errorResponse(error);
  }
}
