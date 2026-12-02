import {
  AI_PLAN_REQUIRED,
  aiFeaturesFor,
  assertCanUseOpenAI,
  canUseOpenAI,
  runWithAiUser,
} from "./aiAccess.js";

const ENV = ["OPENAI_ACCESS", "OPENAI_ALLOWED_EMAILS"];
const saved = {};
beforeEach(() => ENV.forEach((name) => (saved[name] = process.env[name])));
afterEach(() =>
  ENV.forEach((name) => (saved[name] === undefined ? delete process.env[name] : (process.env[name] = saved[name]))),
);

const student = (email) => ({ userId: `u-${email}`, role: "student", email });

describe("canUseOpenAI", () => {
  test("OPENAI_ACCESS unset or 'all': everyone, as before (development)", async () => {
    delete process.env.OPENAI_ACCESS;
    expect(await canUseOpenAI(student("a@x.com"))).toBe(true);
    expect(await canUseOpenAI(undefined)).toBe(true);
  });

  describe("OPENAI_ACCESS=restricted", () => {
    beforeEach(() => {
      process.env.OPENAI_ACCESS = "restricted";
      process.env.OPENAI_ALLOWED_EMAILS = " Ngoc@Gmail.com , friend@gmail.com ";
    });

    test("emails on the list are allowed, case and spaces ignored", async () => {
      expect(await canUseOpenAI(student("ngoc@gmail.com"))).toBe(true);
      expect(await canUseOpenAI(student("FRIEND@gmail.com"))).toBe(true);
    });

    test("other students are not", async () => {
      expect(await canUseOpenAI(student("someone@gmail.com"))).toBe(false);
    });

    test("admins always are", async () => {
      expect(await canUseOpenAI({ userId: "a1", role: "admin", email: "boss@x.com" })).toBe(true);
    });

    test("no signed-in user (background job, script) gets no paid calls", async () => {
      expect(await canUseOpenAI(undefined)).toBe(false);
      expect(await canUseOpenAI({ role: "student" })).toBe(false);
    });

    test("an empty list allows only admins", async () => {
      process.env.OPENAI_ALLOWED_EMAILS = "";
      expect(await canUseOpenAI(student("ngoc@gmail.com"))).toBe(false);
      expect(await canUseOpenAI({ userId: "a1", role: "admin" })).toBe(true);
    });

    test("deep code reads the signed-in user from the request context", async () => {
      await runWithAiUser(student("ngoc@gmail.com"), async () => {
        expect(await canUseOpenAI()).toBe(true);
        await expect(assertCanUseOpenAI()).resolves.toBeUndefined();
      });
      await runWithAiUser(student("someone@gmail.com"), async () => {
        expect(await canUseOpenAI()).toBe(false);
        await expect(assertCanUseOpenAI()).rejects.toMatchObject({
          statusCode: 403,
          code: AI_PLAN_REQUIRED,
          details: { feature: "openai" },
        });
      });
    });

    test("the context follows async work started inside the request", async () => {
      await runWithAiUser(student("someone@gmail.com"), async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        const results = await Promise.all([canUseOpenAI(), new Promise((r) => setImmediate(() => r(canUseOpenAI())))]);
        expect(results).toEqual([false, false]);
      });
    });

    test("aiFeaturesFor tells the client what the account has", async () => {
      expect(await aiFeaturesFor(student("ngoc@gmail.com"))).toEqual({ openai: true });
      expect(await aiFeaturesFor(student("someone@gmail.com"))).toEqual({ openai: false });
    });
  });
});
