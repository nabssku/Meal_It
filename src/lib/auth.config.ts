import type { NextAuthConfig } from "next-auth";
import { resolveAccess } from "@/lib/access-policy";

/**
 * Lightweight auth config — NO database imports.
 * Used by proxy.ts (middleware) to check JWT sessions
 * without loading Prisma or any Node.js-only packages.
 *
 * IMPORTANT: Must include jwt + session callbacks so that
 * `auth.user.role` is available inside the `authorized` callback.
 */
export const authConfig: NextAuthConfig = {
    providers: [],
    pages: {
        signIn: "/login",
    },
    session: {
        strategy: "jwt",
        maxAge: 7 * 24 * 60 * 60, // sesi berakhir setelah 7 hari tidak aktif
        updateAge: 24 * 60 * 60,
    },
    callbacks: {
        /**
         * Pass token.role → session.user.role so the `authorized`
         * callback can read it. No DB access here — purely token-based.
         */
        jwt({ token }) {
            // token.role is already set by auth.ts jwt callback when user logs in.
            // We just need to preserve it here.
            return token;
        },
        session({ session, token }) {
            // Map token.role → session.user.role so authorized() can read it
            if (session.user) {
                (session.user as any).role = token.role as string | undefined;
                if (token.sub) session.user.id = token.sub;
            }
            return session;
        },
        authorized({ auth, request }) {
            const { nextUrl, method } = request;
            const decision = resolveAccess({
                pathname: nextUrl.pathname,
                method,
                isLoggedIn: !!auth?.user,
                role: auth?.user?.role,
            });

            if (decision.type === "redirect") {
                return Response.redirect(new URL(decision.to, nextUrl));
            }
            if (decision.type === "deny") {
                const isUnauthorized = decision.status === 401;
                return Response.json(
                    {
                        error: isUnauthorized
                            ? "Kamu harus login terlebih dahulu."
                            : "Kamu tidak memiliki akses untuk aksi ini.",
                        code: isUnauthorized ? "UNAUTHORIZED" : "FORBIDDEN",
                    },
                    { status: decision.status }
                );
            }
            return true;
        },
    },
};
