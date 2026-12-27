import { handleLocusProxy } from '@locus/shared/server/proxy';

type RouteContext = { params: Promise<{ path: string[] }> };

const proxy = async (request: Request, context: RouteContext) => {
  const { path } = await context.params;
  return handleLocusProxy(request, path, 'locus');
};

export const GET = proxy;
export const POST = proxy;
export const PATCH = proxy;
export const PUT = proxy;
export const DELETE = proxy;
