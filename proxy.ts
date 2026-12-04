import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import {
  canAccess,
  fullAccessMap,
  landingPath,
  moduleForAdminPath,
  moduleForApiPath,
  type AccessLevel,
  type AppRole,
} from '@/lib/access';
import {
  DATABASE_SETUP_MESSAGE,
  isDatabaseSetupError,
} from '@/lib/db-errors';

// Next.js 16: the middleware convention is renamed to proxy (nodejs runtime).
// Besides session gating, this file enforces module permissions for both
// admin pages and /api/admin/* so a hidden menu item is not an open route.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request: { headers: request.headers } });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    }
  );

  const pathname = request.nextUrl.pathname;
  const isApi = pathname.startsWith('/api/admin');
  const isLoginPage = pathname === '/admin/login';

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    if (isApi) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!isLoginPage) {
      return NextResponse.redirect(new URL('/admin/login', request.url));
    }
    return response;
  }

  // Profil menentukan role, status aktif, dan (untuk staff) penugasan.
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('role, is_active')
    .eq('id', user.id)
    .maybeSingle();

  if (profileError) {
    return handleAuthError(request, response, isApi, profileError);
  }

  const activeProfile =
    profile && profile.is_active
      ? { role: profile.role as AppRole, is_active: true }
      : null;

  // Owner tidak membaca role_permissions; role lain butuh matriks tersebut.
  let access: Record<string, AccessLevel> = {};
  if (activeProfile) {
    const accessResult =
      activeProfile.role === 'owner'
        ? { access: fullAccessMap(), error: null }
        : await loadAccess(supabase, activeProfile.role);

    if (accessResult.error) {
      return handleAuthError(request, response, isApi, accessResult.error);
    }
    access = accessResult.access;
  }

  if (isLoginPage) {
    if (!activeProfile) return response;
    return NextResponse.redirect(
      new URL(landingPath(activeProfile.role, access), request.url),
    );
  }

  if (!activeProfile) {
    if (isApi) {
      return NextResponse.json(
        { error: 'Akun tidak aktif atau belum memiliki profil.' },
        { status: 403 },
      );
    }
    return NextResponse.redirect(
      new URL('/admin/login?error=access', request.url),
    );
  }

  // Halaman akun sendiri selalu boleh.
  if (pathname === '/admin/account') return response;

  const moduleKey = isApi
    ? moduleForApiPath(pathname)
    : moduleForAdminPath(pathname);

  // Route yang tidak dipetakan tetap dilindungi RLS + cek sesi di handler.
  if (!moduleKey) return response;

  const write = isApi
    ? !['GET', 'HEAD', 'OPTIONS'].includes(request.method)
    : false;

  if (canAccess(access[moduleKey], write)) return response;

  if (isApi) {
    return NextResponse.json(
      { error: 'Akun ini tidak memiliki akses untuk tindakan tersebut.' },
      { status: 403 },
    );
  }

  const landing = landingPath(activeProfile.role, access);
  return NextResponse.redirect(
    new URL(landing === pathname ? '/admin/account' : landing, request.url),
  );
}

async function loadAccess(
  supabase: ReturnType<typeof createServerClient>,
  role: AppRole,
): Promise<{
  access: Record<string, AccessLevel>;
  error: unknown | null;
}> {
  const { data, error } = await supabase
    .from('role_permissions')
    .select('module, access')
    .eq('role', role);

  const access: Record<string, AccessLevel> = {};
  for (const row of data ?? []) {
    access[row.module] = row.access as AccessLevel;
  }

  return { access, error };
}

/**
 * A schema error here means the database migrations have not been applied.
 * Do not fall back to the old "any authenticated user" behaviour: that would
 * hand every Supabase account full admin access.
 */
function handleAuthError(
  request: NextRequest,
  response: NextResponse,
  isApi: boolean,
  error: unknown,
): NextResponse {
  const setupRequired = isDatabaseSetupError(error);
  const code = setupRequired ? 'setup' : 'unavailable';
  const message = setupRequired
    ? DATABASE_SETUP_MESSAGE
    : 'Tidak dapat memuat data akses akun. Coba lagi.';

  console.error(`[proxy] ${message}`, error);

  if (isApi) {
    return NextResponse.json(
      {
        error: message,
        code: setupRequired ? 'database_setup_required' : 'auth_unavailable',
      },
      { status: 503 },
    );
  }

  // Let the login page render its notice instead of redirecting to itself.
  if (
    request.nextUrl.pathname === '/admin/login' &&
    request.nextUrl.searchParams.get('error') === code
  ) {
    return response;
  }

  return NextResponse.redirect(
    new URL(`/admin/login?error=${code}`, request.url),
  );
}

export const config = {
  matcher: ['/admin/:path*', '/api/admin/:path*'],
};
