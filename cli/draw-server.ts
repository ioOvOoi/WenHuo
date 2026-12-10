/**
 * 画框页只听 127.0.0.1。浏览器把百分比 POST 回来，写完就停。
 * 不访问外网，页面里也不引用外网脚本。
 */

import { createServer } from "node:http";
import { boxError, parseBoxes, type Box } from "../core/occlusion.ts";

export interface DrawServer {
  readonly url: string;
  readonly closed: Promise<void>;
  close(): void;
}

export async function openDrawServer(options: {
  readonly html: string;
  readonly onSave: (boxes: readonly Box[]) => Promise<void>;
}): Promise<DrawServer> {
  let finish = (): void => undefined;
  const closed = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const server = createServer((req, res) => {
    if (req.method === "GET") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(options.html);
      return;
    }
    if (req.method !== "POST" || req.url !== "/save") {
      res.writeHead(404);
      res.end();
      return;
    }
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      void (async () => {
        try {
          const boxes = postedBoxes(Buffer.concat(chunks).toString("utf8"));
          await options.onSave(boxes);
          res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
          res.end('{"ok":true}\n');
          server.close(() => finish());
        } catch (error) {
          res.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
          res.end((error as Error).message);
        }
      })();
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    server.close();
    throw new Error("画框服务没有拿到本机端口。");
  }
  return {
    url: `http://127.0.0.1:${address.port}/`,
    closed,
    close: () => server.close(() => finish()),
  };
}

function postedBoxes(text: string): Box[] {
  const boxes = parseBoxes(text);
  for (const box of boxes) {
    const reason = boxError(box);
    if (reason) throw new Error(reason);
  }
  return boxes;
}
