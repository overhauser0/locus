import { handleSessionCheck } from '@locus/shared/server/proxy';

export const GET = (request: Request) => handleSessionCheck(request, 'locus');
