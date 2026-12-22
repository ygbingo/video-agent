import { NextResponse } from "next/server";

// The studio uses one local Next.js process. Share the lock across route modules.
const scope = globalThis as typeof globalThis & { dramaMutations?: Set<string> };
const active = scope.dramaMutations ??= new Set<string>();

export async function mutateProject(id: string, action: () => Promise<Response>) {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
    return NextResponse.json({ error: "项目编号无效" }, { status: 400 });
  }
  if (active.has(id)) {
    return NextResponse.json({ error: "项目正在处理其他任务，请完成后重试" }, { status: 409 });
  }
  active.add(id);
  try {
    return await action();
  } finally {
    active.delete(id);
  }
}
