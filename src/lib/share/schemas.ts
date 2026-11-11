import { z } from "zod";

/** Share-link shapes that are safe to import in the browser (no Node or database code). */

export const DELETE_TOKEN_HEADER = "x-delete-token";

/** How many links one IP may create per hour. */
export const SHARES_PER_HOUR = 10;
export const HOUR_MS = 60 * 60 * 1000;

export const slugSchema = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);

export const createShareRequestSchema = z.object({
  sessionId: z.string().uuid(),
  version: z.number().int().min(1),
});

export const createShareResponseSchema = z.object({
  slug: slugSchema,
  deleteToken: z.string().min(20),
});
export type CreateShareResponse = z.infer<typeof createShareResponseSchema>;
