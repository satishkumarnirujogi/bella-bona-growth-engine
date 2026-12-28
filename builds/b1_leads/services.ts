// What a person needs to connect a service. Holds no secrets, so the browser may load it.
export type Service = { url: string; path: string; fields: { name: string; label: "API key" | "Client ID" | "Client secret" }[]; cost: "Searching is free of Dealfront credits." | "Each company found uses one Cognism search token." };
export const SERVICES: Record<string, Service> = {
  dealfront: { url: "https://app.leadfeeder.com/l/settings/website/", path: "Settings → Personal → API keys → Create a new API key", fields: [{ name: "api_key", label: "API key" }], cost: "Searching is free of Dealfront credits." },
  cognism: { url: "https://platform.cognism.com/settings/connect-api-m2m", path: "Settings → M2M Connect", fields: [{ name: "client_id", label: "Client ID" }, { name: "client_secret", label: "Client secret" }], cost: "Each company found uses one Cognism search token." },
};
