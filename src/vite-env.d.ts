/// <reference types="vite/client" />

interface Window {
  facet?: {
    platform: string;
    saveImage: (
      data: ArrayBuffer,
      filename: string,
    ) => Promise<{ canceled: boolean; filePath?: string }>;
    ai: {
      status: () => Promise<import('./lib/ai').AiStatus>;
      edit: (payload: import('./lib/ai').AiEditPayload) => Promise<import('./lib/ai').AiEditResult>;
      settings: () => Promise<import('./lib/ai').AiSettings>;
      saveSettings: (
        input: import('./lib/ai').AiSettingsInput,
      ) => Promise<import('./lib/ai').AiSettingsResult>;
      clearSettings: () => Promise<import('./lib/ai').AiSettingsResult>;
    };
  };
}
