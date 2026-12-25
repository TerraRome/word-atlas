import assert from "node:assert/strict";
import { test } from "node:test";
import { setLang } from "./index";
import { localizeTopics } from "./topics";

const DATASET_TOPICS: [string, string][] = [
  ["education", "教育"],
  ["work", "职场"],
  ["technology", "科技"],
  ["science", "科学"],
  ["environment", "环境"],
  ["health", "健康"],
  ["society", "社会"],
  ["government", "政法"],
  ["economy", "经济"],
  ["media", "媒体"],
  ["arts", "艺术"],
  ["travel", "旅行"],
  ["city", "城市"],
  ["nature", "自然"],
  ["daily", "生活"],
  ["emotion", "情感"],
  ["thinking", "思维"],
  ["sport", "运动"],
  ["history", "历史"],
];

test("localizeTopics translates all 19 dataset topics in id mode without Han characters", () => {
  setLang("id");
  const out = localizeTopics(DATASET_TOPICS);
  assert.equal(out.length, 19);
  for (let i = 0; i < DATASET_TOPICS.length; i++) {
    const [key, zhName] = DATASET_TOPICS[i];
    const [outKey, outName] = out[i];
    assert.equal(outKey, key);
    assert.notEqual(outName, zhName, `topic ${key} should be translated`);
    assert.equal(/[\u4e00-\u9fff]/.test(outName), false, `topic ${key} should not contain Han characters: ${outName}`);
  }
  assert.equal(out[0][1], "Pendidikan");
  assert.equal(out[4][1], "Lingkungan");
  assert.equal(out[18][1], "Sejarah");
});

test("localizeTopics preserves original names in zh mode", () => {
  setLang("zh");
  try {
    const out = localizeTopics(DATASET_TOPICS);
    assert.deepEqual(out, DATASET_TOPICS);
  } finally {
    setLang("id");
  }
});

test("localizeTopics falls back to original name for unknown topic keys", () => {
  setLang("id");
  const out = localizeTopics([["custom_topic", "自定义主题"]]);
  assert.deepEqual(out, [["custom_topic", "自定义主题"]]);
});
