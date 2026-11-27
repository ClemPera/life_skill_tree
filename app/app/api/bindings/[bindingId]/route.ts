import { errorResponse } from '@/lib/assessment/http';
import { removeBinding } from '@/lib/assessment/repository';

export const runtime = 'nodejs';

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ bindingId: string }> },
): Promise<Response> {
  try {
    const { bindingId } = await context.params;
    return Response.json(await removeBinding(bindingId));
  } catch (error) {
    return errorResponse(error);
  }
}
