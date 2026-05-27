import { privateKeyToAccount } from "viem/accounts";
import { SiweMessage } from "siwe";
import type { HttpClient } from "./http.js";
import type { AuthResponse, NonceResponse } from "./types.js";
import { TaskFiError, ErrorCode } from "./errors.js";

const AUTH_BUFFER_MS = 5 * 60 * 1000; // 5 minutes before expiry

export class AuthManager {
  private readonly http: HttpClient;
  private readonly account;
  private readonly siweDomain: string;
  private readonly chainId: number;
  private tokenExp: number = 0;
  private loginPromise: Promise<void> | null = null;

  constructor(
    http: HttpClient,
    privateKey: `0x${string}`,
    siweDomain: string,
    chainId: number,
  ) {
    this.http = http;
    this.account = privateKeyToAccount(privateKey);
    this.siweDomain = siweDomain;
    this.chainId = chainId;
  }

  get address(): string {
    return this.account.address;
  }

  async login(): Promise<AuthResponse> {
    // 1. Get nonce
    const { nonce } = await this.http.request<NonceResponse>({
      method: "POST",
      path: "/api/auth/nonce",
      body: { address: this.account.address },
    });

    // 2. Build SIWE message
    const siweMessage = new SiweMessage({
      domain: this.siweDomain,
      address: this.account.address,
      statement: "Sign in to TaskFi",
      uri: `https://${this.siweDomain}`,
      version: "1",
      chainId: this.chainId,
      nonce,
    });
    const messageStr = siweMessage.prepareMessage();

    // 3. Sign
    const signature = await this.account.signMessage({
      message: messageStr,
    });

    // 4. Verify
    let authResponse: AuthResponse;
    try {
      authResponse = await this.http.request<AuthResponse>({
        method: "POST",
        path: "/api/auth/verify",
        body: { message: messageStr, signature },
      });
    } catch (err) {
      if (err instanceof TaskFiError) {
        throw new TaskFiError(
          `Authentication failed: ${err.message}`,
          ErrorCode.AUTH_FAILED,
          err.status,
          err.details,
        );
      }
      throw err;
    }

    // 5. Store token and decode expiration
    this.http.setToken(authResponse.token);
    this.tokenExp = decodeJwtExp(authResponse.token);

    return authResponse;
  }

  async ensureAuth(): Promise<void> {
    if (Date.now() >= this.tokenExp - AUTH_BUFFER_MS) {
      if (this.loginPromise) {
        await this.loginPromise;
        return;
      }
      this.loginPromise = this.login()
        .then(() => {})
        .finally(() => {
          this.loginPromise = null;
        });
      await this.loginPromise;
    }
  }

  isAuthenticated(): boolean {
    return Date.now() < this.tokenExp - AUTH_BUFFER_MS;
  }
}

/**
 * Decode JWT expiration without a library.
 * Returns expiration timestamp in milliseconds, or 0 if unreadable.
 */
function decodeJwtExp(token: string): number {
  try {
    const parts = token.split(".");
    const payload = parts[1];
    if (!payload) return 0;

    // base64url → base64
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const json = Buffer.from(base64, "base64").toString("utf-8");
    const data = JSON.parse(json) as { exp?: number };

    return data.exp ? data.exp * 1000 : 0;
  } catch {
    return 0;
  }
}
