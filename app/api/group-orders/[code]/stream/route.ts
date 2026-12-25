import { getDb } from "@/src/db";
import { getGroupOrder } from "@/src/domain/group-orders";
import { getCurrentSessionUser } from "@/src/lib/auth";
import { errorResponse } from "@/src/lib/errors";

const POLL_INTERVAL_MS = 2500;
const MAX_STREAM_MS = 55_000;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ code: string }> },
): Promise<Response> {
  try {
    const { code } = await params;
    const viewer = await getCurrentSessionUser();
    const db = getDb();
    const initial = await getGroupOrder(db, code, viewer);
    const encoder = new TextEncoder();

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        let closed = false;
        let lastSignature = `${initial.status}:${initial.total_rupees}:${initial.items.length}`;
        let timer: ReturnType<typeof setInterval> | null = null;

        const send = (event: string, data: unknown) => {
          if (closed) return;
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
          );
        };

        const cleanup = () => {
          if (closed) return;
          closed = true;
          if (timer) {
            clearInterval(timer);
            timer = null;
          }
          try {
            controller.close();
          } catch {
            // Stream closed by client disconnect.
          }
        };

        send("update", initial);
        if (initial.status !== "OPEN") {
          closed = true;
          controller.close();
          return;
        }

        const startedAt = Date.now();
        request.signal.addEventListener("abort", cleanup);

        timer = setInterval(async () => {
          if (closed) return;
          try {
            const latest = await getGroupOrder(db, code, viewer);
            const sig = `${latest.status}:${latest.total_rupees}:${latest.items.length}`;
            if (sig !== lastSignature) {
              lastSignature = sig;
              send("update", latest);
            }
            if (latest.status !== "OPEN" || Date.now() - startedAt >= MAX_STREAM_MS) {
              cleanup();
            }
          } catch {
            cleanup();
          }
        }, POLL_INTERVAL_MS);
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
