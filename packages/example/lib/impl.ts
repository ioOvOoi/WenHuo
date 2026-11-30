/** 示例包的内部实现。在子目录里，包外的代码碰不到它。 */
export function greet(name: string): string {
  return `你好，${name}`;
}
