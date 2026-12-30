/// <reference types="vite/client" />

interface Window {
  facet?: {
    platform: string;
    saveImage: (
      data: ArrayBuffer,
      filename: string,
    ) => Promise<{ canceled: boolean; filePath?: string }>;
  };
}
