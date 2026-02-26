export const API_URL = "http://localhost:3000/api";

type QueueItem =
  | { type: "ADD_ITEM"; payload: { id: number }; resolve?: any; reject?: any }
  | {
      type: "SELECTION_ADD";
      payload: { id: number };
      resolve?: any;
      reject?: any;
    }
  | {
      type: "SELECTION_REMOVE";
      payload: { id: number };
      resolve?: any;
      reject?: any;
    }
  | {
      type: "SELECTION_MOVE";
      payload: { id: number; afterId: number | null };
      resolve?: any;
      reject?: any;
    };

class APIQueue {
  private queue: QueueItem[] = [];
  private pendingAdds = new Set<number>();

  constructor() {
    setInterval(() => this.flushAdds(), 10000);
    setInterval(() => this.flushSync(), 1000);
  }

  public queueAdd(id: number): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.pendingAdds.has(id)) return resolve();
      this.pendingAdds.add(id);
      this.queue.push({ type: "ADD_ITEM", payload: { id }, resolve, reject });
    });
  }

  public queueSelectionAdd(id: number) {
    this.queue.push({ type: "SELECTION_ADD", payload: { id } });
  }

  public queueSelectionRemove(id: number) {
    this.queue.push({ type: "SELECTION_REMOVE", payload: { id } });
  }

  public queueSelectionMove(id: number, afterId: number | null) {
    this.queue.push({ type: "SELECTION_MOVE", payload: { id, afterId } });
  }

  // Fetch logic directly returns the promise since it's just basic rate-limiting per second but fetch is immediate usually,
  // The prompt says "получения и изменения данных раз в секунду", but if user scrolls we might fetch instantly or debounce. We'll debounce fetch calls in the component to meet this requirement.

  public async fetchItems(page: number, q: string) {
    const res = await fetch(
      `${API_URL}/items?page=${page}&limit=20&q=${encodeURIComponent(q)}`,
    );
    return res.json();
  }

  public async fetchSelected(page: number, q: string) {
    const res = await fetch(
      `${API_URL}/selected?page=${page}&limit=20&q=${encodeURIComponent(q)}`,
    );
    return res.json();
  }

  private async flushAdds() {
    const addItems = this.queue.filter((q) => q.type === "ADD_ITEM") as Extract<
      QueueItem,
      { type: "ADD_ITEM" }
    >[];
    if (addItems.length === 0) return;

    this.queue = this.queue.filter((q) => q.type !== "ADD_ITEM");
    const idsToPost = addItems.map((q) => q.payload.id);

    try {
      const resp = await fetch(`${API_URL}/items/batch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: idsToPost }),
      });
      const data = await resp.json();
      addItems.forEach((item) => {
        this.pendingAdds.delete(item.payload.id);
        item.resolve?.(data);
      });
    } catch (err) {
      addItems.forEach((item) => {
        this.pendingAdds.delete(item.payload.id);
        item.reject?.(err);
      });
    }
  }

  private async flushSync() {
    const adds: number[] = [];
    const removes: number[] = [];
    const moves: { id: number; afterId: number | null }[] = [];

    const syncItems = this.queue.filter((q) => q.type !== "ADD_ITEM");
    if (syncItems.length === 0) return;

    this.queue = this.queue.filter((q) => q.type === "ADD_ITEM");

    for (const item of syncItems) {
      if (item.type === "SELECTION_ADD") adds.push(item.payload.id);
      else if (item.type === "SELECTION_REMOVE") removes.push(item.payload.id);
      else if (item.type === "SELECTION_MOVE") moves.push(item.payload);
    }

    try {
      await fetch(`${API_URL}/selected/batch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adds, removes, moves }),
      });
      syncItems.forEach((i) => i.resolve?.());
    } catch (err) {
      syncItems.forEach((i) => i.reject?.(err));
    }
  }
}

export const api = new APIQueue();
