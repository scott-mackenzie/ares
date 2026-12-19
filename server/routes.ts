import type { Express } from "express";
import { createServer, type Server } from "http";
import crypto from "crypto";
import { storage } from "./storage";
import {
  buildAuthUserResponse,
  isAuthenticated,
  setupAuth,
} from "./replitAuth";
import { hashPassword, toPublicUser } from "./authUtils";
import {
  insertReportSchema,
  insertClientSchema,
  insertFindingSchema,
  insertClientAccessSchema,
  RBAC_ROLES,
} from "@shared/schema";
import { z } from "zod";

const createUserRequestSchema = z.object({
  email: z.string().email("Valid email is required"),
  firstName: z.string().min(1, "First name is required"),
  lastName: z.string().min(1, "Last name is required"),
  role: z.enum(RBAC_ROLES),
  organization: z.string().optional().nullable(),
  password: z.string().min(8, "Password must be at least 8 characters"),
  mustChangePassword: z.boolean().optional().default(true),
  isActive: z.boolean().optional().default(true),
});

const updateUserRequestSchema = z.object({
  email: z.string().email().optional(),
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  role: z.enum(RBAC_ROLES).optional(),
  organization: z.string().optional().nullable(),
  password: z.string().min(8).optional(),
  mustChangePassword: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export async function registerRoutes(app: Express): Promise<Server> {
  // Auth middleware & endpoints (/api/auth/login, /api/auth/logout, /api/auth/change-password, /api/auth/impersonate)
  await setupAuth(app);

  // Current authenticated user (reflects active impersonation if any)
  app.get("/api/auth/user", isAuthenticated, async (req, res) => {
    try {
      res.json(buildAuthUserResponse(req.authContext!));
    } catch (error) {
      console.error("Error fetching user:", error);
      res.status(500).json({ message: "Failed to fetch user" });
    }
  });

  // Update own profile (acts on real user)
  app.patch("/api/auth/profile", isAuthenticated, async (req, res) => {
    try {
      const ctx = req.authContext!;
      const profileSchema = z.object({
        firstName: z.string().min(1).optional(),
        lastName: z.string().min(1).optional(),
        organization: z.string().optional().nullable(),
      });
      const parsed = profileSchema.parse(req.body);
      const updated = await storage.updateUser(ctx.realUser.id, parsed);
      if (!updated) {
        return res.status(404).json({ message: "User not found" });
      }
      res.json(toPublicUser(updated));
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({ message: "Invalid profile data", errors: error.errors });
      } else {
        console.error("Error updating profile:", error);
        res.status(500).json({ message: "Failed to update profile" });
      }
    }
  });

  // Admin-only User Management routes
  app.get("/api/users", isAuthenticated, async (req, res) => {
    try {
      const ctx = req.authContext!;
      if (ctx.effectiveRole !== "admin") {
        return res.status(403).json({ message: "Only administrators can manage users" });
      }
      const allUsers = await storage.getUsers();
      res.json(allUsers.map(toPublicUser));
    } catch (error) {
      console.error("Error fetching users:", error);
      res.status(500).json({ message: "Failed to fetch users" });
    }
  });

  app.post("/api/users", isAuthenticated, async (req, res) => {
    try {
      const ctx = req.authContext!;
      if (ctx.effectiveRole !== "admin") {
        return res.status(403).json({ message: "Only administrators can create users" });
      }
      const data = createUserRequestSchema.parse(req.body);
      const existing = await storage.getUserByEmail(data.email);
      if (existing) {
        return res.status(409).json({ message: "A user with that email already exists" });
      }

      const created = await storage.createUser({
        id: crypto.randomUUID(),
        email: data.email.trim().toLowerCase(),
        firstName: data.firstName.trim(),
        lastName: data.lastName.trim(),
        role: data.role,
        organization: data.organization?.trim() || null,
        passwordHash: hashPassword(data.password),
        mustChangePassword: data.mustChangePassword,
        isActive: data.isActive,
      });

      res.status(201).json(toPublicUser(created));
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({ message: error.errors[0]?.message || "Invalid user data", errors: error.errors });
      } else {
        console.error("Error creating user:", error);
        res.status(500).json({ message: "Failed to create user" });
      }
    }
  });

  app.patch("/api/users/:id", isAuthenticated, async (req, res) => {
    try {
      const ctx = req.authContext!;
      if (ctx.effectiveRole !== "admin") {
        return res.status(403).json({ message: "Only administrators can update users" });
      }
      const { id } = req.params;
      const data = updateUserRequestSchema.parse(req.body);

      const updatePayload: Record<string, any> = {};
      if (data.email !== undefined) updatePayload.email = data.email.trim().toLowerCase();
      if (data.firstName !== undefined) updatePayload.firstName = data.firstName.trim();
      if (data.lastName !== undefined) updatePayload.lastName = data.lastName.trim();
      if (data.role !== undefined) updatePayload.role = data.role;
      if (data.organization !== undefined) updatePayload.organization = data.organization?.trim() || null;
      if (data.isActive !== undefined) updatePayload.isActive = data.isActive;
      if (data.mustChangePassword !== undefined) updatePayload.mustChangePassword = data.mustChangePassword;
      if (data.password) {
        updatePayload.passwordHash = hashPassword(data.password);
        updatePayload.mustChangePassword = data.mustChangePassword ?? true;
      }

      const updated = await storage.updateUser(id, updatePayload);
      if (!updated) {
        return res.status(404).json({ message: "User not found" });
      }
      res.json(toPublicUser(updated));
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({ message: error.errors[0]?.message || "Invalid user update", errors: error.errors });
      } else {
        console.error("Error updating user:", error);
        res.status(500).json({ message: "Failed to update user" });
      }
    }
  });

  app.delete("/api/users/:id", isAuthenticated, async (req, res) => {
    try {
      const ctx = req.authContext!;
      if (ctx.effectiveRole !== "admin") {
        return res.status(403).json({ message: "Only administrators can delete users" });
      }
      const { id } = req.params;
      if (id === ctx.realUser.id) {
        return res.status(400).json({ message: "You cannot delete your own administrator account" });
      }
      await storage.deleteUser(id);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting user:", error);
      res.status(500).json({ message: "Failed to delete user" });
    }
  });

  // Dashboard metrics
  app.get("/api/dashboard/metrics", isAuthenticated, async (_req, res) => {
    try {
      const metrics = await storage.getDashboardMetrics();
      res.json(metrics);
    } catch (error) {
      console.error("Error fetching dashboard metrics:", error);
      res.status(500).json({ message: "Failed to fetch dashboard metrics" });
    }
  });

  // Client routes
  app.get("/api/clients", isAuthenticated, async (req, res) => {
    try {
      const ctx = req.authContext!;
      if (!["admin", "partner"].includes(ctx.effectiveRole)) {
        return res.status(403).json({ message: "Access denied" });
      }
      const clients = await storage.getClients();
      res.json(clients);
    } catch (error) {
      console.error("Error fetching clients:", error);
      res.status(500).json({ message: "Failed to fetch clients" });
    }
  });

  app.post("/api/clients", isAuthenticated, async (req, res) => {
    try {
      const ctx = req.authContext!;
      if (!["admin", "partner"].includes(ctx.effectiveRole)) {
        return res.status(403).json({ message: "Only admins and partners can create clients" });
      }
      const clientData = insertClientSchema.parse(req.body);
      const client = await storage.createClient(clientData);
      res.status(201).json(client);
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({ message: "Invalid client data", errors: error.errors });
      } else {
        console.error("Error creating client:", error);
        res.status(500).json({ message: "Failed to create client" });
      }
    }
  });

  app.get("/api/clients/:id", isAuthenticated, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const client = await storage.getClient(id);
      if (!client) {
        return res.status(404).json({ message: "Client not found" });
      }
      res.json(client);
    } catch (error) {
      console.error("Error fetching client:", error);
      res.status(500).json({ message: "Failed to fetch client" });
    }
  });

  app.put("/api/clients/:id", isAuthenticated, async (req, res) => {
    try {
      const ctx = req.authContext!;
      if (!["admin", "partner"].includes(ctx.effectiveRole)) {
        return res.status(403).json({ message: "Access denied" });
      }
      const id = parseInt(req.params.id);
      const clientData = insertClientSchema.partial().parse(req.body);
      const client = await storage.updateClient(id, clientData);
      res.json(client);
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({ message: "Invalid client data", errors: error.errors });
      } else {
        console.error("Error updating client:", error);
        res.status(500).json({ message: "Failed to update client" });
      }
    }
  });

  app.delete("/api/clients/:id", isAuthenticated, async (req, res) => {
    try {
      const ctx = req.authContext!;
      if (ctx.effectiveRole !== "admin") {
        return res.status(403).json({ message: "Only admins can delete clients" });
      }
      const id = parseInt(req.params.id);
      await storage.deleteClient(id);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting client:", error);
      res.status(500).json({ message: "Failed to delete client" });
    }
  });

  // Report routes
  app.get("/api/reports", isAuthenticated, async (req, res) => {
    try {
      const ctx = req.authContext!;
      let reports;
      if (ctx.effectiveRole === "admin" || ctx.effectiveRole === "partner") {
        reports = await storage.getReports();
      } else {
        reports = await storage.getReportsForUser(ctx.effectiveUser.id);
        // When an admin is previewing a role via role-only impersonation, show sample reports if none are explicitly bound to the admin id
        if (reports.length === 0 && ctx.impersonation?.mode === "role") {
          reports = await storage.getReports();
        }
      }

      res.json(reports);
    } catch (error) {
      console.error("Error fetching reports:", error);
      res.status(500).json({ message: "Failed to fetch reports" });
    }
  });

  app.post("/api/reports", isAuthenticated, async (req, res) => {
    try {
      const ctx = req.authContext!;
      if (!["admin", "partner"].includes(ctx.effectiveRole)) {
        return res.status(403).json({ message: "Only admins and partners can create reports" });
      }

      const reportData = insertReportSchema.parse({
        ...req.body,
        createdBy: ctx.effectiveUser.id,
      });

      const report = await storage.createReport(reportData);
      res.status(201).json(report);
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({ message: "Invalid report data", errors: error.errors });
      } else {
        console.error("Error creating report:", error);
        res.status(500).json({ message: "Failed to create report" });
      }
    }
  });

  app.get("/api/reports/:id", isAuthenticated, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const ctx = req.authContext!;

      const report = await storage.getReport(id);
      if (!report) {
        return res.status(404).json({ message: "Report not found" });
      }

      if (!["admin", "partner"].includes(ctx.effectiveRole)) {
        const access = await storage.getUserReportAccess(ctx.effectiveUser.id, id);
        if (!access?.canView && ctx.impersonation?.mode !== "role") {
          return res.status(403).json({ message: "Access denied" });
        }
      }

      res.json(report);
    } catch (error) {
      console.error("Error fetching report:", error);
      res.status(500).json({ message: "Failed to fetch report" });
    }
  });

  app.put("/api/reports/:id", isAuthenticated, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const ctx = req.authContext!;

      if (!["admin", "partner"].includes(ctx.effectiveRole)) {
        return res.status(403).json({ message: "Only admins and partners can update reports" });
      }

      const reportData = insertReportSchema.partial().parse(req.body);
      const report = await storage.updateReport(id, reportData);
      res.json(report);
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({ message: "Invalid report data", errors: error.errors });
      } else {
        console.error("Error updating report:", error);
        res.status(500).json({ message: "Failed to update report" });
      }
    }
  });

  app.delete("/api/reports/:id", isAuthenticated, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const ctx = req.authContext!;

      if (ctx.effectiveRole !== "admin") {
        return res.status(403).json({ message: "Only admins can delete reports" });
      }

      await storage.deleteReport(id);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting report:", error);
      res.status(500).json({ message: "Failed to delete report" });
    }
  });

  // Finding routes
  app.get("/api/findings", isAuthenticated, async (_req, res) => {
    try {
      const allFindings = await storage.getFindings();
      res.json(allFindings);
    } catch (error) {
      console.error("Error fetching findings:", error);
      res.status(500).json({ message: "Failed to fetch findings" });
    }
  });

  app.get("/api/reports/:reportId/findings", isAuthenticated, async (req, res) => {
    try {
      const reportId = parseInt(req.params.reportId);
      const ctx = req.authContext!;

      if (!["admin", "partner"].includes(ctx.effectiveRole)) {
        const access = await storage.getUserReportAccess(ctx.effectiveUser.id, reportId);
        if (!access?.canView && ctx.impersonation?.mode !== "role") {
          return res.status(403).json({ message: "Access denied" });
        }
      }

      const findings = await storage.getFindingsByReport(reportId);
      res.json(findings);
    } catch (error) {
      console.error("Error fetching findings:", error);
      res.status(500).json({ message: "Failed to fetch findings" });
    }
  });

  app.post("/api/findings", isAuthenticated, async (req, res) => {
    try {
      const ctx = req.authContext!;

      if (!["admin", "partner"].includes(ctx.effectiveRole)) {
        return res.status(403).json({ message: "Only admins and partners can create findings" });
      }

      const findingData = insertFindingSchema.parse(req.body);
      const finding = await storage.createFinding(findingData);
      res.status(201).json(finding);
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({ message: "Invalid finding data", errors: error.errors });
      } else {
        console.error("Error creating finding:", error);
        res.status(500).json({ message: "Failed to create finding" });
      }
    }
  });

  app.put("/api/findings/:id", isAuthenticated, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const ctx = req.authContext!;

      if (!["admin", "partner"].includes(ctx.effectiveRole)) {
        return res.status(403).json({ message: "Only admins and partners can update findings" });
      }

      const findingData = insertFindingSchema.partial().parse(req.body);
      const finding = await storage.updateFinding(id, findingData);
      res.json(finding);
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({ message: "Invalid finding data", errors: error.errors });
      } else {
        console.error("Error updating finding:", error);
        res.status(500).json({ message: "Failed to update finding" });
      }
    }
  });

  app.delete("/api/findings/:id", isAuthenticated, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const ctx = req.authContext!;

      if (ctx.effectiveRole !== "admin") {
        return res.status(403).json({ message: "Only admins can delete findings" });
      }

      await storage.deleteFinding(id);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting finding:", error);
      res.status(500).json({ message: "Failed to delete finding" });
    }
  });

  // Client access routes
  app.post("/api/client-access", isAuthenticated, async (req, res) => {
    try {
      const ctx = req.authContext!;

      if (ctx.effectiveRole !== "admin") {
        return res.status(403).json({ message: "Only admins can grant client access" });
      }

      const accessData = insertClientAccessSchema.parse(req.body);
      const access = await storage.grantClientAccess(accessData);
      res.status(201).json(access);
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({ message: "Invalid access data", errors: error.errors });
      } else {
        console.error("Error granting client access:", error);
        res.status(500).json({ message: "Failed to grant client access" });
      }
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}
