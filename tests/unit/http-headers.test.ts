import { expect } from "chai";
import { LEADERO_HTTP_HEADERS } from "../../src/utils/httpHeaders";

describe("LEADERO_HTTP_HEADERS", () => {
  it("should export X-Plugin-Name as 'leadero'", () => {
    expect(LEADERO_HTTP_HEADERS["X-Plugin-Name"]).to.equal("leadero");
  });

  it("should export X-Leadero-Version", () => {
    expect(LEADERO_HTTP_HEADERS).to.have.property("X-Leadero-Version");
  });

  it("should export X-Addon-ID as 'leadero@leadero.dev'", () => {
    expect(LEADERO_HTTP_HEADERS["X-Addon-ID"]).to.equal("leadero@leadero.dev");
  });

  it("should have all values as strings", () => {
    for (const [key, value] of Object.entries(LEADERO_HTTP_HEADERS)) {
      expect(value).to.be.a("string", `Header ${key} should be a string`);
    }
  });
});
