export const appConfig = {
  demoMode: import.meta.env.VITE_REPOMIND_DEMO_MODE !== 'false',
  apiBaseUrl: import.meta.env.VITE_REPOMIND_API_BASE_URL ?? '',
}

export type RepositoryAnalysisProvider = {
  analyze(repository: string): AsyncIterable<{ stage: number; message: string }>
}

// The UI consumes this provider contract. No network endpoint is assumed until a
// backend adapter is supplied by the deployment.
export const backendConfigured = Boolean(appConfig.apiBaseUrl)
