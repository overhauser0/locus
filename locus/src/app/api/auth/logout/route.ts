import { handleLogout } from '@locus/shared/server/proxy';

export const POST = (request: Request) => handleLogout(request);
