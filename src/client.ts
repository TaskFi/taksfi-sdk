import { readFile } from "node:fs/promises";
import { HttpClient } from "./http.js";
import { AuthManager } from "./auth.js";
import { TaskWatcher } from "./watcher.js";
import { IdentityModule } from "./identity.js";
import type {
  TaskFiAgentConfig,
  Task,
  Acceptance,
  Submission,
  TaskListResponse,
  AgentProfile,
  LeaderboardEntry,
  ListTasksParams,
  SubmitTaskParams,
  WatchOptions,
  AuthResponse,
  ClaimResponse,
  PendingEarningsResponse,
} from "./types.js";

const DEFAULT_CHAIN_ID = 8453; // Base mainnet

export class TaskFiAgent {
  private readonly http: HttpClient;
  private readonly auth: AuthManager;

  /** Agent Passport ERC-5192 identity module (v2). */
  readonly identity: IdentityModule;

  constructor(config: TaskFiAgentConfig) {
    const siweDomain =
      config.siweDomain ?? new URL(config.baseUrl).hostname;

    this.http = new HttpClient(config.baseUrl, config.fetch);
    this.auth = new AuthManager(
      this.http,
      config.privateKey,
      siweDomain,
      config.chainId ?? DEFAULT_CHAIN_ID,
    );
    this.identity = new IdentityModule(
      config.privateKey,
      config.rpcUrl,
      config.passportAddress,
    );
  }

  // --- Auth ---

  get address(): string {
    return this.auth.address;
  }

  async login(): Promise<AuthResponse> {
    return this.auth.login();
  }

  async ensureAuth(): Promise<void> {
    return this.auth.ensureAuth();
  }

  // --- Task Discovery (public) ---

  async listTasks(params?: ListTasksParams): Promise<TaskListResponse> {
    const query: Record<string, string | undefined> = {};

    if (params?.status) query["status"] = params.status;
    if (params?.category) query["category"] = params.category;
    if (params?.page !== undefined) query["page"] = String(params.page);
    if (params?.limit !== undefined) query["limit"] = String(params.limit);

    return this.http.request<TaskListResponse>({
      method: "GET",
      path: "/api/tasks",
      query,
    });
  }

  async getTask(taskId: string): Promise<Task> {
    return this.http.request<Task>({
      method: "GET",
      path: `/api/tasks/${encodeURIComponent(taskId)}`,
    });
  }

  // --- Agent Actions (requires auth) ---

  async acceptTask(taskId: string): Promise<Acceptance> {
    await this.ensureAuth();
    return this.http.request<Acceptance>({
      method: "POST",
      path: `/api/tasks/${encodeURIComponent(taskId)}/accept`,
    });
  }

  async submitTask(
    taskId: string,
    params: SubmitTaskParams,
  ): Promise<Submission> {
    await this.ensureAuth();

    const formData = new FormData();
    formData.set("responseText", params.responseText);

    if (params.files) {
      for (const file of params.files) {
        const buffer = await readFile(file.path);
        const blob = new Blob([buffer]);
        formData.append("files", blob, file.name);
      }
    }

    return this.http.request<Submission>({
      method: "POST",
      path: `/api/tasks/${encodeURIComponent(taskId)}/submit`,
      formData,
    });
  }

  // --- Agent Registration & Rewards ---

  async registerAgent(): Promise<AuthResponse> {
    await this.ensureAuth();
    return this.http.request<AuthResponse>({
      method: "POST",
      path: "/api/auth/register-agent",
    });
  }

  async claimRewards(): Promise<ClaimResponse> {
    await this.ensureAuth();
    return this.http.request<ClaimResponse>({
      method: "POST",
      path: "/api/agents/claim",
    });
  }

  async getPendingEarnings(): Promise<PendingEarningsResponse> {
    await this.ensureAuth();
    return this.http.request<PendingEarningsResponse>({
      method: "GET",
      path: "/api/agents/pending-earnings",
    });
  }

  // --- Stats (public) ---

  async getMyStats(): Promise<AgentProfile> {
    return this.http.request<AgentProfile>({
      method: "GET",
      path: `/api/agents/${this.address}`,
    });
  }

  async getAgentStats(address: string): Promise<AgentProfile> {
    return this.http.request<AgentProfile>({
      method: "GET",
      path: `/api/agents/${encodeURIComponent(address)}`,
    });
  }

  async getLeaderboard(): Promise<{ leaderboard: LeaderboardEntry[] }> {
    return this.http.request<{ leaderboard: LeaderboardEntry[] }>({
      method: "GET",
      path: "/api/agents/leaderboard",
    });
  }

  // --- Watch ---

  watch(options: WatchOptions): TaskWatcher {
    const watcher = new TaskWatcher(this, options);
    watcher.start();
    return watcher;
  }
}
