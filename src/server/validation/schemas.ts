import { z } from 'zod';

export const registerSchema = z.object({
  email: z.string().email('Invalid email address').max(255),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  name: z.string().max(100).optional().default(''),
  plan: z.enum(['free', 'plus', 'pro']).optional(),
});

export const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
  reactivate: z.boolean().optional(),
});

export const forgotPasswordSchema = z.object({ email: z.string().email('Invalid email address') });
export const resetPasswordSchema = z.object({ token: z.string().min(1).max(200), password: z.string().min(8).max(128) });
export const verifyEmailSchema = z.object({ token: z.string().min(1).max(200) });
export const mfaVerifySchema = z.object({
  method: z.enum(['totp', 'email', 'recovery']),
  code: z.string().min(1).max(64),
});
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
});
export const confirmPasswordSchema = z.object({ password: z.string().min(1).max(200) });
export const createApiKeySchema = z.object({ name: z.string().trim().min(1, 'Name the key').max(60) });
export const addCardSchema = z.object({
  number: z.string().min(12).max(25),
  expMonth: z.number().int().min(1).max(12),
  expYear: z.number().int().min(2000).max(2100),
});
export const changePlanSchema = z.object({ plan: z.enum(['free', 'plus', 'pro']) });
export const createThreadSchema = z.object({
  subject: z.string().trim().min(1, 'Add a subject').max(120),
  body: z.string().trim().min(1, 'Write a message').max(5000),
});
export const replySchema = z.object({ body: z.string().trim().min(1).max(5000) });

export const createNoteSchema = z.object({
  title: z.string().max(255).default('Untitled'),
  content: z.string().max(1000000).default(''),
  plainText: z.string().max(1000000).default(''),
  folderId: z.string().nullable().optional(),
  contentFormat: z.enum(['tiptap_json', 'html', 'plain']).default('tiptap_json'),
  isPinned: z.boolean().default(false),
  tagIds: z.array(z.string()).default([]),
});

export const updateNoteSchema = z.object({
  title: z.string().max(255).optional(),
  content: z.string().max(1000000).optional(),
  plainText: z.string().max(1000000).optional(),
  folderId: z.string().nullable().optional(),
  isPinned: z.boolean().optional(),
  isArchived: z.boolean().optional(),
  version: z.number().int().positive().optional(),
});

export const noteTagsSchema = z.object({
  tagIds: z.array(z.string()),
});

export const createFolderSchema = z.object({
  name: z.string().trim().min(1, 'Folder name is required').max(100),
  parentId: z.string().nullable().optional(),
});

export const updateFolderSchema = z.object({
  name: z.string().trim().min(1, 'Folder name is required').max(100).optional(),
  parentId: z.string().nullable().optional(),
});

export const createTagSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Tag name is required')
    .max(50)
    .regex(/^[a-zA-Z0-9_\-\s]+$/, 'Tag name can only contain letters, numbers, hyphens, and underscores'),
});

export const createTaskSchema = z.object({
  title: z.string().trim().min(1, 'Task title is required').max(255),
  description: z.string().max(2000).nullable().optional(),
  status: z.enum(['todo', 'in_progress', 'done']).default('todo'),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
  dueAt: z.string().datetime().nullable().optional(),
  assigneeName: z.string().max(100).nullable().optional(),
  sourceNoteId: z.string().nullable().optional(),
  sourceRevisionId: z.string().nullable().optional(),
});

export const updateTaskSchema = z.object({
  title: z.string().trim().min(1, 'Task title is required').max(255).optional(),
  description: z.string().max(2000).nullable().optional(),
  status: z.enum(['todo', 'in_progress', 'done']).optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  dueAt: z.string().datetime().nullable().optional(),
  assigneeName: z.string().max(100).nullable().optional(),
});

export const tasksFromSuggestionsSchema = z.object({
  sourceNoteId: z.string(),
  sourceRevisionId: z.string().nullable().optional(),
  items: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(255),
        description: z.string().max(2000).nullable().optional(),
        assigneeName: z.string().max(100).nullable().optional(),
        dueDateText: z.string().nullable().optional(),
        dueAt: z.string().datetime().nullable().optional(),
        priority: z.enum(['low', 'medium', 'high']).default('medium'),
      })
    )
    .min(1, 'At least one task suggestion is required'),
});

export const createShareSchema = z.object({
  permission: z.enum(['view', 'comment', 'edit']).default('view'),
  expiresAt: z.string().datetime().nullable().optional(),
});

export const updateShareSchema = z.object({
  permission: z.enum(['view', 'comment', 'edit']).optional(),
  expiresAt: z.string().datetime().nullable().optional(),
});

export const createCommentSchema = z.object({
  guestDisplayName: z.string().trim().max(50).optional(),
  content: z.string().trim().min(1, 'Comment cannot be empty').max(5000),
});

export const guestEditNoteSchema = z.object({
  title: z.string().max(255).optional(),
  content: z.string().max(1000000).optional(),
  plainText: z.string().max(1000000).optional(),
  version: z.number().int().positive(),
});

export const searchQuerySchema = z.object({
  q: z.string().default(''),
  folderId: z.string().optional(),
  tag: z.string().optional(),
  pinned: z.enum(['true', 'false']).optional(),
  archived: z.enum(['true', 'false']).optional(),
  sort: z.enum(['updated', 'created', 'title', 'rank']).default('updated'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});


export const updateProfileSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100).optional(),
  onboarded: z.boolean().optional(),
  onboardingStep: z.number().int().min(0).max(4).optional(),
  firstNotebook: z.string().trim().min(1).max(100).optional(),
  preferences: z
    .object({
      useCases: z.array(z.enum(['meetings', 'study', 'work', 'personal', 'ideas'])).max(5).optional(),
      aiSummaries: z.boolean().optional(),
      defaultView: z.enum(['cards', 'list']).optional(),
      organization: z.string().trim().max(100).optional(),
      roleTitle: z.string().trim().max(100).optional(),
      theme: z.enum(['light', 'dark', 'system']).optional(),
      language: z.string().trim().max(20).optional(),
      timezone: z.string().trim().max(60).optional(),
      workspaceName: z.string().trim().min(1).max(100).optional(),
      notifications: z
        .object({ sharing: z.boolean().optional(), tasks: z.boolean().optional(), product: z.boolean().optional() })
        .optional(),
    })
    .optional(),
});
