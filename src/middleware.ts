import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = ["/login", "/api/cron", "/api/v1", "/api/reports", "/manifest.webmanifest", "/sw.js", "/icons"];

function setupProblem(message: string) {
  return new NextResponse(
    `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:system-ui;padding:24px;max-width:560px;margin:auto"><h1 style="font-size:22px">App setup is not finished</h1><p>${message}</p><p>In Vercel: Settings &rarr; Environment Variables, check the names and values, then Deployments &rarr; &#8943; &rarr; Redeploy.</p></body>`,
    { status: 503, headers: { "content-type": "text/html; charset=utf-8" } },
  );
}

export async function middleware(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const missing = [
    !url && "NEXT_PUBLIC_SUPABASE_URL",
    !key && "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  ].filter(Boolean);
  if (missing.length) return setupProblem(`Missing: ${missing.join(", ")}.`);
  if (!/^https?:\/\/[^/]+$/.test(url!.trim().replace(/\/$/, "")))
    return setupProblem("NEXT_PUBLIC_SUPABASE_URL should look like https://abcd1234.supabase.co (nothing after .co).");

  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    url!.trim().replace(/\/$/, ""),
    key!.trim(),
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  let user = null;
  try {
    ({
      data: { user },
    } = await supabase.auth.getUser());
  } catch {
    return setupProblem("The app could not reach Supabase. Check NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.");
  }

  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC_PATHS.some((p) => path.startsWith(p));
  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|svg|ico)$).*)"],
};
