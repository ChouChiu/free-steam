import { describe, expect, it } from "bun:test";
import type { TaskItem } from "@shared/types/index.ts";
import { upsertTaskInList } from "./queries";

function makeTask(overrides: Partial<TaskItem>): TaskItem {
  return {
    id: "t-1",
    app_id: 730,
    game_name: "CS2",
    action: "install",
    stage: "queued",
    progress: 0.1,
    status: "pending",
    message: "",
    preferred_source_id: null,
    dlc_ids: [],
    source_used: null,
    depot_count: null,
    backend_id: null,
    created_at: 1,
    finished_at: null,
    ...overrides,
  };
}

describe("upsertTaskInList", () => {
  it("prepends new tasks and replaces existing tasks in place", () => {
    const t1 = makeTask({ id: "t-1", progress: 0.1 });
    const t2 = makeTask({ id: "t-2", progress: 0.2 });
    const list = upsertTaskInList([t1], t2);
    expect(list.map((t) => t.id)).toEqual(["t-2", "t-1"]);

    const t1Done = makeTask({ id: "t-1", progress: 1, status: "succeeded" });
    const updated = upsertTaskInList(list, t1Done);
    expect(updated.map((t) => t.id)).toEqual(["t-2", "t-1"]);
    expect(updated[1]?.status).toBe("succeeded");
  });
});
