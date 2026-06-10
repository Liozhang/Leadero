/**
 * Builtin tool definitions — aggregator.
 * Individual category files in ./definitions/ contain the actual tool configs.
 * Handler names map to functions in src/core/skill/builtin/registry.ts.
 */

import type { SkillConfig } from "../../../types/skill";
import searchDefs from "./definitions/search";
import readDefs from "./definitions/read";
import writeDefs from "./definitions/write";
import collectionsDefs from "./definitions/collections";
import batchDefs from "./definitions/batch";
import analysisDefs from "./definitions/analysis";
import synthesisDefs from "./definitions/synthesis";
import annotationsDefs from "./definitions/annotations";
import readerDefs from "./definitions/reader";
import exportDefs from "./definitions/export";
import maintenanceDefs from "./definitions/maintenance";
import memoryDefs from "./definitions/memory";
import tasksDefs from "./definitions/tasks";
import feedsDefs from "./definitions/feeds";
import skillsDefs from "./definitions/skills";
import chatHistoryDefs from "./definitions/chat-history";
import cronDefs from "./definitions/cron";
import brainDefs from "./definitions/brain";
import discoveryDefs from "./definitions/discovery";
import crosslinkDefs from "./definitions/crosslink";

export const builtinToolDefinitions: SkillConfig[] = [
  ...searchDefs,
  ...readDefs,
  ...writeDefs,
  ...collectionsDefs,
  ...batchDefs,
  ...analysisDefs,
  ...synthesisDefs,
  ...annotationsDefs,
  ...readerDefs,
  ...exportDefs,
  ...maintenanceDefs,
  ...memoryDefs,
  ...tasksDefs,
  ...feedsDefs,
  ...skillsDefs,
  ...chatHistoryDefs,
  ...cronDefs,
  ...brainDefs,
  ...discoveryDefs,
  ...crosslinkDefs,
];
