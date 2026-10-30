export interface Config {
  mode: 'mock' | 'live'; provider: 'gemini' | 'anthropic'; model: string;
  concurrency: number; rpm: number; maxCalls: number; retries: number;
  repairs: number; taskTimeoutMs: number; commandTimeoutMs: number;
  maxUsd: number; inputRate: number; outputRate: number; maxOutputTokens: number;
  mockFault: string;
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
  return {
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
}
