/**
 * Kebijakan akses terpusat untuk halaman dan REST API.
 * Dipakai proxy.ts (middleware). Tanpa import server/DB supaya bisa diuji langsung.
 *
 * Proxy hanya membaca role dari JWT. Keputusan akhir tetap dicek ulang ke
 * database oleh guard di src/lib/session-guard.ts.
 */

export type AccessDecision =
  | { type: "allow" }
  | { type: "redirect"; to: string }
  | { type: "deny"; status: 401 | 403 };

type ApiRule = {
  path: string;
  /** Kosong berarti semua method. */
  methods?: string[];
  /** Kosong berarti cukup login. */
  roles?: string[];
};

const WRITE_METHODS = ["POST", "PUT", "PATCH", "DELETE"];

const API_RULES: ApiRule[] = [
  { path: "/api/admin", roles: ["admin"] },
  { path: "/api/vendor", roles: ["vendor", "admin"] },
  { path: "/api/upload", roles: ["vendor", "admin"] },
  { path: "/api/menus", methods: WRITE_METHODS, roles: ["vendor", "admin"] },
  { path: "/api/reviews", methods: WRITE_METHODS },
  { path: "/api/orders" },
  { path: "/api/user" },
  { path: "/api/ai-chat" },
];

const AUTH_PAGES = ["/login", "/admin/login", "/vendor/login", "/vendor/register"];

/** Halaman khusus role "user"; vendor dan admin dialihkan ke portalnya. */
const USER_ONLY_PAGES = [
  "/dashboard",
  "/profile",
  "/profile-setup",
  "/meal-planner",
  "/wallet",
  "/history",
  "/menus",
  "/vendors",
];

/** Halaman yang butuh login, tanpa batasan role. */
const LOGIN_PAGES = ["/orders", "/premium", "/ai-chat"];

const ALLOW: AccessDecision = { type: "allow" };

/** Cocok per segmen: "/vendor" cocok dengan "/vendor/menu", bukan "/vendors". */
function isUnder(pathname: string, base: string) {
  return pathname === base || pathname.startsWith(`${base}/`);
}

export function homeForRole(role?: string) {
  if (role === "admin") return "/admin/dashboard";
  if (role === "vendor") return "/vendor/dashboard";
  return "/dashboard";
}

function resolveApiAccess(pathname: string, method: string, isLoggedIn: boolean, role?: string): AccessDecision {
  const rule = API_RULES.find(
    (r) => isUnder(pathname, r.path) && (!r.methods || r.methods.includes(method.toUpperCase()))
  );
  if (!rule) return ALLOW;
  if (!isLoggedIn) return { type: "deny", status: 401 };
  if (rule.roles && !rule.roles.includes(role ?? "")) return { type: "deny", status: 403 };
  return ALLOW;
}

export function resolveAccess(input: {
  pathname: string;
  method?: string;
  isLoggedIn: boolean;
  role?: string;
}): AccessDecision {
  const { pathname, method = "GET", isLoggedIn, role } = input;

  if (isUnder(pathname, "/api")) {
    return resolveApiAccess(pathname, method, isLoggedIn, role);
  }

  if (AUTH_PAGES.some((page) => isUnder(pathname, page))) {
    return isLoggedIn ? { type: "redirect", to: homeForRole(role) } : ALLOW;
  }

  const isAdminPage = isUnder(pathname, "/admin");
  const isVendorPage = isUnder(pathname, "/vendor");
  const isUserPage = USER_ONLY_PAGES.some((page) => isUnder(pathname, page));
  const isLoginPage = LOGIN_PAGES.some((page) => isUnder(pathname, page));

  if (!isLoggedIn) {
    if (isAdminPage) return { type: "redirect", to: "/admin/login" };
    if (isVendorPage) return { type: "redirect", to: "/vendor/login" };
    if (isUserPage || isLoginPage) return { type: "redirect", to: "/login" };
    return ALLOW;
  }

  const isBlocked =
    role === "admin"
      ? isUserPage
      : role === "vendor"
        ? isAdminPage || isUserPage
        : isAdminPage || isVendorPage;

  return isBlocked ? { type: "redirect", to: homeForRole(role) } : ALLOW;
}
