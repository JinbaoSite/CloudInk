export type OrderedMessage = {
  id?: string;
  role: string;
  content: string;
  created_at?: string;
};

/**
 * Message order is authoritative. The server persists stream events in arrival
 * order, so the client must never infer a different order from activity kind
 * or timestamp (multiple events can legitimately share a timestamp).
 */
export function preserveMessageOrder<T extends OrderedMessage>(messages: T[]) {
  return [...messages];
}

export function findActivityInCurrentTurn<T extends OrderedMessage>(
  messages: T[],
  toolUseId: string,
  streamingAssistantId?: string,
) {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (
      message.role === "assistant" &&
      message.id === streamingAssistantId &&
      streamingAssistantId
    )
      continue;
    if (message.role === "user" || message.role === "assistant") break;
    if (message.role !== "activity") continue;
    try {
      const activity = JSON.parse(message.content) as { toolUseId?: string };
      if (activity.toolUseId === toolUseId) return index;
    } catch {}
  }
  return -1;
}

export function groupTurns<T extends OrderedMessage>(messages: T[]) {
  const turns: {
    start: number;
    user?: T;
    activities: T[];
    answers: number[];
    interruption?: T;
  }[] = [];
  let turn: (typeof turns)[number] | undefined;
  messages.forEach((message, index) => {
    if (!turn || message.role === "user") {
      turn = { start: index, activities: [], answers: [] };
      turns.push(turn);
    }
    if (message.role === "user") turn.user = message;
    if (message.role === "activity") turn.activities.push(message);
    if (message.role === "assistant") turn.answers.push(index);
    if (message.role === "interruption") turn.interruption = message;
  });
  return turns;
}

export function formatElapsed(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return seconds < 60
    ? `${seconds} 秒`
    : `${Math.floor(seconds / 60)} 分钟 ${seconds % 60} 秒`;
}
