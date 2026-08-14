/**
 * Builtin tool definitions — aggregator.
 * Individual category files in ./definitions/ contain the actual tool configs.
 * Handler names map to functions in src/core/tool/builtin/registry.ts.
 */

import type { ToolConfig } from "../../../types/tool";
import searchDefs from "./definitions/search";
import patentDefs from "./definitions/patent";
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
import trashDefs from "./definitions/trash";
import curationDefs from "./definitions/curation";
import memoryDefs from "./definitions/memory";
import tasksDefs from "./definitions/tasks";
import feedsDefs from "./definitions/feeds";
import chatHistoryDefs from "./definitions/chat-history";
import cronDefs from "./definitions/cron";
import brainDefs from "./definitions/brain";
import discoveryDefs from "./definitions/discovery";
import agentDefs from "./definitions/agent";
import trackingDefs from "./definitions/tracking";
import datasourceFileDefs from "./definitions/datasource-files";
import datasourceQueryDefs from "./definitions/datasource-query";
import datasourceWriteDefs from "./definitions/datasource-write";
import probeDefs from "./definitions/probe";

export const builtinToolDefinitions: ToolConfig[] = [
  ...searchDefs,
  ...patentDefs,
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
  ...trashDefs,
  ...curationDefs,
  ...memoryDefs,
  ...tasksDefs,
  ...feedsDefs,
  ...chatHistoryDefs,
  ...cronDefs,
  ...brainDefs,
  ...discoveryDefs,
  ...agentDefs,
  ...trackingDefs,
  ...datasourceFileDefs,
  ...datasourceQueryDefs,
  ...datasourceWriteDefs,
  ...probeDefs,
];
