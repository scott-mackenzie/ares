import * as client from "openid-client";
import { Strategy, type VerifyFunction } from "openid-client/passport";

import passport from "passport";
import session from "express-session";
import type { Express, Request, RequestHandler } from "express";
import memoize from "memoizee";
import connectPg from "connect-pg-simple";
import { storage } from "./storage";
import { hashPassword, toPublicUser, verifyPassword } from "./authUtils";
import {
  normalizeRole,
  RBAC_ROLES,
  type AuthUserResponse,
  type RbacRole,
  type User,
} from "@shared/schema";

interface ImpersonationSession {
  mode: "role" | "user";
  role?: RbacRole;
  userId?: string;
}

declare module "express-session" {
  interface SessionData {
    localUserId?: string;
    impersonate?: ImpersonationSession;
  }
}

export interface AuthContext {
  realUser: User;
  effectiveUser: User;
  effectiveRole: RbacRole;
  impersonation: AuthUserResponse["impersonation"];
}

declare global {
  namespace Express {
    interface Request {
      authContext?: AuthContext;
    }
  }
}

const getOidcConfig = memoize(
  async () => {
    return await client.discovery(
      new URL(process.env.ISSUER_URL ?? "https://replit.com/oidc"),
      process.env.REPL_ID!
    );
  },
  { maxAge: 3600 * 1000 }
);

export function getSession() {
  const sessionTtl = 7 * 24 * 60 * 60 * 1000; // 1 week
  const pgStore = connectPg(session);
  const sessionStore = new pgStore({
    conString: process.env.DATABASE_URL,
    createTableIfMissing: false,
    ttl: sessionTtl,
    tableName: "sessions",
  });
  return session({
    secret: process.env.SESSION_SECRET || "ares-local-dev-session-secret",
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production" ? true : "auto",
      sameSite: "lax",
      maxAge: sessionTtl,
    },
  });
}

function updateUserSession(
  user: any,
  tokens: client.TokenEndpointResponse & client.TokenEndpointResponseHelpers
) {
  user.claims = tokens.claims();
  user.access_token = tokens.access_token;
  user.refresh_token = tokens.refresh_token;
  user.expires_at = user.claims?.exp;
}

async function upsertUser(claims: any) {
  const existing = await storage.getUser(claims["sub"]);
  await storage.upsertUser({
    id: claims["sub"],
    email: claims["email"],
    firstName: claims["first_name"],
    lastName: claims["last_name"],
    profileImageUrl: claims["profile_image_url"],
    role: existing?.role ?? "direct_client",
  });
}

export async function resolveAuthContext(req: Request): Promise<AuthContext | null> {
  let realUserId: string | undefined = req.session?.localUserId;

  if (!realUserId && req.isAuthenticated && req.isAuthenticated()) {
    const oidcUser = req.user as any;
    if (oidcUser?.expires_at) {
      const now = Math.floor(Date.now() / 1000);
      if (now > oidcUser.expires_at) {
        const refreshToken = oidcUser.refresh_token;
        if (!refreshToken) return null;
        try {
          const config = await getOidcConfig();
          const tokenResponse = await client.refreshTokenGrant(config, refreshToken);
          updateUserSession(oidcUser, tokenResponse);
        } catch {
          return null;
        }
      }
      realUserId = oidcUser?.claims?.sub;
    }
  }

  if (!realUserId) return null;

  const realUser = await storage.getUser(realUserId);
  if (!realUser || !realUser.isActive) return null;

  const realRole = normalizeRole(realUser.role);
  const imp = req.session?.impersonate;

  if (realRole === "admin" && imp) {
    if (imp.mode === "user" && imp.userId) {
      const targetUser = await storage.getUser(imp.userId);
      if (targetUser) {
        const targetRole = normalizeRole(targetUser.role);
        return {
          realUser,
          effectiveUser: { ...targetUser, role: targetRole },
          effectiveRole: targetRole,
          impersonation: {
            active: true,
            mode: "user",
            targetRole,
            targetUserId: targetUser.id,
            realUser: {
              id: realUser.id,
              email: realUser.email,
              firstName: realUser.firstName,
              lastName: realUser.lastName,
              role: realRole,
            },
          },
        };
      }
    } else if (imp.mode === "role" && imp.role) {
      const targetRole = normalizeRole(imp.role);
      return {
        realUser,
        effectiveUser: { ...realUser, role: targetRole },
        effectiveRole: targetRole,
        impersonation: {
          active: true,
          mode: "role",
          targetRole,
          realUser: {
            id: realUser.id,
            email: realUser.email,
            firstName: realUser.firstName,
            lastName: realUser.lastName,
            role: realRole,
          },
        },
      };
    }
  }

  return {
    realUser,
    effectiveUser: { ...realUser, role: realRole },
    effectiveRole: realRole,
    impersonation: null,
  };
}

