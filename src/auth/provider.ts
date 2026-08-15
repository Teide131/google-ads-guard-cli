import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { GuardError } from "../errors.js";
import type { GuardProfile } from "../config/profile.js";

const execFileAsync = promisify(execFile);
const ADS_SCOPE = "https://www.googleapis.com/auth/adwords";

export interface AuthMaterial {
  accessToken: string;
  developerToken: string;
  principal: string;
  principalVerification: "verified" | "declared";
  provider: "environment" | "gcloud";
}

export interface CommandResult {
  stdout: string;
  stderr: string;
}

export interface CommandRunner {
  run(file: string, args: string[], timeoutMs: number): Promise<CommandResult>;
}

const defaultRunner: CommandRunner = {
  async run(file, args, timeoutMs) {
    try {
      const result = await execFileAsync(file, args, {
        encoding: "utf8",
        timeout: timeoutMs,
        windowsHide: true,
        maxBuffer: 1_048_576,
        shell: false,
      });
      return { stdout: result.stdout, stderr: result.stderr };
    } catch (error) {
      throw new GuardError("CREDENTIALS_UNAVAILABLE", `Credential helper failed: ${(error as Error).message}`);
    }
  },
};

function readSecretEnvironment(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value || value.trim().length === 0) {
    throw new GuardError("CREDENTIALS_UNAVAILABLE", `Required credential environment variable ${name} is not set.`);
  }
  return value.trim();
}

export async function resolveAuth(
  profile: GuardProfile,
  options: { env?: NodeJS.ProcessEnv; runner?: CommandRunner } = {},
): Promise<AuthMaterial> {
  const env = options.env ?? process.env;
  const runner = options.runner ?? defaultRunner;
  const developerToken = readSecretEnvironment(env, profile.auth.developerTokenEnv);

  if (profile.auth.type === "environment") {
    const accessToken = readSecretEnvironment(env, profile.auth.accessTokenEnv);
    return {
      accessToken,
      developerToken,
      principal: profile.auth.expectedPrincipal ?? "unverified-environment-principal",
      principalVerification: "declared",
      provider: "environment",
    };
  }

  const principalResult = await runner.run(
    "gcloud",
    ["auth", "list", "--filter=status:ACTIVE", "--format=value(account)"],
    Math.min(profile.policy.timeoutMs, 30_000),
  );
  const principal = principalResult.stdout.trim().split(/\r?\n/u).filter(Boolean)[0] ?? "";
  if (principal !== profile.auth.expectedPrincipal) {
    throw new GuardError("PRINCIPAL_MISMATCH", "The active gcloud principal does not match the profile.", {
      details: { expected: profile.auth.expectedPrincipal, actual: principal || "none" },
    });
  }
  const tokenResult = await runner.run(
    "gcloud",
    ["auth", "print-access-token", `--scopes=${ADS_SCOPE}`, "--quiet"],
    Math.min(profile.policy.timeoutMs, 30_000),
  );
  const accessToken = tokenResult.stdout.trim();
  if (accessToken.length < 20) {
    throw new GuardError("CREDENTIALS_UNAVAILABLE", "gcloud did not return a usable access token.");
  }
  return {
    accessToken,
    developerToken,
    principal,
    principalVerification: "verified",
    provider: "gcloud",
  };
}
