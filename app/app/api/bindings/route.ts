import {
  errorResponse,
  readJsonObject,
  requireString,
} from '@/lib/assessment/http';
import { addBinding, listBindings } from '@/lib/assessment/repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  try {
    return Response.json({ bindings: await listBindings() });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const body = await readJsonObject(request);
    return Response.json(await addBinding(requireString(body, 'bindingId')));
  } catch (error) {
    return errorResponse(error);
  }
}
