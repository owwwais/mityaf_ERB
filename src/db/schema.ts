// Every module owns its tables; this file is the single place they are assembled.
// To add a module: create src/modules/<name>/schema.ts and re-export it here.
export * from "../modules/core/schema";
export * from "../modules/crm/schema";
export * from "../modules/pricing/schema";
export * from "../modules/projects/schema";
export * from "../modules/finance/schema";
export * from "../modules/meetings/schema";
export * from "../modules/subscriptions/schema";
export * from "../modules/support/schema";
export * from "../modules/governance/schema";
export * from "../modules/plan/schema";
export * from "../modules/documents/schema";
