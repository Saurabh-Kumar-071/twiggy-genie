import { getDb } from "@/src/db";
import { trackOrder } from "@/src/domain/commerce";
import { authenticateRequest } from "@/src/lib/auth";
import { errorResponse } from "@/src/lib/errors";

const POLL_INTERVAL_MS = 2000;
const MAX_STREAM_MS = 55_000;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const user = await authenticateRequest(request);
    const { id } = await params;
    const db = getDb();

    // Verify ownership and initial state before opening SSE stream.
    const initialOrder = await trackOrder(db, user, { order_id: id });
    const encoder = new TextEncoder();

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let closed = false;
        let lastStatus = initialOrder.status;
        let timer: ReturnType<typeof setInterval> | null = null;

        const sendEvent = (event: string, data: unknown) => {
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
            // Stream already closed by client disconnect.
          }
        };

        sendEvent("status", initialOrder);

        if (
          initialOrder.status === "DELIVERED" ||
          initialOrder.status === "CANCELLED"
        ) {
          sendEvent("done", { order_id: initialOrder.order_id, status: initialOrder.status });
          closed = true;
          controller.close();
          return;
        }

        const startedAt = Date.now();
        request.signal.addEventListener("abort", cleanup);

        timer = setInterval(async () => {
          if (closed) return;
          try {
            const latest = await trackOrder(db, user, { order_id: id });
            if (latest.status !== lastStatus) {
              lastStatus = latest.status;
              sendEvent("status", latest);
            } else {
              sendEvent("heartbeat", { ts: new Date().toISOString() });
            }

            if (
              latest.status === "DELIVERED" ||
              latest.status === "CANCELLED"
            ) {
              sendEvent("done", { order_id: latest.order_id, status: latest.status });
              cleanup();
              return;
            }

            if (Date.now() - startedAt >= MAX_STREAM_MS) {
              cleanup();
            }
          } catch {
            sendEvent("error", {
              code: "STREAM_POLL_ERROR",
              message: "Could not refresh order status. Reconnecting shortly.",
            });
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
