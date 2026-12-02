import {
  errorResponse,
  optionalString,
  readJsonObject,
  requireString,
} from '@/lib/assessment/http';
import { addBranch, listBranches, removeBranch } from '@/lib/assessment/repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  try {
    return Response.json(await listBranches());
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const body = await readJsonObject(request);
    const branch = await addBranch({
      branchId: optionalString(body, 'branchId') ?? undefined,
      parentId: optionalString(body, 'parentId'),
      domainId: optionalString(body, 'domainId') ?? undefined,
      label: optionalString(body, 'label') ?? undefined,
      templateId: optionalString(body, 'templateId') ?? undefined,
    });
    return Response.json(branch);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request): Promise<Response> {
  try {
    const body = await readJsonObject(request);
    return Response.json(await removeBranch(requireString(body, 'branchId')));
  } catch (error) {
    return errorResponse(error);
  }
}
