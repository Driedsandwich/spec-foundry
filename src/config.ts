import type { Role } from './types.js';

export const modelRoles: readonly Role[] = ['planner', 'arbiter', 'test-writer', 'builder-domain', 'builder-interface'];
export interface RoleModelConfig { model: string; inputRate: number; outputRate: number; }

export interface Config {
  mode: 'mock' | 'live'; provider: 'gemini' | 'anthropic'; model: string;
  roleModels?: Partial<Record<Role, Partial<RoleModelConfig>>>;
  concurrency: number; rpm: number; maxCalls: number; retries: number;
  repairs: number; taskTimeoutMs: number; commandTimeoutMs: number;
  maxUsd: number; inputRate: number; outputRate: number; maxOutputTokens: number;
  mockFault: string;
}

export function roleConfig(config: Config, role?: Role): RoleModelConfig {
  if (config.mode === 'mock') return { model: 'mock-fixture', inputRate: 0, outputRate: 0 };
  const override = role ? config.roleModels?.[role] : undefined;
  const model = override?.model ?? config.model;
  if (!model.trim()) throw new Error(`Model for ${role ?? 'default'} must not be empty`);
  for (const rate of ['inputRate', 'outputRate'] as const) {
    if (model !== config.model && override?.[rate] === undefined) {
      throw new Error(`Set explicit ${rate} for ${role}: model ${model} differs from ${config.model}; prices are not guessed`);
    }
    if (override?.[rate] !== undefined && (!Number.isFinite(override[rate]) || override[rate]! <= 0)) {
      throw new Error(`${rate} for ${role} must be a finite number > 0`);
    }
  }
  return { model, inputRate: override?.inputRate ?? config.inputRate, outputRate: override?.outputRate ?? config.outputRate };
}

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): Config {
  const num = (key: string, fallback: number, min = 0, integer = false) => {
    const n = Number(env[key] ?? fallback);
    if (!Number.isFinite(n) || n < min || (integer && !Number.isInteger(n))) {
      throw new Error(`${key} must be ${integer ? 'an integer' : 'a number'} >= ${min}`);
    }
    return n;
  };
  const mode = env.FACTORY_MODE ?? 'mock';
  const provider = env.FACTORY_PROVIDER ?? 'gemini';
  if (mode !== 'mock' && mode !== 'live') throw new Error('FACTORY_MODE must be mock or live');
  if (provider !== 'gemini' && provider !== 'anthropic') throw new Error('FACTORY_PROVIDER must be gemini or anthropic');
  if (mode === 'live') {
    const key = provider === 'gemini' ? 'GEMINI_API_KEY' : 'ANTHROPIC_API_KEY';
    if (!env[key]) throw new Error(`Set ${key} for live mode`);
    for (const rate of ['FACTORY_INPUT_USD_PER_MILLION', 'FACTORY_OUTPUT_USD_PER_MILLION']) {
      if (!env[rate]) throw new Error(`Set ${rate} to your provider's current rate; prices are not guessed`);
    }
  }
  const config: Config = {
    mode, provider,
    model: mode === 'mock' ? 'mock-fixture' : env.FACTORY_MODEL ??
      (provider === 'gemini' ? 'gemini-3.5-flash-lite' : 'claude-haiku-4-5'),
    concurrency: num('FACTORY_MAX_CONCURRENT', 3, 1, true),
    rpm: num('FACTORY_RPM', 30, 1, true),
    maxCalls: num('FACTORY_MAX_CALLS', 24, 0, true),
    retries: num('FACTORY_PROVIDER_RETRIES', 1, 0, true),
    repairs: num('FACTORY_REPAIR_ROUNDS', 2, 0, true),
    taskTimeoutMs: num('FACTORY_TASK_TIMEOUT_MS', 180_000, 1, true),
    commandTimeoutMs: num('FACTORY_COMMAND_TIMEOUT_MS', 30_000, 1, true),
    maxUsd: num('FACTORY_MAX_USD', 2, 0),
    inputRate: num('FACTORY_INPUT_USD_PER_MILLION', 0, mode === 'live' ? 0.000001 : 0),
    outputRate: num('FACTORY_OUTPUT_USD_PER_MILLION', 0, mode === 'live' ? 0.000001 : 0),
    maxOutputTokens: num('FACTORY_MAX_OUTPUT_TOKENS', 12_000, 1, true),
    mockFault: env.FACTORY_MOCK_FAULT ?? '',
  };
  if (mode === 'live') {
    for (const role of modelRoles) {
      const prefix = `FACTORY_${role.replaceAll('-', '_').toUpperCase()}`;
      const override: Partial<RoleModelConfig> = {};
      if (env[`${prefix}_MODEL`] !== undefined) override.model = env[`${prefix}_MODEL`];
      for (const [suffix, field] of [['INPUT', 'inputRate'], ['OUTPUT', 'outputRate']] as const) {
        const key = `${prefix}_${suffix}_USD_PER_MILLION`;
        if (env[key] !== undefined) override[field] = num(key, 0, 0.000001);
      }
      if (Object.keys(override).length) (config.roleModels ??= {})[role] = override;
      roleConfig(config, role);
    }
  }
  return config;
}
