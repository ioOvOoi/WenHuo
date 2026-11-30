// @ts-check
// 深模块约束（dependency-cruiser）。
//
// packages 下的每个包是一个深模块：大量行为藏在一个小接口后面。
// 一个包的公开面是它的入口文件：包根目录下的文件。实现放在子目录里，对外私有
// （约定 `lib/` 放实现、`tests/` 放测试，但任何子目录都算私有）。
// 一个包可以暴露多个小入口（index.ts、client.ts、server.ts……），
// 不要用一个巨大的桶文件把整个子树再导出一遍。
//
// 这里唯一需要改的是 PACKAGES_ROOT。

/** 包放在哪。根下每个直接子目录是一个包（扁平，不嵌套）。 */
const PACKAGES_ROOT = "packages";

// --- 以下由上面推导，不用改 -------------------------------------------------
const R = PACKAGES_ROOT;
/**
 * 包的私有内部：包内任何子目录里的东西。
 * 包根目录的文件是入口，不匹配这里，所以外部可以导入它们。
 */
const PACKAGE_INTERNALS = `^${R}/[^/]+/[^/]+/`;

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "entrypoint-boundary-from-app",
      comment:
        "包外的代码只能导入一个包的入口文件（根目录下的文件），不能碰它子目录里的东西。",
      severity: "error",
      from: { pathNot: `^${R}/` },
      to: { path: PACKAGE_INTERNALS },
    },
    {
      name: "entrypoint-boundary-across-packages",
      comment:
        "一个包自己的文件互相导入不受限，但碰到别的包只能走它的入口，不能进它的内部。",
      severity: "error",
      from: { path: `^${R}/([^/]+)/`, pathNot: `^${R}/[^/]+/tests/` },
      to: {
        path: PACKAGE_INTERNALS,
        pathNot: `^${R}/$1/`,
      },
    },
    {
      name: "tests-through-entrypoints",
      comment:
        "一个包的测试和所有人一样，只能通过入口使用它：可以导入任何包的入口和自己 tests/ 里的夹具，但不能碰任何包的内部，包括自己的。",
      severity: "error",
      from: { path: `^${R}/([^/]+)/tests/` },
      to: {
        path: PACKAGE_INTERNALS,
        pathNot: `^${R}/$1/tests/`,
      },
    },
    {
      name: "tests-folder-is-private",
      comment: "一个包的 tests/ 只有测试能用：别的代码不能导入夹具。",
      severity: "error",
      from: { pathNot: `^${R}/[^/]+/tests/` },
      to: { path: `^${R}/[^/]+/tests/` },
    },
    {
      name: "no-circular",
      comment: "不许有依赖环。想只在包内禁环，把范围收成 `^${R}/`。",
      severity: "error",
      from: {},
      to: { circular: true },
    },

    // --- 分层（可选，默认关闭）----------------------------------------------
    // 入口约束管的是「怎么导入」（必须走入口）。
    // 分层管的是「哪个包可以依赖哪个包」。需要时在这里加，例如：
    //
    // {
    //   name: "ui-may-not-depend-on-billing",
    //   severity: "error",
    //   from: { path: `^${R}/ui/` },
    //   to:   { path: `^${R}/billing/` },
    // },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "tsconfig.json" },
    enhancedResolveOptions: {
      extensions: [".ts", ".tsx", ".js", ".jsx", ".json"],
    },
  },
};
