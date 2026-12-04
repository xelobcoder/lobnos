import { NextRequest } from 'next/server';
import { proxyBackendRequest } from '../../../../../../../lib/serverBackendProxy';

export const runtime = 'nodejs';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const base = process.env.NODE_ENV === 'development' ? process.env.DEVELOPMENT_BASEURL : process.env.PRODUCTION_BASEURL;
    return proxyBackendRequest(request, ['operations', 'research', 'exports', id, 'download'], base);
}
