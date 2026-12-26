/** Links and services that differ per deployment. See .env.example. */
export const NAME = 'Back Row';
export const REPO_URL: string = import.meta.env.VITE_REPO_URL ?? '';
export const PEER = {
  host: (import.meta.env.VITE_PEER_HOST as string | undefined) || undefined,
  port: Number(import.meta.env.VITE_PEER_PORT) || undefined,
  path: (import.meta.env.VITE_PEER_PATH as string | undefined) || undefined,
  key: (import.meta.env.VITE_PEER_KEY as string | undefined) || undefined,
};
