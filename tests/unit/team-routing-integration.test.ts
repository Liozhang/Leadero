/**
 * Unit tests for AgentRouter team agent seeding, route resolution,
 * SkillManager integration, and Soul/Skill markdown file validation.
 */

import "../setup";
import { expect } from "chai";
import testUtils from "../setup";
import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";

// ============================================================
// Helper: resolve project root for file-based tests
// ============================================================
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, "../..");

// ============================================================
// 1. AgentRouter Route Resolution Tests
// ============================================================
describe("AgentRouter Route Resolution", () => {
  // We test the resolve() logic by instantiating AgentRouter directly
  // rather than importing the singleton (which depends on AgentStore/DB).
  // Import the class, not the singleton
  let AgentRouter: any;

  before(async () => {
    const mod = await import("../../src/core/routing/AgentRouter");
    // The module exports `new AgentRouter()` as default.
    // We need the class itself. Since it's a class, we can access .constructor
    AgentRouter = mod.default.constructor;
  });

  function createRouter() {
    const router = new AgentRouter();
    // Manually seed agents and bindings for testing
    const agents: Map<string, any> = new Map();
    const agentsData = [
      {
        id: "default",
        name: "Leadero Assistant",
        soulId: "default",
        default: true,
      },
      {
        id: "reader-copilot",
        name: "Reader Copilot",
        soulId: "reader-copilot",
        skills: ["explain-text", "summarize-section", "get-item", "get-annotations", "get-pdf-text", "create-note"],
      },
      {
        id: "synthesis-agent",
        name: "Cross-Paper Analyst",
        soulId: "synthesis-agent",
        skills: ["qa-cross-papers", "compare-papers", "search-library", "get-annotations", "list-item-notes", "get-item"],
      },
      {
        id: "digest-agent",
        name: "Annotation Synthesizer",
        soulId: "digest-agent",
        skills: ["cluster-annotations", "synthesize-notes", "get-annotations", "list-item-notes", "create-note"],
      },
    ];
    for (const agent of agentsData) {
      agents.set(agent.id, agent);
    }
    (router as any).agents = agents;
    (router as any).defaultAgent = agentsData[0];

    const bindings = [
      { id: "route-reader", agentId: "reader-copilot", match: { context: "reader" } },
      { id: "route-collection", agentId: "synthesis-agent", match: { context: "collection" } },
      { id: "route-cmd-synthesis", agentId: "synthesis-agent", match: { command: "qa,compare,cross-paper" } },
      { id: "route-cmd-digest", agentId: "digest-agent", match: { command: "digest,synthesize,cluster" } },
      { id: "route-command", agentId: "default", match: { context: "command" } },
      { id: "route-chat", agentId: "default", match: { context: "chat" } },
    ];
    (router as any).bindings = bindings;

    return router;
  }

  it("should route reader context to reader-copilot", () => {
    const router = createRouter();
    const result = router.resolve({ context: "reader" });
    expect(result.agentId).to.equal("reader-copilot");
    expect(result.matchedBy).to.equal("binding.context");
  });

  it("should route collection context to synthesis-agent", () => {
    const router = createRouter();
    const result = router.resolve({ context: "collection" });
    expect(result.agentId).to.equal("synthesis-agent");
    expect(result.matchedBy).to.equal("binding.context");
  });

  it("should route 'qa' command to synthesis-agent", () => {
    const router = createRouter();
    const result = router.resolve({ command: "qa what is deep learning" });
    expect(result.agentId).to.equal("synthesis-agent");
    expect(result.matchedBy).to.equal("binding.command");
  });

  it("should route 'compare' command to synthesis-agent", () => {
    const router = createRouter();
    const result = router.resolve({ command: "compare paper 1 and paper 2" });
    expect(result.agentId).to.equal("synthesis-agent");
  });

  it("should route 'digest' command to digest-agent", () => {
    const router = createRouter();
    const result = router.resolve({ command: "digest all annotations" });
    expect(result.agentId).to.equal("digest-agent");
    expect(result.matchedBy).to.equal("binding.command");
  });

  it("should route 'synthesize' command to digest-agent", () => {
    const router = createRouter();
    const result = router.resolve({ command: "synthesize notes from collection" });
    expect(result.agentId).to.equal("digest-agent");
  });

  it("should route 'cluster' command to digest-agent", () => {
    const router = createRouter();
    const result = router.resolve({ command: "cluster annotations by topic" });
    expect(result.agentId).to.equal("digest-agent");
  });

  it("should route chat context to default agent", () => {
    const router = createRouter();
    const result = router.resolve({ context: "chat" });
    expect(result.agentId).to.equal("default");
  });

  it("should route command context to default agent", () => {
    const router = createRouter();
    const result = router.resolve({ context: "command" });
    expect(result.agentId).to.equal("default");
  });

  it("should fall back to default agent for unmatched input", () => {
    const router = createRouter();
    const result = router.resolve({ context: "library" });
    expect(result.agentId).to.equal("default");
    expect(result.matchedBy).to.equal("default");
  });

  it("should fall back to default for empty input", () => {
    const router = createRouter();
    const result = router.resolve({});
    expect(result.agentId).to.equal("default");
  });

  it("should throw when no agents available", () => {
    const router = new AgentRouter();
    (router as any).agents = new Map();
    (router as any).bindings = [];
    (router as any).defaultAgent = null;

    try {
      router.resolve({ context: "chat" });
      expect.fail("Should have thrown");
    } catch (e: any) {
      expect(e.message).to.include("No agent available");
    }
  });

  it("should prioritize command over context match", () => {
    const router = createRouter();
    // Command takes priority over context
    const result = router.resolve({ context: "reader", command: "qa something" });
    expect(result.agentId).to.equal("synthesis-agent");
    expect(result.matchedBy).to.equal("binding.command");
  });

  it("team agents should have correct skill lists", () => {
    const router = createRouter();
    const copilot = router.getAgent("reader-copilot");
    const synthesis = router.getAgent("synthesis-agent");
    const digest = router.getAgent("digest-agent");

    expect(copilot.skills).to.include("explain-text");
    expect(copilot.skills).to.include("summarize-section");
    expect(copilot.skills).to.include("get-pdf-text");

    expect(synthesis.skills).to.include("qa-cross-papers");
    expect(synthesis.skills).to.include("compare-papers");

    expect(digest.skills).to.include("cluster-annotations");
    expect(digest.skills).to.include("synthesize-notes");
  });

  it("listAgents should return all agents", () => {
    const router = createRouter();
    const agents = router.listAgents();
    expect(agents.length).to.equal(4);
  });

  it("listBindings should return all bindings", () => {
    const router = createRouter();
    const bindings = router.listBindings();
    expect(bindings.length).to.equal(6);
  });
});

