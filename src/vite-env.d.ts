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
      plan: (payload: import('./lib/ai').AiPlanPayload) => Promise<import('./lib/ai').AiPlanResult>;
      image: (payload: import('./lib/ai').AiImagePayload) => Promise<import('./lib/ai').AiImageResult>;
      settings: () => Promise<import('./lib/ai').AiSettings>;
      saveSettings: (
        input: import('./lib/ai').AiSettingsInput,
      ) => Promise<import('./lib/ai').AiSettingsResult>;
      clearSettings: () => Promise<import('./lib/ai').AiSettingsResult>;
    };
    phone: {
      start: () => Promise<import('./lib/phone').PhoneSession>;
      poll: (code: string) => Promise<import('./lib/phone').PhonePollResult>;
      stop: (code: string) => Promise<{ ok: boolean }>;
    };
  };
}
