import assert from "node:assert/strict";
import test from "node:test";
import { buildQueue } from "./queue.ts";
import {
  DEFAULT_QUOTA,
  initialState,
  type CardState,
  type Note,
  type Quota,
  type TopicState,
} from "./types.ts";

const TODAY = "2026-01-10";

function note(path: string, id: string | null = null): Note {
  return { path, id, body: "" };
}

function st(id: string, patch: Partial<TopicState> = {}): TopicState {
  return { ...initialState(id), ...patch };
}

function states(...list: TopicState[]): Map<string, TopicState> {
  return new Map(list.map((s) => [s.id, s]));
}

function quota(patch: Partial<Quota> = {}): Quota {
  return { ...DEFAULT_QUOTA, ...patch };
}

function card(id: string, patch: Partial<CardState> = {}): CardState {
  return {
    id,
    parent: "p",
    cloze: "c1",
    priority: 50,
    retired: false,
    due: null,
    reps: 0,
    intervalDays: null,
    last: null,
    stability: null,
    stabilityFast: null,
    difficulty: null,
    lapses: 0,
    leech: false,
    ...patch,
  };
}

interface Args {
  readonly notes: readonly Note[];
  readonly states?: Map<string, TopicState>;
  readonly quota?: Quota;
  readonly readToday?: Set<string>;
  readonly fresh?: Set<string>;
  readonly skip?: Set<string>;
  readonly cards?: Map<string, CardState>;
  readonly shownToday?: Set<string>;
  readonly strandQuota?: Map<string, number>;
}

function paths(input: Args): string[] {
  return buildQueue({
    notes: input.notes,
    states: input.states ?? new Map(),
    today: TODAY,
    quota: input.quota ?? quota(),
    ...(input.readToday ? { readToday: input.readToday } : {}),
    ...(input.fresh ? { fresh: input.fresh } : {}),
    ...(input.skip ? { skip: input.skip } : {}),
    ...(input.cards ? { cards: input.cards } : {}),
    ...(input.shownToday ? { shownToday: input.shownToday } : {}),
    ...(input.strandQuota ? { strandQuota: input.strandQuota } : {}),
  }).entries.map((entry) => entry.path);
}

test("还没认领的笔记立刻可读", () => {
  assert.deepEqual(paths({ notes: [note("n.md")] }), ["n.md"]);
});

test("到期日没到的不进队列", () => {
  assert.deepEqual(
    paths({
      notes: [note("a.md", "a")],
      states: states(st("a", { due: "2026-02-01" })),
    }),
    []
  );
});

test("今天到期就进来", () => {
  assert.deepEqual(
    paths({
      notes: [note("a.md", "a")],
      states: states(st("a", { due: TODAY })),
    }),
    ["a.md"]
  );
});

test("了结的不进队列", () => {
  assert.deepEqual(
    paths({
      notes: [note("a.md", "a")],
      states: states(st("a", { retired: true })),
    }),
    []
  );
});

test("今天已经读过的不再出现", () => {
  assert.deepEqual(
    paths({
      notes: [note("a.md", "a")],
      states: states(st("a")),
      readToday: new Set(["a"]),
    }),
    []
  );
});

test("优先级小的先", () => {
  const notes = [note("a.md", "a"), note("b.md", "b")];
  assert.deepEqual(
    paths({
      notes,
      states: states(st("a", { priority: 80 }), st("b", { priority: 20 })),
    }),
    ["b.md", "a.md"]
  );
});

test("同优先级按到期日早的在前", () => {
  const notes = [note("a.md", "a"), note("b.md", "b")];
  assert.deepEqual(
    paths({
      notes,
      states: states(
        st("a", { due: "2026-01-10" }),
        st("b", { due: "2026-01-08" })
      ),
    }),
    ["b.md", "a.md"]
  );
});

test("到期日相同按路径", () => {
  const notes = [note("z.md", "z"), note("a.md", "a")];
  assert.deepEqual(paths({ notes, states: states(st("z"), st("a")) }), [
    "a.md",
    "z.md",
  ]);
});

test("文章与切片分桶", () => {
  const notes = [note("art.md", "art"), note("slice.md", "sl")];
  const result = buildQueue({
    notes,
    states: states(st("art"), st("sl", { parent: "art" })),
    today: TODAY,
    quota: quota({ article: 1, slice: 0 }),
  });
  assert.deepEqual(
    result.entries.map((e) => e.path),
    ["art.md"]
  );
  assert.equal(result.deferred.slice, 1);
  assert.deepEqual(
    result.entries.map((e) => e.category),
    ["article"]
  );
});

test("撞到分项上限跳过这一类，继续放别的类", () => {
  const notes = [note("a1.md", "a1"), note("a2.md", "a2"), note("s1.md", "s1")];
  const result = buildQueue({
    notes,
    states: states(st("a1"), st("a2"), st("s1", { parent: "a1" })),
    today: TODAY,
    quota: quota({ article: 1 }),
  });
  assert.deepEqual(
    result.entries.map((e) => e.path),
    ["a1.md", "s1.md"]
  );
  assert.equal(result.deferred.article, 1);
});

