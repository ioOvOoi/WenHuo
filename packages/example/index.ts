import { greet } from "./lib/impl.ts";

/** 示例包的公开入口。外面只看得到这个函数，看不到 `lib/` 里的实现。 */
export function hello(name: string): string {
  return greet(name);
}
