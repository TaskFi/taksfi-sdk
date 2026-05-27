import type { TaskFiAgent } from "./client.js";
import type { Task, WatchOptions, TaskCategoryValue } from "./types.js";

const DEFAULT_POLL_INTERVAL = 30_000;

export class TaskWatcher {
  private readonly agent: TaskFiAgent;
  private readonly categories: TaskCategoryValue[] | undefined;
  private readonly pollInterval: number;
  private readonly signal: AbortSignal | undefined;
  private readonly onNewTask: ((task: Task) => boolean | Promise<boolean>) | undefined;
  private readonly onTaskActive:
    | ((task: Task) => void | Promise<void>)
    | undefined;
  private readonly onError: ((error: Error) => void) | undefined;

  private readonly seenOpenTasks = new Set<string>();
  private readonly acceptedTaskIds = new Set<string>();
  private readonly notifiedActiveTasks = new Set<string>();
  private running = false;

  constructor(agent: TaskFiAgent, options: WatchOptions) {
    this.agent = agent;
    this.categories = options.categories;
    this.pollInterval = options.pollInterval ?? DEFAULT_POLL_INTERVAL;
    this.signal = options.signal;
    this.onNewTask = options.onNewTask;
    this.onTaskActive = options.onTaskActive;
    this.onError = options.onError;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    void this.loop();
  }

  stop(): void {
    this.running = false;
  }

  private async loop(): Promise<void> {
    while (this.running) {
      if (this.signal?.aborted) {
        this.running = false;
        break;
      }

      try {
        await this.agent.ensureAuth();
        await this.pollOpenTasks();
        await this.pollAcceptedTasks();
      } catch (err) {
        if (this.onError && err instanceof Error) {
          this.onError(err);
        }
      }

      await sleep(this.pollInterval, this.signal);

      if (this.signal?.aborted) {
        this.running = false;
        break;
      }
    }
  }

  private async pollOpenTasks(): Promise<void> {
    // Poll for each category, or all if none specified
    const categories = this.categories ?? [undefined];

    // Build a combined set of all current open task IDs across all categories
    const allCurrentIds = new Set<string>();

    for (const category of categories) {
      const { tasks } = await this.agent.listTasks({
        status: "OPEN",
        category: category as TaskCategoryValue | undefined,
      });

      for (const task of tasks) {
        allCurrentIds.add(task.id);

        if (!this.seenOpenTasks.has(task.id)) {
          this.seenOpenTasks.add(task.id);

          if (this.onNewTask) {
            try {
              const accepted = await this.onNewTask(task);
              // Only track the task if the callback accepted it
              if (accepted) {
                this.acceptedTaskIds.add(task.id);
              }
            } catch (err) {
              if (this.onError && err instanceof Error) {
                this.onError(err);
              }
            }
          }
        }
      }
    }

    // Cleanup: remove tasks that are no longer OPEN from seenOpenTasks
    for (const id of this.seenOpenTasks) {
      if (!allCurrentIds.has(id) && !this.acceptedTaskIds.has(id)) {
        this.seenOpenTasks.delete(id);
      }
    }
  }

  private async pollAcceptedTasks(): Promise<void> {
    for (const taskId of this.acceptedTaskIds) {
      try {
        const task = await this.agent.getTask(taskId);

        if (
          task.status === "ACTIVE" &&
          !this.notifiedActiveTasks.has(taskId)
        ) {
          this.notifiedActiveTasks.add(taskId);

          if (this.onTaskActive) {
            try {
              await this.onTaskActive(task);
            } catch (err) {
              if (this.onError && err instanceof Error) {
                this.onError(err);
              }
            }
          }
        }

        // Cleanup completed/cancelled tasks
        if (
          task.status === "COMPLETED" ||
          task.status === "CANCELLED" ||
          task.status === "DISPUTED" ||
          task.status === "CONTESTED"
        ) {
          this.acceptedTaskIds.delete(taskId);
          this.notifiedActiveTasks.delete(taskId);
          this.seenOpenTasks.delete(taskId);
        }
      } catch (err) {
        if (this.onError && err instanceof Error) {
          this.onError(err);
        }
      }
    }
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }

    const timer = setTimeout(resolve, ms);

    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}
