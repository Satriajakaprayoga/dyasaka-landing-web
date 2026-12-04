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
  const { data: profile } = await supabase
    .from('profiles')
    .select('role, is_active')
    .eq('id', user.id)
    .maybeSingle();

  const activeProfile =
    profile && profile.is_active
      ? { role: profile.role as AppRole, is_active: true }
      : null;

  if (isLoginPage) {
    if (!activeProfile) return response;
    const access =
      activeProfile.role === 'owner'
        ? fullAccessMap()
        : await loadAccess(supabase, activeProfile.role);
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

  const access =
    activeProfile.role === 'owner'
      ? fullAccessMap()
      : await loadAccess(supabase, activeProfile.role);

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
): Promise<Record<string, AccessLevel>> {
  const { data } = await supabase
    .from('role_permissions')
    .select('module, access')
    .eq('role', role);

  const map: Record<string, AccessLevel> = {};
  for (const row of data ?? []) {
    map[row.module] = row.access as AccessLevel;
  }
  return map;
}

export const config = {
  matcher: ['/admin/:path*', '/api/admin/:path*'],
};
