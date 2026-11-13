const defaultEnvironment = "development";

type RoamenuEnvironment = "production" | "preview" | "development";

function getEnvironment(): RoamenuEnvironment {
  const value = process.env.ROAMENU_ENVIRONMENT;
  if (value === "production" || value === "preview" || value === "development") return value;
  return defaultEnvironment;
}

export function getStorageNamespace(): string {
  const environment = getEnvironment();
  return environment === "production" ? "" : `${environment}:`;
}

export function isProductionEnvironment(): boolean {
  return process.env.VERCEL_ENV === "production" || getEnvironment() === "production";
}
