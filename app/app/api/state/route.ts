import { errorResponse } from '@/lib/assessment/http';
import { getState } from '@/lib/assessment/repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  try {
    const binding = new URL(request.url).searchParams.get('binding') ?? 'global';
    return Response.json(await getState(binding));
  } catch (error) {
    return errorResponse(error);
  }
}
