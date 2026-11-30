export class AuthTokenError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = 'AuthTokenError';
  }
}

type TokenResult = { data: { token?: string } | null; error: { status?: number; code?: string } | null };
export function accessTokenFromResult({ data, error }: TokenResult): string {
  if (!error && typeof data?.token === 'string' && data.token.length > 0) return data.token;
  if (error?.status === 401 || error?.code === 'UNAUTHORIZED' || error?.code === 'INVALID_SESSION') {
    throw new AuthTokenError('Votre session a expiré. Reconnectez-vous.', 401);
  }
  throw new AuthTokenError('Le service de connexion est temporairement inaccessible. Réessayez dans quelques secondes.', error?.status ?? 503);
}
