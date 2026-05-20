import type { Request, Response, NextFunction, RequestHandler } from "express";
import { Prisma } from "@prisma/client";
import type { AuthenticatedRequest } from "./require-auth.js";
import { prisma } from "../lib/prisma.js";

export interface AuditOptions {
  action: string;
  targetType: string;
  getTargetId: (req: AuthenticatedRequest) => string;
  getMetadata?: (req: AuthenticatedRequest) => Prisma.InputJsonValue;
}

export function auditLog(opts: AuditOptions): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const authReq = req as AuthenticatedRequest;
    const originalJson = res.json.bind(res);
    res.json = function (body) {
      if (res.statusCode < 400) {
        prisma.auditLog
          .create({
            data: {
              actorId: authReq.auth.userId,
              action: opts.action,
              targetType: opts.targetType,
              targetId: opts.getTargetId(authReq),
              metadata: opts.getMetadata?.(authReq) ?? Prisma.JsonNull,
            },
          })
          .catch(() => {
            // audit log failure must never break the response
          });
      }
      return originalJson(body);
    };
    next();
  };
}
