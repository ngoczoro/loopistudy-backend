import { AsyncLocalStorage } from "node:async_hooks";
import sequelize from "../../config/database.js";
import ApiError from "../../utils/ApiError.js";

/**
 * Who may use the paid AI provider (OpenAI). One place decides, every OpenAI call asks it.
 *
 *   OPENAI_ACCESS=all          (default) everyone, as before; development keeps working as is
 *   OPENAI_ACCESS=restricted   only users an access rule grants, e.g. production:
 *                                - admins
 *                                - emails in OPENAI_ALLOWED_EMAILS (comma-separated)
 *                                - later: users whose plan includes the feature (see ACCESS_RULES)
 *
 * Users without access still get every feature that has a free fallback (Ollama, document
 * passages, code-built quiz questions); OpenAI-only features answer 403 AI_PLAN_REQUIRED.
 *
 * The signed-in user reaches deep service code through AsyncLocalStorage: the auth middleware
 * opens the context, so call sites need no extra parameters.
 */

const context = new AsyncLocalStorage();

export const AI_PLAN_REQUIRED = "AI_PLAN_REQUIRED";

/** Runs `fn` with `user` ({ userId, role }) as the current user for access checks. */
export const runWithAiUser = (user, fn) => context.run({ user, decisions: new Map() }, fn);

const currentStore = () => context.getStore() ?? null;

const accessMode = () => String(process.env.OPENAI_ACCESS || "all").trim().toLowerCase();

const allowedEmails = () =>
  new Set(
    String(process.env.OPENAI_ALLOWED_EMAILS || "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );

const emailOf = async (user) => {
  if (user.email) return String(user.email).toLowerCase();
  const { User } = sequelize.models;
  const row = User ? await User.findByPk(user.userId, { attributes: ["email"] }) : null;
  return row?.email ? String(row.email).toLowerCase() : null;
};

/**
 * Each rule grants access on its own; the first that does wins. To sell plans, add a rule such as
 *   { name: "plan", grants: async (user) => (await activePlanOf(user.userId))?.includesOpenAI }
 * and nothing else has to change.
 */
const ACCESS_RULES = [
  { name: "admin", grants: async (user) => user.role === "admin" },
  { name: "allowlist", grants: async (user) => allowedEmails().has(await emailOf(user)) },
];

/** Whether `user` (default: the signed-in user of this request) may use OpenAI. */
export const canUseOpenAI = async (user = currentStore()?.user) => {
  if (accessMode() !== "restricted") return true;
  // No signed-in user (background jobs, scripts): no paid calls.
  if (!user?.userId) return false;

  const store = currentStore();
  const cached = store?.user?.userId === user.userId ? store.decisions.get("openai") : undefined;
  if (cached !== undefined) return cached;

  let allowed = false;
  for (const rule of ACCESS_RULES) {
    // eslint-disable-next-line no-await-in-loop -- rules are cheap and checked in order
    if (await rule.grants(user)) {
      allowed = true;
      break;
    }
  }
  if (store?.user?.userId === user.userId) store.decisions.set("openai", allowed);
  return allowed;
};

/** The 403 an OpenAI-only feature answers to a user without access. */
export const aiPlanRequiredError = () =>
  Object.assign(
    ApiError.forbidden("Tính năng AI này chỉ dành cho tài khoản được cấp quyền. Liên hệ quản trị viên để được mở."),
    { code: AI_PLAN_REQUIRED, details: { feature: "openai" } },
  );

/** Throws AI_PLAN_REQUIRED unless the current user may use OpenAI. */
export const assertCanUseOpenAI = async () => {
  if (!(await canUseOpenAI())) throw aiPlanRequiredError();
};

/** For the client: which paid AI features this user has, to show or hide buttons. */
export const aiFeaturesFor = async (user) => ({ openai: await canUseOpenAI(user) });
