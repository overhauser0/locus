import { handleLogin } from '@locus/shared/server/proxy';

export const POST = (request: Request) => handleLogin(request, 'locus');
