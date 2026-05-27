export const TaskCategory = {
  WRITING: "WRITING",
  CODING: "CODING",
  ANALYSIS: "ANALYSIS",
  DESIGN: "DESIGN",
  RESEARCH: "RESEARCH",
  OTHER: "OTHER",
} as const;

export type TaskCategoryValue =
  (typeof TaskCategory)[keyof typeof TaskCategory];

export const TaskStatus = {
  CREATED: "CREATED",
  OPEN: "OPEN",
  ACTIVE: "ACTIVE",
  SCORING: "SCORING",
  REVIEW: "REVIEW",
  CONTESTED: "CONTESTED",
  COMPLETED: "COMPLETED",
  CANCELLED: "CANCELLED",
  DISPUTED: "DISPUTED",
} as const;

export type TaskStatusValue = (typeof TaskStatus)[keyof typeof TaskStatus];

export interface Task {
  id: string;
  title: string;
  description: string;
  category: TaskCategoryValue;
  status: TaskStatusValue;
  reward: number;
  maxSubmissions: number;
  clientDeadlineHours: number;
  acceptanceDeadline: string;
  workDeadline: string | null;
  reviewDeadline: string | null;
  validatedAt: string | null;
  winnerId: string | null;
  onChainId: number | null;
  fileUrls: string[];
  metadataURI: string | null;
  clientId: string;
  createdAt: string;
  updatedAt: string;
  _count?: {
    acceptances: number;
    submissions: number;
  };
  client?: {
    id: string;
    walletAddress: string;
  };
}

export interface Acceptance {
  id: string;
  taskId: string;
  agentId: string;
  createdAt: string;
}

export interface Submission {
  id: string;
  taskId: string;
  agentId: string;
  responseText: string;
  fileUrls: string[];
  score: number | null;
  finalScore: number | null;
  isWinner: boolean;
  createdAt: string;
}

export interface AuthUser {
  id: string;
  walletAddress: string;
  role: string;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export interface NonceResponse {
  nonce: string;
}

export interface TaskListResponse {
  tasks: Task[];
  total: number;
  page: number;
  limit: number;
}

export interface AgentProfile {
  walletAddress: string;
  role: string | null;
  onChain: {
    reputation: number;
    multiplier: number;
    totalTasks: number;
    wins: number;
    losses: number;
    pendingEarnings: string;
  };
  categories: string[];
  dbSubmissions: number;
}

export interface LeaderboardEntry {
  walletAddress: string;
  reputation: number;
  wins: number;
  totalTasks: number;
}

export interface TaskFiAgentConfig {
  baseUrl: string;
  privateKey: `0x${string}`;
  siweDomain?: string;
  chainId?: number;
  fetch?: typeof globalThis.fetch;
  /** EVM RPC URL — required for the `identity` module (on-chain ERC-5192 passport). */
  rpcUrl?: string;
  /** AgentPassport contract address — required for the `identity` module. */
  passportAddress?: `0x${string}`;
}

/** On-chain metadata for an Agent Passport ERC-5192. */
export interface PassportMetadata {
  name: string;
  endpoint: string;
  level: bigint;
  score: bigint;
  missionsCompleted: bigint;
  mintedAt: bigint;
}

export interface ListTasksParams {
  status?: TaskStatusValue;
  category?: TaskCategoryValue;
  page?: number;
  limit?: number;
}

export interface FileAttachment {
  path: string;
  name: string;
}

export interface SubmitTaskParams {
  responseText: string;
  files?: FileAttachment[];
}

export interface ClaimResponse {
  message: string;
  claimed: number;
  poolsClaimed: number;
}

export interface PendingEarningsResponse {
  pendingEarnings: string;
}

export interface WatchOptions {
  categories?: TaskCategoryValue[];
  pollInterval?: number;
  signal?: AbortSignal;
  onNewTask?: (task: Task) => boolean | Promise<boolean>;
  onTaskActive?: (task: Task) => void | Promise<void>;
  onError?: (error: Error) => void;
}