// ============================================================
// 2. SkillManager Registration Tests
// ============================================================
describe("SkillManager Team Skill Configs", () => {
  it("should have correct skill IDs for all 6 team skills", () => {
    // These IDs must match both the .md files and the SkillManager registerBuiltinSkills
    const expectedIds = [
      "explain-text",
      "summarize-section",
      "qa-cross-papers",
      "compare-papers",
      "cluster-annotations",
      "synthesize-notes",
    ];

    // Verify skill markdown files exist
    for (const id of expectedIds) {
      const filename = `${id}.md`;
      const filepath = path.join(PROJECT_ROOT, "addon", "content", "skills", filename);
      expect(fs.existsSync(filepath), `Skill file missing: ${filename}`).to.be.true;
    }
  });

  it("each team skill should map to a handler in registry", async () => {
    const { executeSkill } = await import("../../src/core/skill/builtin/registry");

    const mapping: Record<string, string> = {
      "explain-text": "explainText",
      "summarize-section": "summarizeSection",
      "qa-cross-papers": "crossPaperQA",
      "compare-papers": "comparePapers",
      "cluster-annotations": "clusterAnnotations",
      "synthesize-notes": "synthesizeNotes",
    };

    for (const [skillId, handlerName] of Object.entries(mapping)) {
      expect(
        typeof (executeSkill as any)[handlerName],
        `Handler ${handlerName} for skill ${skillId} is not a function`,
      ).to.equal("function");
    }
  });
});

