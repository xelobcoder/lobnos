import { NextRequest } from "next/server";
import { serverBackendRequest } from "../../../../../../lib/serverBackendRequest";

export async function GET(request: NextRequest) {
    try {
        const query = new URLSearchParams(request.nextUrl.searchParams);
        query.set("format", "xlsx");
        const upstream = await serverBackendRequest(`operations/amr/antibiogram?${query.toString()}`, { method: "GET" });
        const headers = new Headers();
        for (const name of ["content-type", "content-disposition", "cache-control"]) {
            const value = upstream.headers.get(name);
            if (value) headers.set(name, value);
        }
        headers.set("Cache-Control", "private, no-store");
        return new Response(upstream.body, { status: upstream.status, headers });
    } catch (error) {
        console.error("[AMR export] proxy failed", error);
        return Response.json({ success: false, message: "The AMR export could not be generated." }, { status: 503 });
    }
}
