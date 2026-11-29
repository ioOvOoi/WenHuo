#!/usr/bin/env node
/**
 * wh 的入口。所有逻辑在 cli/run.ts，这里只负责把退出码传出去。
 */

import { run } from "./run.ts";

process.exitCode = await run(process.argv.slice(2));
