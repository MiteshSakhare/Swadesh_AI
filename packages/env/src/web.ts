import { z } from "zod";

const webEnvSchema = z.object({
  NEXT_PUBLIC_API_URL: z.string().url().default("http://localhost:3000"),
});

export type WebEnv = z.infer<typeof webEnvSchema>;

function parseWebEnv(): WebEnv {
  const result = webEnvSchema.safeParse({
    NEXT_PUBLIC_API_URL: process.env["NEXT_PUBLIC_API_URL"],
  });
  if (!result.success) {
    console.error("❌ Invalid web environment variables:");
    console.error(result.error.flatten().fieldErrors);
    throw new Error("Invalid environment variables");
  }
  return result.data;
}

export const webEnv = parseWebEnv();