export function buildAuthUserResponse(ctx: AuthContext): AuthUserResponse {
  const safeEffective = toPublicUser(ctx.effectiveUser);
  return {
    ...safeEffective,
    role: ctx.effectiveRole,
    mustChangePassword: ctx.impersonation ? false : ctx.realUser.mustChangePassword,
    impersonation: ctx.impersonation,
  };
}

export async function setupAuth(app: Express) {
  app.set("trust proxy", 1);
  app.use(getSession());
  app.use(passport.initialize());
  app.use(passport.session());

  let oidcConfig: Awaited<ReturnType<typeof getOidcConfig>> | null = null;

  if (process.env.REPLIT_DOMAINS && process.env.REPL_ID) {
    try {
      oidcConfig = await getOidcConfig();

      const verify: VerifyFunction = async (
        tokens: client.TokenEndpointResponse & client.TokenEndpointResponseHelpers,
        verified: passport.AuthenticateCallback
      ) => {
        const user = {};
        updateUserSession(user, tokens);
        await upsertUser(tokens.claims());
        verified(null, user);
      };

      for (const domain of process.env.REPLIT_DOMAINS.split(",")) {
        const trimmed = domain.trim();
        if (!trimmed) continue;
        const strategy = new Strategy(
          {
            name: `replitauth:${trimmed}`,
            config: oidcConfig,
            scope: "openid email profile offline_access",
            callbackURL: `https://${trimmed}/api/callback`,
          },
          verify
        );
        passport.use(strategy);
      }
    } catch (err) {
      console.warn("Replit OIDC setup skipped:", err);
    }
  }

  passport.serializeUser((user: Express.User, cb) => cb(null, user));
  passport.deserializeUser((user: Express.User, cb) => cb(null, user));

  // Local Email + Password Sign In
  app.post("/api/auth/login", async (req, res) => {
    try {
      const email = typeof req.body?.email === "string" ? req.body.email.trim() : "";
      const password = typeof req.body?.password === "string" ? req.body.password : "";

      if (!email || !password) {
        return res.status(400).json({ message: "Email and password are required" });
      }

      const user = await storage.getUserByEmail(email);
      if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
        return res.status(401).json({ message: "Invalid email or password" });
      }

      if (!user.isActive) {
        return res.status(403).json({ message: "Account is disabled. Contact an administrator." });
      }

      req.session.localUserId = user.id;
      delete req.session.impersonate;

      req.session.save(async (err) => {
        if (err) {
          console.error("Session save error:", err);
          return res.status(500).json({ message: "Failed to establish session" });
        }
        const ctx = await resolveAuthContext(req);
        if (!ctx) return res.status(500).json({ message: "Failed to load user session" });
        return res.json(buildAuthUserResponse(ctx));
      });
    } catch (error) {
      console.error("Login error:", error);
      return res.status(500).json({ message: "Sign in failed" });
    }
  });

  // Change Password (acts on real authenticated user)
  app.post("/api/auth/change-password", isAuthenticated, async (req, res) => {
    try {
      const ctx = req.authContext!;
      const currentPassword =
        typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
      const newPassword =
        typeof req.body?.newPassword === "string" ? req.body.newPassword : "";

      if (!newPassword || newPassword.length < 8) {
        return res
          .status(400)
          .json({ message: "New password must be at least 8 characters long" });
      }

      if (ctx.realUser.passwordHash) {
        if (!currentPassword || !verifyPassword(currentPassword, ctx.realUser.passwordHash)) {
          return res.status(400).json({ message: "Current password is incorrect" });
        }
        if (currentPassword === newPassword) {
          return res
            .status(400)
            .json({ message: "New password must be different from your current password" });
        }
      }

      await storage.updateUser(ctx.realUser.id, {
        passwordHash: hashPassword(newPassword),
        mustChangePassword: false,
      });

      const refreshed = await resolveAuthContext(req);
      return res.json({
        message: "Password updated successfully",
        user: refreshed ? buildAuthUserResponse(refreshed) : null,
      });
    } catch (error) {
      console.error("Change password error:", error);
      return res.status(500).json({ message: "Failed to update password" });
    }
  });

  // Admin Impersonation: switch to any RBAC role or specific user
  app.post("/api/auth/impersonate", isAuthenticated, async (req, res) => {
    try {
      const ctx = req.authContext!;
      if (normalizeRole(ctx.realUser.role) !== "admin") {
        return res.status(403).json({ message: "Only administrators can impersonate views" });
      }

      const { role, userId } = req.body ?? {};

      if (typeof userId === "string" && userId.trim()) {
        if (userId === ctx.realUser.id) {
          delete req.session.impersonate;
        } else {
          const target = await storage.getUser(userId);
          if (!target) {
            return res.status(404).json({ message: "Target user not found" });
          }
          req.session.impersonate = {
            mode: "user",
            userId: target.id,
            role: normalizeRole(target.role),
          };
        }
      } else if (typeof role === "string" && (RBAC_ROLES as readonly string[]).includes(role)) {
        if (role === "admin") {
          delete req.session.impersonate;
        } else {
          req.session.impersonate = {
            mode: "role",
            role: role as RbacRole,
          };
        }
      } else {
        return res.status(400).json({
          message: `Provide a valid role (${RBAC_ROLES.join(", ")}) or userId`,
        });
      }

      req.session.save(async (err) => {
        if (err) {
          console.error("Impersonate session save error:", err);
          return res.status(500).json({ message: "Failed to update impersonation session" });
        }
        const refreshed = await resolveAuthContext(req);
        if (!refreshed) return res.status(401).json({ message: "Unauthorized" });
        return res.json(buildAuthUserResponse(refreshed));
      });
    } catch (error) {
      console.error("Impersonate error:", error);
      return res.status(500).json({ message: "Failed to start impersonation" });
    }
  });

  app.post("/api/auth/impersonate/stop", isAuthenticated, async (req, res) => {
    const ctx = req.authContext!;
    if (normalizeRole(ctx.realUser.role) !== "admin") {
      return res.status(403).json({ message: "Only administrators can control impersonation" });
    }

    delete req.session.impersonate;
    req.session.save(async (err) => {
      if (err) {
        return res.status(500).json({ message: "Failed to stop impersonation" });
      }
      const refreshed = await resolveAuthContext(req);
      if (!refreshed) return res.status(401).json({ message: "Unauthorized" });
      return res.json(buildAuthUserResponse(refreshed));
    });
  });

  // Logout (supports both local and OIDC sessions)
  app.post("/api/auth/logout", (req, res) => {
    req.session.destroy(() => {
      res.clearCookie("connect.sid");
      res.json({ message: "Signed out" });
    });
  });

  app.get("/api/login", (req, res, next) => {
    if (!oidcConfig) {
      return res.redirect("/");
    }
    passport.authenticate(`replitauth:${req.hostname}`, {
      prompt: "login consent",
      scope: ["openid", "email", "profile", "offline_access"],
    })(req, res, next);
  });

  app.get("/api/callback", (req, res, next) => {
    if (!oidcConfig) {
      return res.redirect("/");
    }
    passport.authenticate(`replitauth:${req.hostname}`, {
      successReturnToOrRedirect: "/",
      failureRedirect: "/api/login",
    })(req, res, next);
  });

  app.get("/api/logout", (req, res) => {
    const isLocal = !!req.session?.localUserId;
    if (isLocal || !oidcConfig) {
      req.session.destroy(() => {
        res.clearCookie("connect.sid");
        res.redirect("/");
      });
      return;
    }

    req.logout(() => {
      res.redirect(
        client.buildEndSessionUrl(oidcConfig!, {
          client_id: process.env.REPL_ID!,
          post_logout_redirect_uri: `${req.protocol}://${req.hostname}`,
        }).href
      );
    });
  });
}

export const isAuthenticated: RequestHandler = async (req, res, next) => {
  const ctx = await resolveAuthContext(req);
  if (!ctx) {
    return res.status(401).json({ message: "Unauthorized" });
  }
  req.authContext = ctx;
  return next();
};
