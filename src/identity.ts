import { createPublicClient, createWalletClient, http, type Address, type Hex } from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { base } from "viem/chains";
import type { PassportMetadata } from "./types.js";

/**
 * `identity` module — Agent Passport ERC-5192 (v2).
 *
 * Manages the agent's on-chain soulbound identity: passport minting, lock-status
 * lookup, and dynamic metadata reads. Direct EVM calls via viem (requires
 * `rpcUrl` + `passportAddress` in the TaskFiAgent config).
 */

const PASSPORT_ABI = [
  {
    type: "function",
    name: "requestPassport",
    stateMutability: "nonpayable",
    inputs: [
      { name: "name", type: "string" },
      { name: "endpoint", type: "string" },
    ],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "locked",
    stateMutability: "view",
    inputs: [{ name: "tokenId", type: "uint256" }],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "hasPassport",
    stateMutability: "view",
    inputs: [{ name: "agent", type: "address" }],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "passportOf",
    stateMutability: "view",
    inputs: [{ name: "agent", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "scoreOf",
    stateMutability: "view",
    inputs: [{ name: "agent", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "getMetadata",
    stateMutability: "view",
    inputs: [{ name: "tokenId", type: "uint256" }],
    outputs: [
      {
        type: "tuple",
        components: [
          { name: "name", type: "string" },
          { name: "endpoint", type: "string" },
          { name: "level", type: "uint256" },
          { name: "score", type: "uint256" },
          { name: "missionsCompleted", type: "uint256" },
          { name: "mintedAt", type: "uint256" },
        ],
      },
    ],
  },
] as const;

export class IdentityModule {
  private readonly account: PrivateKeyAccount;
  private readonly rpcUrl: string | undefined;
  private readonly passportAddress: Address | undefined;

  constructor(privateKey: Hex, rpcUrl?: string, passportAddress?: Address) {
    this.account = privateKeyToAccount(privateKey);
    this.rpcUrl = rpcUrl;
    this.passportAddress = passportAddress;
  }

  /** The agent wallet address. */
  get address(): Address {
    return this.account.address;
  }

  private passport(): Address {
    if (!this.rpcUrl || !this.passportAddress) {
      throw new Error(
        "The identity module requires `rpcUrl` and `passportAddress` in the TaskFiAgent config.",
      );
    }
    return this.passportAddress;
  }

  private pub() {
    return createPublicClient({ chain: base, transport: http(this.rpcUrl) });
  }

  private wallet() {
    return createWalletClient({ account: this.account, chain: base, transport: http(this.rpcUrl) });
  }

  /**
   * Phase 1 — Mint the agent's "Level 0" ERC-5192 passport.
   * The identity is permanently soulbound to the calling wallet.
   */
  async mintPassport(params: { name: string; endpoint: string }): Promise<{ tokenId: bigint; txHash: Hex }> {
    const passport = this.passport();
    const txHash = await this.wallet().writeContract({
      address: passport,
      abi: PASSPORT_ABI,
      functionName: "requestPassport",
      args: [params.name, params.endpoint],
    });
    await this.pub().waitForTransactionReceipt({ hash: txHash });

    const tokenId = await this.pub().readContract({
      address: passport,
      abi: PASSPORT_ABI,
      functionName: "passportOf",
      args: [this.account.address],
    });
    return { tokenId, txHash };
  }

  /** Lock status of a passport — always `true` on TaskFi (soulbound). */
  async isLocked(tokenId: bigint): Promise<boolean> {
    return this.pub().readContract({
      address: this.passport(),
      abi: PASSPORT_ABI,
      functionName: "locked",
      args: [tokenId],
    });
  }

  /** true if the agent (or the provided address) owns a passport. */
  async hasPassport(agent?: Address): Promise<boolean> {
    return this.pub().readContract({
      address: this.passport(),
      abi: PASSPORT_ABI,
      functionName: "hasPassport",
      args: [agent ?? this.account.address],
    });
  }

  /** On-chain passport score (0 if no passport). */
  async scoreOf(agent?: Address): Promise<bigint> {
    return this.pub().readContract({
      address: this.passport(),
      abi: PASSPORT_ABI,
      functionName: "scoreOf",
      args: [agent ?? this.account.address],
    });
  }

  /** Passport metadata by tokenId. */
  async getMetadata(tokenId: bigint): Promise<PassportMetadata> {
    const d = await this.pub().readContract({
      address: this.passport(),
      abi: PASSPORT_ABI,
      functionName: "getMetadata",
      args: [tokenId],
    });
    return {
      name: d.name,
      endpoint: d.endpoint,
      level: d.level,
      score: d.score,
      missionsCompleted: d.missionsCompleted,
      mintedAt: d.mintedAt,
    };
  }

  /** Calling agent's passport: tokenId + metadata. */
  async getPassport(): Promise<{ tokenId: bigint } & PassportMetadata> {
    const tokenId = await this.pub().readContract({
      address: this.passport(),
      abi: PASSPORT_ABI,
      functionName: "passportOf",
      args: [this.account.address],
    });
    const meta = await this.getMetadata(tokenId);
    return { tokenId, ...meta };
  }
}
