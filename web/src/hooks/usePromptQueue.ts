import { useCallback, useEffect, useRef, useState } from "react";

import type { PromptQueue } from "@/lib/promptQueue";
import { emptyQueue, loadQueue, recoverQueueOnLoad, saveQueue } from "@/lib/promptQueue";

/**
 * Per-project Prompt Queue state, persisted to localStorage on every update.
 * On load, `recoverQueueOnLoad` honestly marks reload-interrupted items as
 * failed (never silently re-runs them).
 */
export function usePromptQueue(projectId: string): {
  queue: PromptQueue;
  updateQueue: (fn: (queue: PromptQueue) => PromptQueue) => void;
} {
  const [queue, setQueue] = useState<PromptQueue>(() => {
    if (!projectId) return emptyQueue();
    const recovered = recoverQueueOnLoad(loadQueue(projectId));
    saveQueue(projectId, recovered);
    return recovered;
  });
  const projectRef = useRef<string>(projectId);

  useEffect(() => {
    if (projectRef.current === projectId) return;
    projectRef.current = projectId;
    if (!projectId) {
      setQueue(emptyQueue());
      return;
    }
    const recovered = recoverQueueOnLoad(loadQueue(projectId));
    saveQueue(projectId, recovered);
    setQueue(recovered);
  }, [projectId]);

  const updateQueue = useCallback(
    (fn: (queue: PromptQueue) => PromptQueue) => {
      setQueue((prev) => {
        const next = fn(prev);
        if (projectRef.current) saveQueue(projectRef.current, next);
        return next;
      });
    },
    [],
  );

  return { queue, updateQueue };
}
