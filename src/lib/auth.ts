import "server-only";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { authConfig } from "@/lib/auth.config";

/**
 * KodeLokal SSO (OIDC). Auth server: https://auth.kodelokal.store
 * Klaim dari UserInfo: sub, name, email, picture, app_role, app_profile, global_role.
 * `app_role` dipakai untuk RBAC di aplikasi ini (bukan `global_role`).
 */
const KODELOKAL_ISSUER = process.env.KODELOKAL_ISSUER || "https://auth.kodelokal.store";

/** Memetakan role aplikasi SSO ke role internal Mealit. */
function mapAppRole(appRole?: string | null): string {
  if (appRole === "admin") return "admin";
  return "user";
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    {
      id: "kodelokal",
      name: "KodeLokal",
      type: "oidc",
      issuer: `${KODELOKAL_ISSUER}/api/auth`,
      wellKnown: `${KODELOKAL_ISSUER}/.well-known/openid-configuration`,
      clientId: process.env.KODELOKAL_CLIENT_ID,
      clientSecret: process.env.KODELOKAL_CLIENT_SECRET,
      client: { token_endpoint_auth_method: "client_secret_basic" },
      checks: ["pkce", "state"],
      // id_token KodeLokal hanya membawa sub, app_role, app_profile, global_role.
      // Email/name/picture ada di endpoint UserInfo, jadi wajib ambil dari sana.
      idToken: false,
      authorization: {
        params: { scope: "openid profile email offline_access" },
      },
      profile(profile) {
        return {
          id: profile.sub,
          name: profile.name,
          email: profile.email,
          image: profile.picture,
          appRole: profile.app_role,
          appProfile: profile.app_profile,
          globalRole: profile.global_role,
        } as any;
      },
    },
    Credentials({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        const user = await prisma.user.findUnique({
          where: { email: credentials.email as string },
        });

        if (!user || !user.password) return null;

        const isValid = await bcrypt.compare(
          credentials.password as string,
          user.password
        );

        if (!isValid) return null;

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image,
        };
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async signIn({ user, account, profile }) {
      if (account?.provider === "kodelokal") {
        if (!user.email) return false;

        const existingUser = await prisma.user.findUnique({
          where: { email: user.email },
        });

        if (!existingUser) {
          // Pengguna baru dari SSO: role mengikuti app_role di KodeLokal.
          await prisma.user.create({
            data: {
              email: user.email,
              name: user.name,
              image: user.image,
              role: mapAppRole((profile as any)?.app_role),
            },
          });
        } else {
          // Pengguna lama: jangan turunkan role. Sinkronkan hanya bila admin.
          if (
            (profile as any)?.app_role === "admin" &&
            existingUser.role !== "admin"
          ) {
            await prisma.user.update({
              where: { id: existingUser.id },
              data: { role: "admin" },
            });
          }
        }
      }
      return true;
    },
    async jwt({ token, user, account }) {
      // Saat pertama kali login (ada `user`): ambil user DB berdasarkan email.
      if (user) {
        const dbUser = await prisma.user.findUnique({
          where: { email: user.email as string },
          select: { id: true, role: true, name: true, image: true, email: true },
        });
        if (dbUser) {
          token.sub = dbUser.id;
          token.name = dbUser.name;
          token.email = dbUser.email;
          token.picture = dbUser.image;
          token.role = dbUser.role;
        } else {
          token.sub = user.id;
          token.name = user.name;
          token.email = user.email;
          token.picture = user.image;
          token.role = "user";
        }
        if (account?.provider === "kodelokal") {
          token.appRole = (user as any).appRole;
        }
      } else if (token.sub && !token.role) {
        // Token lama tanpa role — ambil ulang dari DB.
        const dbUser = await prisma.user.findUnique({
          where: { id: token.sub },
          select: { role: true },
        });
        token.role = dbUser?.role ?? "user";
      }
      return token;
    },
    async session({ session, token }) {
      if (token.sub && session.user) session.user.id = token.sub;
      if (token.name) session.user.name = token.name as string;
      if (token.email) session.user.email = token.email as string;
      if (token.picture) session.user.image = token.picture as string;
      if (session.user) {
        (session.user as any).role = token.role as string;
        (session.user as any).appRole = token.appRole as string | undefined;
      }
      return session;
    },
  },
});
