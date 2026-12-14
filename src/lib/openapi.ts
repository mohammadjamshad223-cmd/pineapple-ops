/** OpenAPI 3.1 description of the Pineapple Ops read API (served at /api/v1/openapi.json). */
export function openApiSpec(origin: string) {
  const date = (name: string, description: string) => ({
    name,
    in: "query",
    required: false,
    description,
    schema: { type: "string", format: "date", example: "2026-12-15" },
  });
  const ok = (description: string, schema: object = { type: "object" }) => ({
    description,
    content: { "application/json": { schema } },
  });
  const errors = {
    "400": { $ref: "#/components/responses/Error" },
    "401": { $ref: "#/components/responses/Error" },
    "429": { $ref: "#/components/responses/Error" },
  };
  const flagId = { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } };

  return {
    openapi: "3.1.0",
    info: {
      title: "Pineapple Ops API",
      version: "1.0.0",
      description:
        "Read the day's numbers, flags, labor and inventory for one Pineapple Autospa location. " +
        "Create a key in the app: Owner → API keys. Send it as `Authorization: Bearer pk_live_...`. " +
        "Read-only GET requests may also pass `?key=` for tools that can only open links (the key then appears in server logs, so prefer the header). " +
        "Writes are limited to marking flags reviewed and commenting on flags, need the header, and need a key with writing turned on. " +
        "Wages and labor cost only appear if the key has wages turned on. Limit: 120 requests a minute per key. All times are UTC; dates are the location's business date (America/Chicago).",
    },
    servers: [{ url: origin }],
    security: [{ bearer: [] }],
    components: {
      securitySchemes: {
        bearer: { type: "http", scheme: "bearer", description: "API key from Owner → API keys" },
        query: { type: "apiKey", in: "query", name: "key", description: "GET requests only" },
      },
      responses: {
        Error: ok("Error", { type: "object", properties: { error: { type: "string" } }, required: ["error"] }),
      },
      schemas: {
        Flag: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            date: { type: "string", format: "date" },
            kind: {
              type: "string",
              enum: [
                "fast_ticket",
                "rushed_checklist",
                "photo_burst",
                "reused_photo",
                "labor_alert_ignored",
                "labor_over_after_alert",
                "void_after_work",
                "unclosed_ticket",
                "inventory_count_missing",
                "inventory_unusual",
              ],
            },
            severity: { type: "string", enum: ["low", "medium", "high"] },
            title: { type: "string" },
            details: { type: "object" },
            ticket_no: { type: ["integer", "null"] },
            detected_at: { type: "string", format: "date-time" },
            reviewed_at: { type: ["string", "null"], format: "date-time" },
            reviewed_by: { type: ["string", "null"] },
            comments: {
              type: "array",
              items: { type: "object", properties: { body: { type: "string" }, by: { type: "string" }, at: { type: "string" } } },
            },
          },
        },
      },
    },
    paths: {
      "/api/v1/me": {
        get: { summary: "Check the key and what it can do", responses: { "200": ok("Key info"), ...errors } },
      },
      "/api/v1/summary": {
        get: {
          summary: "End-of-day summary in plain English (for the 8:30 PM report)",
          parameters: [
            date("date", "Business date. Default: today."),
            { name: "format", in: "query", schema: { type: "string", enum: ["json", "text"], default: "json" } },
          ],
          responses: {
            "200": {
              description: "Summary",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: { date: { type: "string" }, summary: { type: "string" }, report: { type: "object" } },
                  },
                },
                "text/plain": { schema: { type: "string" } },
              },
            },
            ...errors,
          },
        },
      },
      "/api/v1/reports/nightly": {
        get: {
          summary: "Full nightly report: totals, last week, payments, packages, upsells, reviews, checklists, voids, discounts, labor, inventory, flags",
          parameters: [date("date", "Business date. Default: today.")],
          responses: { "200": ok("Report"), ...errors },
        },
      },
      "/api/v1/flags": {
        get: {
          summary: "Flags (possible shortcuts or cheating)",
          parameters: [
            { name: "status", in: "query", schema: { type: "string", enum: ["open", "reviewed", "all"], default: "open" } },
            date("from", "First business date"),
            date("to", "Last business date"),
          ],
          responses: { "200": ok("Up to 500 flags, newest first", { type: "array", items: { $ref: "#/components/schemas/Flag" } }), ...errors },
        },
      },
      "/api/v1/flags/{id}/review": {
        post: {
          summary: "Mark a flag reviewed (needs a key with writing on)",
          security: [{ bearer: [] }],
          parameters: [flagId],
          requestBody: {
            required: false,
            content: { "application/json": { schema: { type: "object", properties: { note: { type: "string", maxLength: 2000 } } } } },
          },
          responses: { "200": ok("Reviewed"), "403": { $ref: "#/components/responses/Error" }, "404": { $ref: "#/components/responses/Error" }, ...errors },
        },
      },
      "/api/v1/flags/{id}/comments": {
        post: {
          summary: "Add a comment to a flag (needs a key with writing on)",
          security: [{ bearer: [] }],
          parameters: [flagId],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { type: "object", properties: { body: { type: "string", maxLength: 2000 } }, required: ["body"] },
              },
            },
          },
          responses: { "201": ok("Comment added"), "403": { $ref: "#/components/responses/Error" }, "404": { $ref: "#/components/responses/Error" }, ...errors },
        },
      },
      "/api/v1/labor": {
        get: {
          summary: "Labor hours, labor % and per-person hours (pay only with wages on)",
          parameters: [date("from", "Default: 6 days before `to`"), date("to", "Default: today")],
          responses: { "200": ok("Labor report"), ...errors },
        },
      },
      "/api/v1/inventory": {
        get: {
          summary: "Opening and closing counts, usage, restocks, missing product, low items",
          parameters: [date("date", "Business date. Default: today.")],
          responses: { "200": ok("Inventory day"), ...errors },
        },
      },
    },
  };
}
