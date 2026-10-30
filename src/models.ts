import { defineRuntime, GeminiGenerateContent, RuntimeState, supportedModels } from '@mozaik-ai/core';
import type { Config } from './config.js';

export function liveModels(config: Config): typeof supportedModels {
  const models = supportedModels.filter(m => m.specification.name === config.model &&
    m.specification.provider === (config.provider === 'gemini' ? 'google' : 'anthropic'));
  if (models.length !== 1) throw new Error(`Model ${config.model} is not registered for ${config.provider} in Mozaik 4.1.0`);
  return models.map(model => {
    if (config.provider !== 'gemini') return model;
    const mapper = model.endpoint.endpointMapper;
    // 4.1.0's Gemini mapper omits maxOutputTokens. Its public mapper injection
    // point lets us forward the documented Google GenerateContentConfig field.
    const endpoint = new GeminiGenerateContent({
      toRequest(input) {
        const request = mapper.toRequest(input);
        return { ...request, config: { ...request.config, maxOutputTokens: input.maxOutputTokens } };
      },
      toResponse(response) { return mapper.toResponse(response); },
    });
    return { ...model, endpoint };
  });
}

export function liveRunner(config: Config) {
  class HolderState extends RuntimeState {}
  // Public access preserves the standard runner's actual input validator.
  return defineRuntime<HolderState>().initializeRuntime({ state: new HolderState(),
    inferenceRunnerConfig: { supportedModels: liveModels(config) } }).getInferenceRunner();
}
