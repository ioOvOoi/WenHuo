# 运行环境用 Node 26 + TypeScript

- Status: accepted

文火用 Node 26 运行 TypeScript，通过 npm 全局安装分发；格式化与 lint 用 Biome，测试用 `node --test`。候选里 Rust 在启动速度、单文件分发与编译期正确性上更好，但文火的核心资产是从旧项目迁移过来的领域逻辑与测试，而这些是 TypeScript。改用 Rust 意味着连测试一起重写，而重写后的行为没有第二个人能验证是否等价。Deno 的零配置优势已被 Node 26 的原生类型擦除抵消，且未来用 FSRS 权重训练时，官方 napi 与 WASI 包都以 Node 为一等目标。