// ============================================================
// 3. Soul Markdown File Validation
// ============================================================
describe("Soul Markdown Files", () => {
  const soulDir = path.join(PROJECT_ROOT, "addon", "content", "souls");

  const requiredSouls = [
    { id: "default", name: "Default" },
    { id: "academic", name: "Academic" },
    { id: "creative", name: "Creative" },
    { id: "reader-copilot", name: "Reader Copilot" },
    { id: "synthesis-agent", name: "Cross-Paper Analyst" },
    { id: "digest-agent", name: "Annotation Synthesizer" },
  ];

  for (const soul of requiredSouls) {
    describe(`soul: ${soul.id}`, () => {
      const filepath = path.join(soulDir, `${soul.id}.md`);

      it("should exist", () => {
        expect(fs.existsSync(filepath), `Soul file missing: ${filepath}`).to.be.true;
      });

      it("should have YAML frontmatter with required fields", () => {
        const content = fs.readFileSync(filepath, "utf-8");
        expect(content.startsWith("---"), `Soul ${soul.id}: missing frontmatter delimiter`).to.be.true;

        // Extract frontmatter
        const endIdx = content.indexOf("---", 3);
        expect(endIdx, `Soul ${soul.id}: missing closing frontmatter delimiter`).to.be.greaterThan(0);

        const frontmatter = content.slice(3, endIdx);
        expect(frontmatter, `Soul ${soul.id}: empty frontmatter`).to.have.length.greaterThan(0);

        // Check required fields
        expect(frontmatter, `Soul ${soul.id}: missing id field`).to.include(`id: ${soul.id}`);
        expect(frontmatter, `Soul ${soul.id}: missing name field`).to.include("name:");
        expect(frontmatter, `Soul ${soul.id}: missing personality field`).to.include("personality:");
        expect(frontmatter, `Soul ${soul.id}: missing values field`).to.include("values:");
        expect(frontmatter, `Soul ${soul.id}: missing constraints field`).to.include("constraints:");
      });

      it("should have behavior guidelines body", () => {
        const content = fs.readFileSync(filepath, "utf-8");
        const endIdx = content.indexOf("---", 3);
        const body = content.slice(endIdx + 3).trim();
        expect(body.length, `Soul ${soul.id}: empty body`).to.be.greaterThan(0);
      });
    });
  }
});

// ============================================================
// 4. Skill Registration Validation
// ============================================================
import { executeSkill } from "../../src/core/skill/builtin/registry";
import readerDefs from "../../src/core/skill/builtin/definitions/reader";
import synthesisDefs from "../../src/core/skill/builtin/definitions/synthesis";
import searchDefs from "../../src/core/skill/builtin/definitions/search";
import analysisDefs from "../../src/core/skill/builtin/definitions/analysis";

describe("Skill Registration", () => {
  // Aggregate all skill definitions from code — the canonical source of truth
  const allDefs = [...readerDefs, ...synthesisDefs, ...searchDefs, ...analysisDefs];
  const defById = new Map(allDefs.map(d => [d.id, d]));

  // Skills that MUST have both a definition and a handler
  const requiredSkills = [
    "explain-text",
    "summarize-section",
    "qa-cross-papers",
    "compare-papers",
    "cluster-annotations",
    "synthesize-notes",
    "search-library",
    "summarize-pdf",
    "generate-notes",
    "manage-citations",
    "analyze-paper",
  ];

  for (const skillId of requiredSkills) {
    describe(`skill: ${skillId}`, () => {
      it("should have a definition with id, name, and description", () => {
        const def = defById.get(skillId);
        expect(def, `Skill ${skillId}: not found in any definition file`).to.exist;
        expect(def!.id).to.equal(skillId);
        expect(def!.name, `Skill ${skillId}: missing name`).to.have.length.greaterThan(0);
        expect(def!.description, `Skill ${skillId}: missing description`).to.have.length.greaterThan(0);
      });

      it("should have a registered handler in executeSkill", () => {
        const def = defById.get(skillId);
        if (!def) return; // definition test already catches this
        const handlerName = def.handler;
        expect(
          typeof (executeSkill as any)[handlerName],
          `Skill ${skillId}: handler "${handlerName}" not found in executeSkill`,
        ).to.equal("function");
      });

      it("should have valid parameter definitions", () => {
        const def = defById.get(skillId);
        if (!def) return;
        if (def.parameters) {
          for (const param of def.parameters) {
            expect(param.name, `Skill ${skillId}: parameter missing name`).to.have.length.greaterThan(0);
            expect(param.type, `Skill ${skillId}: parameter "${param.name}" missing type`).to.have.length.greaterThan(0);
          }
        }
      });
    });
  }
});

// ============================================================
// 5. i18n Key Validation
// ============================================================
describe("i18n Keys for Team Features", () => {
  const requiredKeys = [
    "menu-build-qa-index",
    "menu-ask-collection",
    "menu-synthesize",
    "reader-copilot-name",
    "synthesis-agent-name",
    "digest-agent-name",
  ];

  for (const key of requiredKeys) {
    it(`zh-CN locale should have key: ${key}`, () => {
      const localeFile = path.join(PROJECT_ROOT, "addon", "locale", "zh-CN", "addon.ftl");
      const content = fs.readFileSync(localeFile, "utf-8");
      expect(content, `Missing i18n key ${key} in zh-CN`).to.include(key);
    });

    it(`en-US locale should have key: ${key}`, () => {
      const localeFile = path.join(PROJECT_ROOT, "addon", "locale", "en-US", "addon.ftl");
      const content = fs.readFileSync(localeFile, "utf-8");
      expect(content, `Missing i18n key ${key} in en-US`).to.include(key);
    });
  }
});
