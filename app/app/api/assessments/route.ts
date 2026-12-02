import {
  errorResponse,
  nullableString,
  optionalString,
  readJsonObject,
  requireString,
} from '@/lib/assessment/http';
import { deleteAssessment, upsertAssessment } from '@/lib/assessment/repository';

export const runtime = 'nodejs';

export async function PUT(request: Request): Promise<Response> {
  try {
    const body = await readJsonObject(request);
    const saved = await upsertAssessment({
      capabilityId: requireString(body, 'capabilityId'),
      specificId: nullableString(body, 'specificId'),
      ladderId: requireString(body, 'ladderId'),
      descriptor: requireString(body, 'descriptor'),
      note: optionalString(body, 'note'),
    });
    return Response.json(saved);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request): Promise<Response> {
  try {
    const body = await readJsonObject(request);
    const result = await deleteAssessment({
      capabilityId: requireString(body, 'capabilityId'),
      specificId: nullableString(body, 'specificId'),
      ladderId: requireString(body, 'ladderId'),
    });
    return Response.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
