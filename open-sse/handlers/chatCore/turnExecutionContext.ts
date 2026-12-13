import { AsyncLocalStorage } from "node:async_hooks";

type TurnExecutionOwnership = { keys: Set<string> };

const context = new AsyncLocalStorage<TurnExecutionOwnership>();

export function runWithTurnExecutionOwnership<TResult>(callback: () => TResult): TResult {
  if (context.getStore()) return callback();
  return context.run({ keys: new Set() }, callback);
}

export function getTurnExecutionOwnership(): TurnExecutionOwnership | undefined {
  return context.getStore();
}
