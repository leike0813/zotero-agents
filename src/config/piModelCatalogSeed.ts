import models from "./piModelCatalogSeed.json";

/** Explicitly captured official input; ordinary builds never refresh it. */
export const piModelCatalogSeed = {
  schemaVersion: 1,
  revision:
    "sha256-608e3d87d2a039cb7517943e61c7d151e8a2949044316013bf4c436af60cc0a6",
  minimumPiVersion: "0.80.7",
  models,
};
export const piModelCatalogSeedProvenance = {
  url: "https://pi.dev/api/models?pi-version=1.0.0&types=chat,image,classifier",
  runtimeVersion: "1.0.0",
  capturedAt: "2026-12-22",
  lastModified: "Thu, 15 Oct 2026 12:40:05 GMT",
  etag: '"a60a2ac095c606a7cb493f54031dafad"',
};