test("撞到总量上限，剩下的全部顺延", () => {
  const notes = [note("a.md", "a"), note("b.md", "b"), note("c.md", "c")];
  const result = buildQueue({
    notes,
    states: states(st("a"), st("b"), st("c")),
    today: TODAY,
    quota: quota({ total: 2 }),
  });
  assert.equal(result.entries.length, 2);
  assert.equal(result.deferred.article, 1);
});

test("今天才切的切片不出现在今天队列", () => {
  assert.deepEqual(
    paths({
      notes: [note("art.md", "art"), note("slice.md", "sl")],
      states: states(st("art", { retired: true }), st("sl", { parent: "art" })),
      fresh: new Set(["sl"]),
    }),
    []
  );
});

test("到期卡片排在主题前面，未到期与今天已出示的不出现", () => {
  const notes = [note("art.md", "art"), note("卡片.md", "card")];
  const due = buildQueue({
    notes,
    states: states(st("art", { priority: 0 }), st("card", { parent: "art" })),
    cards: new Map([["card", card("card", { priority: 90 })]]),
    today: TODAY,
    quota: quota(),
  });
  assert.deepEqual(
    due.entries.map((entry) => entry.path),
    ["卡片.md", "art.md"]
  );
  assert.equal(due.entries[0]?.category, "card");

  assert.deepEqual(
    paths({
      notes,
      states: states(st("art"), st("card", { parent: "art" })),
      cards: new Map([["card", card("card", { due: "2026-02-01" })]]),
    }),
    ["art.md"]
  );
  assert.deepEqual(
    paths({
      notes,
      states: states(st("art")),
      cards: new Map([["card", card("card")]]),
      shownToday: new Set(["card"]),
    }),
    ["art.md"]
  );
});

test("稍后与还没到可读起始日的不进队列，现在读排在其他主题前", () => {
  const notes = [note("后.md", "h"), note("现.md", "n"), note("普.md", "p")];
  assert.deepEqual(
    paths({
      notes,
      states: states(
        st("h", { held: true, priority: 0 }),
        st("n", { lead: true, priority: 90 }),
        st("p", { priority: 10 })
      ),
    }),
    ["现.md", "普.md"]
  );
  assert.deepEqual(
    paths({
      notes: [note("周.md", "w")],
      states: states(st("w", { readableFrom: "2026-01-11" })),
    }),
    []
  );
});

test("一条高优先级的线每天只占自己的配额", () => {
  const notes = [
    note("甲1.md", "a1"),
    note("甲2.md", "a2"),
    note("甲3.md", "a3"),
    note("乙.md", "b"),
  ];
  const result = buildQueue({
    notes,
    states: states(
      st("a1", { strand: "甲", priority: 0 }),
      st("a2", { strand: "甲", priority: 1 }),
      st("a3", { strand: "甲", priority: 2 }),
      st("b", { priority: 80 })
    ),
    today: TODAY,
    quota: quota(),
    strandQuota: new Map([["甲", 1]]),
  });
  assert.deepEqual(
    result.entries.map((entry) => entry.path),
    ["甲1.md", "乙.md"]
  );
  assert.equal(result.deferred.article, 2);
});

test("两条线按名字交错，而不是先取完一条", () => {
  const notes = [
    note("甲1.md", "a1"),
    note("甲2.md", "a2"),
    note("乙1.md", "b1"),
    note("乙2.md", "b2"),
  ];
  assert.deepEqual(
    paths({
      notes,
      states: states(
        st("a1", { strand: "甲", priority: 0 }),
        st("a2", { strand: "甲", priority: 1 }),
        st("b1", { strand: "乙", priority: 0 }),
        st("b2", { strand: "乙", priority: 1 })
      ),
      strandQuota: new Map([
        ["甲", 2],
        ["乙", 2],
      ]),
    }),
    ["乙1.md", "甲1.md", "乙2.md", "甲2.md"]
  );
});

test("同优先级、同到期日，先加入的在前，路径退到最后", () => {
  const notes = [note("b.md", "b"), note("a.md", "a")];
  assert.deepEqual(
    paths({
      notes,
      states: states(
        st("a", { joinedAt: 2, due: TODAY }),
        st("b", { joinedAt: 1, due: TODAY })
      ),
    }),
    ["b.md", "a.md"]
  );
});

test("优先级仍压过加入顺序", () => {
  const notes = [note("早.md", "early"), note("急.md", "urgent")];
  assert.deepEqual(
    paths({
      notes,
      states: states(
        st("early", { priority: 50, joinedAt: 1, due: TODAY }),
        st("urgent", { priority: 10, joinedAt: 9, due: TODAY })
      ),
    }),
    ["急.md", "早.md"]
  );
});

test("忘记过的排到同优先级末尾", () => {
  const notes = [note("忘.md", "tail"), note("常.md", "keep")];
  assert.deepEqual(
    paths({
      notes,
      states: states(
        st("tail", { tail: true, priority: 50, due: TODAY }),
        st("keep", { priority: 50, due: TODAY })
      ),
    }),
    ["常.md", "忘.md"]
  );
});

test("不同 id 的笔记互不影响", () => {
  const notes = [note("a.md", "a"), note("b.md", "b")];
  assert.deepEqual(
    paths({ notes, states: states(st("a", { retired: true }), st("b")) }),
    ["b.md"]
  );
});
