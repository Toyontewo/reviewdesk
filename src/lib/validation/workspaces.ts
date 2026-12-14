import { z } from "zod";

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(1, "Give your workspace a name").max(60, "Keep it under 60 characters"),
});

export const inviteSchema = z.object({
  workspaceId: z.uuid(),
  email: z.email("Enter a valid email address").trim().toLowerCase(),
});

export const revokeInviteSchema = z.object({ workspaceId: z.uuid(), inviteId: z.uuid() });
export const removeMemberSchema = z.object({ workspaceId: z.uuid(), userId: z.uuid() });
export const acceptInviteSchema = z.object({ token: z.string().min(20).max(200) });
